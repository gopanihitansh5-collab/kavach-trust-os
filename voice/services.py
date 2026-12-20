"""Speech services used by the Kavach voice agent.

STT: faster-whisper (multilingual, Hindi + English, runs offline on CPU).
TTS: Piper (Hindi and English neural voices, runs offline on CPU).

Both are Pipecat services, so the same pipeline can swap in a hosted provider (Riva, ElevenLabs,
Sarvam, Bhashini) by replacing the factory below without touching the agent or the API.

The recogniser is pinned to the session language: with language=None Whisper auto-detects and, on
short Hindi utterances, tends to answer in English. Pinning it keeps the transcript in the
language the user actually spoke, which the keyword extractor and the LLM extractor both use.
"""
from __future__ import annotations

import os
import threading
import uuid
from pathlib import Path
from typing import Any

try:
    from dotenv import load_dotenv as _load_dotenv
    from pathlib import Path as _Path
    _load_dotenv(_Path(__file__).resolve().parent.parent / ".env")
except Exception:
    pass

_VOICES = {
    "hi": os.getenv("KAVACH_VOICE_HI", "hi_IN-priyamvada-medium"),
    "en": os.getenv("KAVACH_VOICE_EN", "en_US-amy-medium"),
}
WHISPER_MODEL = os.getenv("KAVACH_WHISPER_MODEL", "small")
# Measured on this machine (Hindi clip): small+default 5.0 s, small+int8 3.2 s, base+int8 0.8 s but
# the base transcript degraded to romanised Hindi. int8 keeps the small model's accuracy.
WHISPER_COMPUTE = os.getenv("KAVACH_WHISPER_COMPUTE", "int8")
PIPER_DIR = Path(os.getenv("KAVACH_PIPER_DIR", str(Path(os.getenv("TEMP", ".")) / "kavach-piper")))
_INITIAL_PROMPT = {
    "hi": "कवच, UPI, पुलिस, सीबीआई, ओटीपी, पिन, भुगतान, बैंक, फ़ोन, बेटा, दोस्त।",
    "en": "Kavach, UPI, police, CBI, OTP, PIN, payment, bank, phone call, son, friend.",
}

_lock = threading.Lock()
_state: dict[str, Any] = {}


def _whisper(lang: str) -> Any:
    from pipecat.services.whisper.stt import WhisperSTTService
    from pipecat.transcriptions.language import Language

    with _lock:
        key = "stt_" + lang
        if key not in _state:
            _state[key] = WhisperSTTService(
                model=WHISPER_MODEL,
                compute_type=WHISPER_COMPUTE,
                settings=WhisperSTTService.Settings(
                    language=Language.HI if lang == "hi" else Language.EN,
                    initial_prompt=_INITIAL_PROMPT.get(lang),
                ),
            )
        return _state[key]


def _piper(lang: str) -> Any:
    from pipecat.services.piper.tts import PiperTTSService

    with _lock:
        key = "tts_" + lang
        if key not in _state:
            PIPER_DIR.mkdir(parents=True, exist_ok=True)
            _state[key] = PiperTTSService(
                download_dir=PIPER_DIR,
                settings=PiperTTSService.Settings(voice=_VOICES[lang]),
            )
        return _state[key]


async def transcribe(pcm16: bytes, lang: str) -> str:
    """Transcribe one utterance in the session language (hi or en)."""
    from pipecat.frames.frames import TranscriptionFrame

    stt = _whisper("hi" if lang == "hi" else "en")
    text = ""
    async for frame in stt.run_stt(pcm16):
        if isinstance(frame, TranscriptionFrame) and frame.text:
            text = frame.text.strip()
    return text


_TTS_CACHE: dict[tuple[str, str], tuple[bytes, int]] = {}
_TTS_CACHE_MAX = 128


async def _elevenlabs_synthesize(text: str, lang: str) -> tuple[bytes, int]:
    """Render PCM16 22.05 kHz via ElevenLabs.  Raises on any provider failure."""
    import httpx

    if not ELEVENLABS_API_KEY:
        raise RuntimeError("ELEVENLABS_API_KEY not configured")
    key = "hi" if lang == "hi" else "en"
    voice_id = ELEVENLABS_VOICES[key]
    url = "https://api.elevenlabs.io/v1/text-to-speech/" + voice_id + "?output_format=pcm_22050"
    payload = {
        "text": text,
        "model_id": ELEVENLABS_MODEL,
        "voice_settings": {"stability": 0.45, "similarity_boost": 0.75},
    }
    async with httpx.AsyncClient(timeout=30.0) as client:
        r = await client.post(url, headers={"xi-api-key": ELEVENLABS_API_KEY, "Content-Type": "application/json"}, json=payload)
    if r.status_code != 200 or not r.content:
        raise RuntimeError("elevenlabs HTTP " + str(r.status_code))
    return bytes(r.content), 22050


async def synthesize(text: str, lang: str) -> tuple[bytes, int]:
    """Return (pcm16, sample_rate) for the reply in the session language.

    The agent's questions repeat across sessions, so the last 128 (language, text) pairs are cached;
    measured: first synthesis ~1.4 s, cached ~0 ms, which matters more than it looks because the
    decision sentence and every follow-up question are fixed templates.
    """
    from pipecat.frames.frames import AudioRawFrame

    key = ("hi" if lang == "hi" else "en", text)
    cached = _TTS_CACHE.get(key)
    if cached is not None:
        return cached
    tts = _piper(key[0])
    pcm = bytearray()
    rate = 22050
    async for frame in tts.run_tts(text, str(uuid.uuid4())):
        if isinstance(frame, AudioRawFrame):
            pcm.extend(frame.audio)
            rate = int(frame.sample_rate)
    value = (bytes(pcm), rate)
    if len(_TTS_CACHE) >= _TTS_CACHE_MAX:
        _TTS_CACHE.pop(next(iter(_TTS_CACHE)))
    _TTS_CACHE[key] = value
    return value


async def warm() -> None:
    """Load the Piper voices and download them if needed; the Whisper model loads on first use (~2 s).

    Deliberately does not transcribe silence: a silent clip made faster-whisper spend ~50 s on
    no-speech handling, which delayed startup more than it saved.
    """
    for lang in ("hi", "en"):
        try:
            _piper(lang)
        except Exception:  # warm-up is best effort; a missing download must not stop the service
            pass
    try:
        await synthesize("।", "hi")
    except Exception:
        pass


def info() -> dict[str, Any]:
    return {
        "stt": {"engine": "faster-whisper", "model": WHISPER_MODEL, "languages": ["hi", "en"]},
        "tts": {"engine": "piper", "voices": _VOICES},
        "offline": True,
    }
