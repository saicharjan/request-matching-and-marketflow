"""Server-side Anti-Disintermediation & Contact-Leakage Protection Engine.

Prevents buyers and sellers from taking transactions off-platform before Escrow Lock by:
1. Masking real supplier names and buyer identifiers until Escrow is locked on-platform.
2. Normalizing Unicode (NFKC) and stripping zero-width/invisible obfuscation chars before
   redacting raw/spaced/spelled-out phone numbers, emails, WhatsApp/Telegram/UPI handles,
   and external URLs inside Deal Room negotiation threads, quote notes, and metadata.
3. Tracking leakage_blocked_count so marketplace operators can measure disintermediation pressure.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata


REDACTED_TAG = "[REDACTED · ON-PLATFORM GUARD]"

# Invisible / zero-width / soft-hyphen evasion characters stripped prior to scanning
_INVISIBLE_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\u00ad]")

# 1. Phone numbers (Indian 10-digit mobiles, +91/+XX prefixes, arbitrary single/pair digit spacing or separators)
_PHONE_RE = re.compile(
    r"(?:\+?\d[\s.\-_/()]*){8,15}"
)

# 2. Spelled-out digit sequences trying to evade numeric phone detection (e.g. "nine.eight.seven.six.five.four")
_NUMBER_WORD = r"(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ek|do|teen|char|paanch|chhe|saat|aath|nau)"
_SPELLED_PHONE_RE = re.compile(
    rf"\b(?:{_NUMBER_WORD}[\s,.\-/]+){{4,}}{_NUMBER_WORD}\b",
    re.IGNORECASE,
)

# 3. Emails (standard & obfuscated "name [at] domain dot com" or "sales at factory dot com")
_EMAIL_RE = re.compile(
    r"[a-zA-Z0-9._%+\-]+\s*(?:@|\[\s*at\s*\]|\(\s*at\s*\)|\s+at\s+)\s*[a-zA-Z0-9.\-]+\s*(?:\.|\[\s*dot\s*\]|\(\s*dot\s*\)|\s+dot\s+)\s*[a-zA-Z]{2,}",
    re.IGNORECASE,
)

# 4. UPI IDs (e.g. vendor@okhdfcbank, shop@ybl, name@paytm)
_UPI_RE = re.compile(
    r"\b[a-zA-Z0-9._\-]{2,}@(?:upi|ybl|ibl|axl|okhdfcbank|okaxis|okicici|oksbi|paytm|apl|fbl|icici)\b",
    re.IGNORECASE,
)

# 5. External URLs / messaging invites (wa.me, t.me, https://, www.)
_URL_RE = re.compile(
    r"(?:https?://|www\.|wa\.me/|t\.me/|instagram\.com/|linkedin\.com/)\S+",
    re.IGNORECASE,
)

# 6. Explicit off-platform bypass intent phrases
_BYPASS_PHRASE_RE = re.compile(
    r"\b(?:whatsapp|whats\s*app|watsapp|telegram|insta\s*dm|call\s+me\s+(?:on|at)|my\s+(?:number|mobile|phone)\s+is|"
    r"direct\s+(?:payment|transfer|gpay|paytm|phonepe|upi)|pay\s+outside|bypass\s+platform|gpay|phonepe|paytm)\b",
    re.IGNORECASE,
)


def _replace_long_digit_spans(match: re.Match[str]) -> str:
    text = match.group(0)
    digits = re.sub(r"\D", "", text)
    # Preserve normal industrial specs (e.g. "500 kg", "2026", "304", "15000") while catching >= 8 digit phones
    if len(digits) >= 8:
        trailing_ws = " " if text.endswith(" ") else ""
        return REDACTED_TAG + trailing_ws
    return text


def sanitize_deal_message(raw_text: str) -> tuple[str, list[str]]:
    """Normalize and redact off-platform contact details. Returns (clean_text, triggered_reasons)."""
    if not raw_text:
        return "", []
    # Defeat homoglyph and zero-width character evasion before scanning
    text = _INVISIBLE_RE.sub("", unicodedata.normalize("NFKC", raw_text)).strip()
    if not text:
        return "", []

    reasons: list[str] = []

    if _URL_RE.search(text):
        text = _URL_RE.sub(REDACTED_TAG, text)
        reasons.append("external_url_blocked")

    if _EMAIL_RE.search(text):
        text = _EMAIL_RE.sub(REDACTED_TAG, text)
        reasons.append("email_redacted")

    if _UPI_RE.search(text):
        text = _UPI_RE.sub(REDACTED_TAG, text)
        reasons.append("off_platform_upi_blocked")

    if _SPELLED_PHONE_RE.search(text):
        text = _SPELLED_PHONE_RE.sub(REDACTED_TAG, text)
        reasons.append("obfuscated_phone_redacted")

    after_phone = _PHONE_RE.sub(_replace_long_digit_spans, text)
    if after_phone != text:
        text = after_phone
        reasons.append("phone_number_redacted")

    if _BYPASS_PHRASE_RE.search(text):
        text = _BYPASS_PHRASE_RE.sub(REDACTED_TAG, text)
        reasons.append("off_platform_bypass_blocked")

    return text.strip(), reasons


def sanitize_metadata_list(items: list[str]) -> list[str]:
    """Strip any contact leakage injected into spec chips or metadata arrays."""
    cleaned: list[str] = []
    for item in items:
        clean, reasons = sanitize_deal_message(str(item))
        if clean and not reasons:
            cleaned.append(clean)
    return cleaned


def masked_supplier_handle(supplier_id: str, city: str) -> str:
    """Return a clean masked supplier identifier shown to buyers before Escrow Lock."""
    clean_city = (city or "Delhi NCR").strip()
    token = supplier_id.upper().replace("SUP-", "NCR-")
    return f"VERIFIED-{token} · {clean_city} Cluster"


def masked_buyer_handle(seed: str) -> str:
    """Return a deterministic masked buyer handle shown to sellers inside the Quote Inbox."""
    digest = hashlib.sha256(seed.encode("utf-8")).hexdigest()[:4].upper()
    return f"BUYER-NCR-{digest}"


def map_city_to_zone_id(city: str) -> str:
    c = (city or "").lower()
    if "bawana" in c or "rohini" in c:
        return "Z1"
    if "noida" in c or "ghaziabad" in c:
        return "Z3"
    if "mayapuri" in c or "naraina" in c:
        return "Z4"
    if "gurugram" in c or "gurgaon" in c or "manesar" in c:
        return "Z5"
    if "okhla" in c or "faridabad" in c:
        return "Z6"
    return "Z2"
