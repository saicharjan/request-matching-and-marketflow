import json
import urllib.error
import urllib.request
from typing import Any

from app.shared.config import Settings


def try_llm_extract(text: str, settings: Settings | None = None) -> tuple[dict[str, Any] | None, float]:
    """Optionally call LM Studio or an OpenAI-compatible cloud endpoint for structured extraction.

    Returns (parsed_json_or_none, estimated_cost_usd). Falls back cleanly to None when
    no provider is configured or the endpoint is unreachable.
    """
    cfg = settings or Settings.from_env()
    if not cfg.llm_base_url:
        return None, 0.0

    endpoint = cfg.llm_base_url.rstrip("/") + "/chat/completions"
    prompt = (
        "Extract procurement fields from the buyer message into strict JSON with keys: "
        "product (pp-granules|corrugated-boxes|ss304-sheet|cotton-fabric|hdpe-granules|aluminum-sheet|null), "
        "specs (list of strings), quantity (number|null), unit (kg|ton|piece|sheet|null), "
        "city (Mumbai|Delhi|Ahmedabad|Pune|Bengaluru|Surat|null), language (en|hi). "
        f"Message: {text}"
    )
    payload = json.dumps(
        {
            "model": cfg.llm_model,
            "temperature": 0.0,
            "messages": [
                {"role": "system", "content": "Return valid JSON only."},
                {"role": "user", "content": prompt},
            ],
        }
    ).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    if cfg.llm_api_key:
        headers["Authorization"] = f"Bearer {cfg.llm_api_key}"

    req = urllib.request.Request(endpoint, data=payload, headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=3.0) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        content = raw["choices"][0]["message"]["content"]
        parsed = json.loads(content)
        usage = raw.get("usage", {})
        tokens = float(usage.get("total_tokens", 0))
        cost_usd = round(tokens * 0.00000015, 6) if cfg.llm_api_key else 0.0
        return parsed, cost_usd
    except (urllib.error.URLError, TimeoutError, KeyError, ValueError, TypeError):
        return None, 0.0
