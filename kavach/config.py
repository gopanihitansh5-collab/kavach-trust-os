"""Runtime configuration, loaded from environment variables (and an optional .env file)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

try:  # optional dependency; plain env vars work without it
    from dotenv import load_dotenv

    load_dotenv(ROOT / ".env")
except ImportError:  # pragma: no cover
    pass


def _list(name: str, default: str) -> list[str]:
    return [x.strip() for x in os.getenv(name, default).split(",") if x.strip()]


@dataclass(frozen=True)
class Settings:
    # Primary LLM provider: NVIDIA NIM (OpenAI-compatible).
    nvidia_api_key: str = field(default_factory=lambda: os.getenv("NVIDIA_API_KEY", "").strip())
    nvidia_base_url: str = field(
        default_factory=lambda: os.getenv("NVIDIA_BASE_URL", "https://integrate.api.nvidia.com/v1").strip()
    )
    nim_models: list[str] = field(
        default_factory=lambda: _list(
            "KAVACH_NIM_MODELS",
            "nvidia/nemotron-3.5-lightning-30b-a3b,thinkingmachines/inkling-2-mini",
        )
    )
    # Secondary provider: any OpenAI-compatible endpoint (e.g. TokenRouter / DeepSeek).
    fallback_api_key: str = field(default_factory=lambda: os.getenv("FALLBACK_API_KEY", "").strip())
    fallback_base_url: str = field(default_factory=lambda: os.getenv("FALLBACK_BASE_URL", "").strip())
    fallback_models: list[str] = field(default_factory=lambda: _list("FALLBACK_MODELS", ""))
    # Optional: route through the Agentic multi-provider orchestration service instead.
    agentic_url: str = field(default_factory=lambda: os.getenv("AGENTIC_URL", "").strip())
    agentic_api_key: str = field(default_factory=lambda: os.getenv("AGENTIC_API_KEY", "").strip())

    # Live web intelligence (Exa) for the Trust Council graph stage.
    exa_api_key: str = field(default_factory=lambda: os.getenv("EXA_API_KEY", "").strip())
    exa_timeout_s: float = field(default_factory=lambda: float(os.getenv("KAVACH_EXA_TIMEOUT_S", "2.5")))

    llm_timeout_s: float = field(default_factory=lambda: float(os.getenv("KAVACH_LLM_TIMEOUT_S", "12")))
    llm_cooldown_s: float = field(default_factory=lambda: float(os.getenv("KAVACH_LLM_COOLDOWN_S", "60")))
    offline: bool = field(default_factory=lambda: os.getenv("KAVACH_OFFLINE", "0") == "1")

    # Decision policy
    voice_check_threshold: float = field(default_factory=lambda: float(os.getenv("KAVACH_VOICE_THRESHOLD", "0.35")))
    release_below: float = field(default_factory=lambda: float(os.getenv("KAVACH_RELEASE_BELOW", "0.30")))
    block_above: float = field(default_factory=lambda: float(os.getenv("KAVACH_BLOCK_ABOVE", "0.75")))
    hold_minutes: int = field(default_factory=lambda: int(os.getenv("KAVACH_HOLD_MINUTES", "60")))
    max_turns: int = field(default_factory=lambda: int(os.getenv("KAVACH_MAX_TURNS", "4")))

    audit_db: Path = field(default_factory=lambda: Path(os.getenv("KAVACH_AUDIT_DB", str(ROOT / "data" / "audit.db"))))
    cases_db: Path = field(
        default_factory=lambda: Path(
            os.getenv(
                "KAVACH_CASES_DB",
                str(Path(os.getenv("KAVACH_AUDIT_DB", str(ROOT / "data" / "audit.db"))).parent / "cases.db"),
            )
        )
    )

    # Enterprise controls (off / permissive by default for the local demo).
    checks_enabled: bool = field(default_factory=lambda: os.getenv("KAVACH_CHECKS_ENABLED", "1").strip() != "0")
    operator_key: str = field(default_factory=lambda: os.getenv("KAVACH_OPERATOR_KEY", "").strip())
    auth_required: bool = field(default_factory=lambda: os.getenv("KAVACH_AUTH_REQUIRED", "0").strip() == "1")
    database_url: str = field(default_factory=lambda: os.getenv("KAVACH_DATABASE_URL", "").strip())
    db_schema: str = field(default_factory=lambda: os.getenv("KAVACH_DB_SCHEMA", "kavach").strip() or "kavach")
    rate_limit_per_min: int = field(default_factory=lambda: int(os.getenv("KAVACH_RATE_LIMIT_PER_MIN", "240") or 0))
    app_version: str = "2.0.0"


settings = Settings()
