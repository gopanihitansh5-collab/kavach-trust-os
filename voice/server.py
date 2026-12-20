"""Kavach voice agent service.

A separate process from the main demo (port 8010) that turns the check into a spoken, multilingual
conversation with memory.  Strict JSON API:

  GET    /voice/health                 -> engines, voices, agent mode
  POST   /voice/sessions               {lang, scenario} -> greeting text + audio, prior
  POST   /voice/turns                  {session_id, audio_b64} or {session_id, text}
  GET    /voice/sessions/{id}          -> full memory: transcript, signals, posterior, decision
  DELETE /voice/sessions/{id}

Errors are {"detail": "..."} with 400 (bad input), 404 (unknown session), 409 (session finished).

Run:  python -m voice.server            (pip install -r voice/requirements.txt)
"""
from __future__ import annotations

import base64
import binascii
from typing import Any, Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, model_validator

# Load the repo .env before importing services (the TTS provider reads env at import time).
from kavach.config import settings  # noqa: F401
from . import services, voxgate
from .audio import decode_to_pcm16, pcm16_to_wav
from .session import SCENARIOS, USER, VoiceRegistry

MAX_AUDIO_BYTES = 3 * 1024 * 1024

from contextlib import asynccontextmanager


@asynccontextmanager
async def _lifespan(_app: FastAPI):
    # Load Whisper/Piper before serving. It costs ~15-25 s on the first run (model download) and a
    # few seconds afterwards, but it removes the ~20 s first-turn stall measured when the warm-up
    # competed with a live request.
    await services.warm()
    yield


app = FastAPI(title="Kavach voice agent", version="1.0.0", lifespan=_lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:8000", "http://localhost:8000", "http://127.0.0.1:8127"],
    allow_methods=["*"],
    allow_headers=["*"],
)

registry = VoiceRegistry()


class CreateSession(BaseModel):
    lang: Literal["hi", "en"] = "en"
    scenario: str = "digital_arrest"

    @model_validator(mode="after")
    def _scenario(self) -> "CreateSession":
        if self.scenario not in SCENARIOS:
            raise ValueError("scenario must be one of: " + ", ".join(SCENARIOS))
        return self


class TurnRequest(BaseModel):
    session_id: str = Field(min_length=4)
    audio_b64: str | None = None
    text: str | None = None

    @model_validator(mode="after")
    def _one_of(self) -> "TurnRequest":
        if bool(self.audio_b64) == bool(self.text):
            raise ValueError("send exactly one of audio_b64 or text")
        return self


@app.get("/voice/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "agent": {"engine": "kavach", "languages": ["hi", "en"], "max_turns": 4},
        "voxgate": voxgate.pack_summary(),
        **services.info(),
        "scenarios": list(SCENARIOS),
    }


@app.post("/voice/sessions", status_code=201)
async def create_session(body: CreateSession) -> dict[str, Any]:
    try:
        session, start = await registry.create(body.lang, body.scenario)
    except KeyError as exc:
        raise HTTPException(status_code=400, detail=str(exc.args[0] if exc.args else exc))
    audio_pcm, rate = await services.synthesize(start["utterance"], body.lang)
    return {
        "session_id": session.session_id,
        "lang": body.lang,
        "scenario": body.scenario,
        "state": "active",
        "greeting": {
            "text": start["utterance"],
            "audio_b64": base64.b64encode(pcm16_to_wav(audio_pcm, rate)).decode("ascii"),
            "audio_format": "wav",
            "sample_rate": rate,
        },
        "prior": session.payment["risk_score"],
        "band": session.payment["band"],
        "max_turns": 4,
    }


@app.post("/voice/turns")
async def turn(body: TurnRequest) -> dict[str, Any]:
    try:
        session = registry.get(body.session_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="unknown session_id")
    if session.done:
        raise HTTPException(status_code=409, detail="session already finished")

    if body.text is not None:
        transcript = body.text.strip()
        if not transcript:
            raise HTTPException(status_code=400, detail="text is empty")
    else:
        try:
            raw = base64.b64decode(body.audio_b64 or "", validate=True)
        except (binascii.Error, ValueError):
            raise HTTPException(status_code=400, detail="audio_b64 is not valid base64")
        if len(raw) > MAX_AUDIO_BYTES:
            raise HTTPException(status_code=400, detail="audio is larger than 3 MB")
        try:
            pcm = decode_to_pcm16(raw)
            transcript = await services.transcribe(pcm, session.lang)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        if not transcript:
            raise HTTPException(status_code=422, detail="no speech recognised; try again or send text")

    try:
        result = await registry.turn(body.session_id, transcript)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))

    audio_pcm, rate = await services.synthesize(result["utterance"], session.lang)
    return {
        "session_id": body.session_id,
        "transcript": result["transcript"],
        "voxgate": result["voxgate"],
        "reply": {
            "text": result["utterance"],
            "audio_b64": base64.b64encode(pcm16_to_wav(audio_pcm, rate)).decode("ascii"),
            "audio_format": "wav",
            "sample_rate": rate,
        },
        "signals": result["signals"],
        "signal_updates": result["signal_updates"],
        "posterior": result["posterior"],
        "turn": result["turn"],
        "done": result["done"],
        "decision": result["decision"],
    }


@app.get("/voice/sessions/{session_id}")
async def get_session(session_id: str) -> dict[str, Any]:
    try:
        return registry.get(session_id).snapshot(registry.agent)
    except KeyError:
        raise HTTPException(status_code=404, detail="unknown session_id")


@app.delete("/voice/sessions/{session_id}")
async def delete_session(session_id: str) -> dict[str, Any]:
    if registry.sessions.pop(session_id, None) is None:
        raise HTTPException(status_code=404, detail="unknown session_id")
    return {"session_id": session_id, "deleted": True}


# --------------------------------------------------------------------------- UI
# The redesigned voice page and the API share one origin, so the browser needs no CORS.
from pathlib import Path

from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

WEB_DIR = Path(__file__).resolve().parent.parent / "web"


@app.get("/", include_in_schema=False)
async def index() -> FileResponse:
    return FileResponse(WEB_DIR / "voice.html")


app.mount("/", StaticFiles(directory=str(WEB_DIR), html=True), name="web")


def main() -> None:
    import uvicorn

    uvicorn.run("voice.server:app", host="127.0.0.1", port=8010, log_level="info")


if __name__ == "__main__":
    main()
