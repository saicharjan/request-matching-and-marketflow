from typing import Literal

from pydantic import BaseModel, Field


class MatchRequest(BaseModel):
    text: str = Field(min_length=1, max_length=2000)
    session_id: str | None = Field(default=None, max_length=100)
    session_token: str | None = Field(default=None, max_length=8000)
    visitor_id: str | None = Field(default=None, max_length=64)
    user_email: str | None = Field(default=None, max_length=160)
    reset_session: bool = False
    weights: dict[str, float] | None = None


class ExtractedFields(BaseModel):
    product: str | None
    product_name: str | None
    specs: list[str]
    quantity: float | None
    unit: str | None
    city: str | None
    language: str = "en"
    extraction_source: str = "rules"


class SupplierMatch(BaseModel):
    id: str
    name: str
    masked_name: str = ""
    is_live_seller: bool = False
    city: str
    product_name: str
    specs: list[str] = Field(default_factory=list)
    moq: float
    capacity: float
    unit_price: float
    unit: str
    availability: str
    lead_time_days: int
    response_probability: float
    quality: float
    reliability: float
    score: float
    price_competitiveness: float
    reasons: list[str]
    score_breakdown: dict[str, float] = Field(default_factory=dict)


class MatchResponse(BaseModel):
    session_id: str
    session_token: str | None = None
    status: Literal["clarify", "matches", "no_match"]
    question: str | None = None
    diagnostic: str | None = None
    extracted: ExtractedFields
    matches: list[SupplierMatch]
    latency_ms: float = 0.0
    notice: str


class FeedbackRequest(BaseModel):
    session_id: str = Field(min_length=1, max_length=100)
    supplier_id: str = Field(min_length=1, max_length=32)
    action: Literal["accepted", "rejected", "quoted"]
    notes: str | None = Field(default=None, max_length=500)
    visitor_id: str | None = Field(default=None, max_length=64)
    user_email: str | None = Field(default=None, max_length=160)


class FeedbackResponse(BaseModel):
    recorded: bool
    total_feedback: int


class EvaluateWeightsRequest(BaseModel):
    weights: dict[str, float] | None = None
