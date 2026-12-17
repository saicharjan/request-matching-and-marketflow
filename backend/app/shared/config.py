import os
from dataclasses import dataclass
from pathlib import Path


def project_root() -> Path:
    return Path(__file__).resolve().parents[3]


@dataclass(frozen=True)
class Settings:
    app_name: str = "MarketFlow API"
    version: str = "0.2.0"
    llm_base_url: str | None = None
    llm_api_key: str | None = None
    llm_model: str = "gemma-3-4b-it"
    database_url: str | None = None
    state_dir: Path = Path("/tmp/marketflow") if os.environ.get("VERCEL") else project_root() / ".marketflow_state"

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            llm_base_url=os.environ.get("MARKETFLOW_LLM_BASE_URL") or os.environ.get("LM_STUDIO_URL"),
            llm_api_key=os.environ.get("MARKETFLOW_LLM_API_KEY"),
            llm_model=os.environ.get("MARKETFLOW_LLM_MODEL", "gemma-3-4b-it"),
            database_url=os.environ.get("DATABASE_URL"),
        )
