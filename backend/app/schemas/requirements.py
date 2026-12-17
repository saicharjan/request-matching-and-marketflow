from pydantic import BaseModel, Field


class Quantity(BaseModel):
    value: float = Field(gt=0, description="Requested quantity")
    unit: str = Field(min_length=1, description="Unit of measurement")


class BuyerRequirement(BaseModel):
    raw_message: str = Field(
        min_length=3,
        description="Original message submitted by the buyer",
    )
    category: str = Field(
        min_length=1,
        description="Product category requested by the buyer",
    )
    specifications: list[str] = Field(
        default_factory=list,
        description="Additional product specifications",
    )
    quantity: Quantity
    city: str = Field(
        min_length=1,
        description="Requested delivery city",
    )
