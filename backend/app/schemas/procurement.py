from typing import Literal

from pydantic import BaseModel, Field


class MatchRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    weights: dict[str, float] | None = None


class ExtractedFields(BaseModel):
    product: str | None
    product_name: str | None
    specs: list[str]
    quantity: float | None
    unit: str | None
    city: str | None


class SupplierMatch(BaseModel):
    id: str
    name: str
    city: str
    product_name: str
    unit_price: float
    unit: str
    availability: str
    lead_time_days: int
    response_probability: float
    quality: float
    reliability: float
    score: float
    reasons: list[str]


class MatchResponse(BaseModel):
    status: Literal["clarify", "matches", "no_match"]
    question: str | None = None
    extracted: ExtractedFields
    matches: list[SupplierMatch]
    notice: str
