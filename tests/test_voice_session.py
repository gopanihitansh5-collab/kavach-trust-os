"""The voice service keeps credentials out of its memory and works with no speech engine installed."""
from __future__ import annotations

import asyncio

from voice import services
from voice.session import VoiceRegistry


def test_spoken_pin_is_never_stored():
    async def run():
        reg = VoiceRegistry()
        session, _ = await reg.create("en", "kyc_refund")
        result = await reg.turn(session.session_id, "my upi pin is 4821")
        return session, result
    session, result = asyncio.run(run())
    assert "4821" not in str(session.snapshot(VoiceRegistry().agent)) + str(result)
    assert result["voxgate"]["sensitive_input"]["redacted"] is True
    assert result["voxgate"]["approved_questions_verbatim"] is True


def test_without_a_voice_the_reply_is_text_only(monkeypatch):
    monkeypatch.setenv("KAVACH_TTS", "none")
    assert asyncio.run(services.synthesize("hello", "en")) == (b"", 22050)
