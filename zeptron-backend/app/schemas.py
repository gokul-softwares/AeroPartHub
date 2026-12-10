"""Pydantic models: camelCase on the wire (docs/api/openapi.yaml), snake_case in Python."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class StrictModel(CamelModel):
    """Admin request bodies: unknown fields are rejected (e.g. there is no way to set stock on a product)."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


# ───────────── shared outputs ─────────────
class MediaRefOut(CamelModel):
    id: str
    url: str
    alt: str = ""
    is_primary: bool = False
    sort_order: int = 0


class ActiveDealOut(CamelModel):
    deal_id: str
    name: str
    ends_at: datetime


class PriceOut(CamelModel):
    selling_paise: int
    mrp_paise: int | None = None
    discount_percent: int | None = None
    tax_inclusive: bool = True
    gst_rate_percent: float | None = None
    active_deal: ActiveDealOut | None = None


class AvailabilityOut(CamelModel):
    state: Literal["in_stock", "low_stock", "out_of_stock", "pre_order"]
    available: int
    expected_available_on: date | None = None


class SpecValueOut(CamelModel):
    key: str
    label: str
    value: str
    numeric: float | None = None
    unit: str | None = None


class RatingOut(CamelModel):
    average: float
    count: int


class BrandRefOut(CamelModel):
    id: str
    name: str


class CategoryRefOut(CamelModel):
    id: str
    name: str
    slug: str
    path: list[str]


class ProductSummaryOut(CamelModel):
    id: str
    slug: str
    sku: str
    name: str
    brand: BrandRefOut
    category: CategoryRefOut
    primary_image: MediaRefOut | None = None
    price: PriceOut
    rating: RatingOut
    availability: AvailabilityOut
    badges: list[Literal["best_seller", "pre_order", "deal", "new"]] = Field(default_factory=list, max_length=1)
    spec_highlights: list[SpecValueOut] = Field(default_factory=list)


class TaxBreakdownOut(CamelModel):
    base_paise: int
    gst_total_paise: int
    intra_state: dict[str, int]
    inter_state: dict[str, int]


class DgcaOut(CamelModel):
    applies: bool = False
    prominent: bool = False
    notes: str = ""
    source: Literal["product", "default"] | None = None


class ProductDetailOut(ProductSummaryOut):
    description: str = ""
    use_case: str = ""
    model_number: str = ""
    mpn: str = ""
    images: list[MediaRefOut] = Field(default_factory=list)
    specs: list[SpecValueOut] = Field(default_factory=list)
    compliance_notes: str = ""
    dgca: DgcaOut = Field(default_factory=DgcaOut)
    hsn: str | None = None
    replacement_window_days: int = 7
    tax_breakdown: TaxBreakdownOut | None = None
    related_product_ids: list[str] = Field(default_factory=list)
    canonical_url: str


class ProductAdminOut(ProductDetailOut):
    publication: Literal["draft", "on_sale", "stopped"]
    cost_paise: int | None = None
    weight_grams: int | None = None
    length_cm: int | None = None
    width_cm: int | None = None
    height_cm: int | None = None
    best_seller: bool
    pre_order: bool
    pre_order_expected_on: date | None = None
    inventory: dict[str, int]
    readiness: dict[str, Any]
    needs_review: bool = False
    version: int
    updated_at: datetime


class SpecFieldOut(CamelModel):
    id: str | None = None
    key: str
    label: str
    type: Literal["numeric", "enum", "text"]
    unit: str | None = None
    required: bool = False
    filterable: bool = False
    sort_order: int = 0


class CategoryOut(CamelModel):
    id: str
    name: str
    slug: str
    image: MediaRefOut | None = None
    sort_order: int = 0
    enabled: bool = True
    show_on_home: bool = False
    parent_id: str | None = None
    children: list["CategoryOut"] = Field(default_factory=list)
    spec_fields: list[SpecFieldOut] = Field(default_factory=list)
    product_count: int | None = None
    version: int | None = None


class BrandOut(CamelModel):
    id: str
    name: str
    slug: str
    enabled: bool = True
    product_count: int = 0
    updated_at: datetime | None = None
    version: int | None = None


class ReviewOut(CamelModel):
    id: str
    author: dict[str, str]
    rating: int
    title: str = ""
    body: str = ""
    verified_purchase: bool = True
    created_at: datetime


class DealPublicOut(CamelModel):
    id: str
    name: str
    placement: str
    discount_type: str
    value: float
    ends_at: datetime


class DealOut(CamelModel):
    id: str
    name: str
    placement: Literal["todays_deal", "week_deal", "other"]
    product_id: str
    sku: str | None = None
    product_name: str | None = None
    discount_type: Literal["percentage", "amount"]
    value: float
    starts_at: datetime
    ends_at: datetime
    state: Literal["scheduled", "active", "expired", "inactive"]
    active: bool
    version: int


# ───────────── admin inputs ─────────────
class SpecFieldIn(StrictModel):
    key: str = Field(min_length=1, max_length=64, pattern=r"^[a-z0-9_]+$")
    label: str = Field(min_length=1, max_length=80)
    type: Literal["numeric", "enum", "text"] = "text"
    unit: str | None = Field(default=None, max_length=20)
    required: bool = False
    filterable: bool = False
    sort_order: int = 0

    @field_validator("filterable")
    @classmethod
    def _text_not_filterable(cls, v: bool, info):
        if v and info.data.get("type") == "text":
            raise ValueError("text spec fields cannot be filterable; use numeric or enum")
        return v


class CategoryCreate(StrictModel):
    name: str = Field(min_length=1, max_length=80)
    parent_id: str | None = None
    image_url: str | None = None
    sort_order: int | None = None
    show_on_home: bool = False
    description: str = ""


class CategoryUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    parent_id: str | None = Field(default=None)
    image_url: str | None = None
    enabled: bool | None = None
    show_on_home: bool | None = None
    description: str | None = None


class CategoryOrderIn(StrictModel):
    parent_id: str | None = None
    ordered_ids: list[str] = Field(min_length=1)


class BrandCreate(StrictModel):
    name: str = Field(min_length=1, max_length=80)


class BrandUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    enabled: bool | None = None


class ProductImageIn(StrictModel):
    media_id: str | None = None
    url: str | None = None
    alt: str = ""
    is_primary: bool = False


class ProductCreate(StrictModel):
    name: str = Field(min_length=2, max_length=200)
    sku: str = Field(min_length=2, max_length=64, pattern=r"^[A-Za-z0-9._\-]+$")
    brand_id: str
    category_id: str
    model_number: str = ""
    mpn: str = ""
    description: str = ""
    use_case: str = ""
    specs: dict[str, str] = Field(default_factory=dict)
    selling_paise: int = Field(ge=0)
    mrp_paise: int | None = Field(default=None, ge=0)
    cost_paise: int | None = Field(default=None, ge=0)
    gst_rate_percent: float | None = Field(default=None, ge=0, le=100)
    hsn: str | None = None
    replacement_window_days: int = Field(default=7, ge=0, le=60)
    weight_grams: int | None = Field(default=None, ge=1, le=100000)
    length_cm: int | None = Field(default=None, ge=1, le=300)
    width_cm: int | None = Field(default=None, ge=1, le=300)
    height_cm: int | None = Field(default=None, ge=1, le=300)
    best_seller: bool = False
    pre_order: bool = False
    pre_order_expected_on: date | None = None
    compliance_notes: str = ""
    related_product_ids: list[str] = Field(default_factory=list, max_length=8)
    images: list[ProductImageIn] = Field(default_factory=list, max_length=5)
    opening_stock: int = Field(default=0, ge=0)
    stock_threshold: int = Field(default=0, ge=0)


class ProductUpdate(StrictModel):
    """Partial update. Stock is never edited here (inventory ledger only)."""

    name: str | None = Field(default=None, min_length=2, max_length=200)
    sku: str | None = Field(default=None, min_length=2, max_length=64, pattern=r"^[A-Za-z0-9._\-]+$")
    brand_id: str | None = None
    category_id: str | None = None
    model_number: str | None = None
    mpn: str | None = None
    description: str | None = None
    use_case: str | None = None
    specs: dict[str, str] | None = None
    selling_paise: int | None = Field(default=None, ge=0)
    mrp_paise: int | None = Field(default=None, ge=0)
    cost_paise: int | None = Field(default=None, ge=0)
    gst_rate_percent: float | None = Field(default=None, ge=0, le=100)
    hsn: str | None = None
    replacement_window_days: int | None = Field(default=None, ge=0, le=60)
    weight_grams: int | None = Field(default=None, ge=1, le=100000)
    length_cm: int | None = Field(default=None, ge=1, le=300)
    width_cm: int | None = Field(default=None, ge=1, le=300)
    height_cm: int | None = Field(default=None, ge=1, le=300)
    best_seller: bool | None = None
    pre_order: bool | None = None
    pre_order_expected_on: date | None = None
    compliance_notes: str | None = None


class RelatedProductsIn(StrictModel):
    product_ids: list[str] = Field(max_length=8)


class ImageOrderIn(StrictModel):
    ordered_media_ids: list[str] = Field(min_length=1)


class DealIn(StrictModel):
    name: str = Field(min_length=2, max_length=120)
    placement: Literal["todays_deal", "week_deal", "other"]
    product_id: str
    discount_type: Literal["percentage", "amount"]
    value: float = Field(gt=0)
    starts_at: datetime
    ends_at: datetime
    force: bool = False


class DealUpdate(StrictModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    placement: Literal["todays_deal", "week_deal", "other"] | None = None
    product_id: str | None = None
    discount_type: Literal["percentage", "amount"] | None = None
    value: float | None = Field(default=None, gt=0)
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    force: bool = False


class PopularOrderIn(StrictModel):
    ordered_product_ids: list[str] = Field(max_length=24)


class StorefrontDraftIn(StrictModel):
    content: Any
