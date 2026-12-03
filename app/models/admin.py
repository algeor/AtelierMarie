"""Admin response models — dashboard stats."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.models.products import ProductAdminResponse


class ProductStats(BaseModel):
    """Product-level statistics."""

    total: int = Field(..., description="Total products (active + inactive)")
    active: int = Field(..., description="Currently active/visible products")


class OrderStats(BaseModel):
    """Order-level statistics."""

    total: int = Field(..., description="Total orders placed")
    revenue_cents: int = Field(..., description="Paid-order revenue in cents")
    by_status: dict[str, int] = Field(
        default_factory=dict, description="Order count grouped by status"
    )
    by_payment_status: dict[str, int] = Field(
        default_factory=dict, description="Order count grouped by payment status"
    )


class DashboardResponse(BaseModel):
    """Admin dashboard overview statistics."""

    products: ProductStats
    orders: OrderStats
    low_stock_count: int = Field(..., description="Active products with stock <= 5")
    orders_today: int = Field(..., description="Orders created today")
    revenue_this_week_cents: int = Field(..., description="Paid-order revenue from the last 7 days")
    active_product_count: int = Field(..., description="Currently active products")
    contact_messages_needing_attention: int = Field(
        default=0,
        description="Contact messages whose owner notification is not successfully sent",
    )


class AdminAlertResponse(BaseModel):
    """One in-app admin alert."""

    id: str
    alert_type: str
    order_id: str | None = None
    source: str
    severity: str
    title: str
    message: str
    details: dict = Field(default_factory=dict)
    is_read: bool
    created_at: str


class AdminAlertListResponse(BaseModel):
    """Recent admin alerts."""

    alerts: list[AdminAlertResponse]
    total: int


class LowStockProductsResponse(BaseModel):
    """Low-stock products list."""

    products: list[ProductAdminResponse]
    total: int
    threshold: int


class ErasureRequest(BaseModel):
    """Admin-verified identity; execution requires a stable retry identifier."""

    model_config = ConfigDict(extra="forbid")
    mode: Literal["preview", "execute"] = "preview"
    operation_id: UUID | None = None
    email: EmailStr | None = None
    user_id: str | None = Field(default=None, min_length=1, max_length=128)
    session_ids: list[str] = Field(default_factory=list, max_length=100)

    @field_validator("email", "user_id", mode="before")
    @classmethod
    def strip_identity(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("session_ids")
    @classmethod
    def validate_sessions(cls, values: list[str]) -> list[str]:
        if any(not value.strip() or len(value) > 128 for value in values):
            raise ValueError("session identifiers must be nonempty and at most 128 characters")
        return sorted(set(value.strip() for value in values))

    @model_validator(mode="after")
    def require_identity(self) -> "ErasureRequest":
        if self.email is None and self.user_id is None:
            raise ValueError("email or user_id is required; sessions are supporting evidence")
        if self.mode == "execute" and self.operation_id is None:
            raise ValueError("operation_id is required for execution and retry")
        return self


class ErasureCounts(BaseModel):
    matched: int = 0
    changed: int = 0
    deleted: int = 0
    retained: int = 0
    blocked: int = 0
    pending: int = 0


class ErasureResult(BaseModel):
    operation_id: str | None = None
    status: Literal["preview", "local_committed", "retry_required", "review_required", "complete"]
    counts: dict[str, ErasureCounts] = Field(default_factory=dict)
    conflicts: list[str] = Field(default_factory=list)
    retained_reasons: list[str] = Field(default_factory=list)
    manual_follow_up: list[str] = Field(default_factory=list)
    analytics_complete: bool = False
    repeated: bool = False
