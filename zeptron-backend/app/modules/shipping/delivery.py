"""Public delivery checks (FR-050, FR-052): is a PIN code served, when would it arrive and what would shipping cost."""
from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.errors import not_found, unprocessable
from app.models import Product
from app.modules.catalogue import queries as catalogue_queries
from app.modules.shipping.carriers import Serviceability, ShippingCarrierFactory, ShippingSettingsService, chargeable_weight_grams, delivery_window


def serviceability_view(r: Serviceability) -> dict[str, Any]:
    return {
        "postalCode": r.postal_code, "serviceable": r.serviceable, "etaDays": {"min": r.eta_min, "max": r.eta_max} if r.serviceable else None,
        "estimatedDelivery": delivery_window(r.eta_min, r.eta_max) if r.serviceable else None, "reason": r.reason,
    }


def quote_view(session: Session, postal_code: str, weight_grams: int, subtotal_paise: int) -> dict[str, Any]:
    """Serviceability plus the shipping charge for a given parcel weight and goods value (a courier quote, not a reservation)."""
    carrier = ShippingCarrierFactory.create(session)
    quote = carrier.quote(weight_grams=weight_grams, postal_code=postal_code, subtotal_paise=subtotal_paise)
    view = serviceability_view(carrier.check_serviceability(postal_code))
    view.update(shippingPaise=quote.paise if quote.serviceable else None, freeShipping=quote.free, weightGrams=weight_grams,
                freeShippingThresholdPaise=ShippingSettingsService(session).get()["freeShippingThresholdPaise"], singleOption=True)
    return view


def product_delivery(session: Session, key: str, postal_code: str, quantity: int) -> dict[str, Any]:
    row = catalogue_queries.fetch_row(session, key, public=True)
    if not row:
        raise not_found("product_not_found", "Product not found.")
    if quantity < 1 or quantity > AppConfig.get().max_quantity_per_line:
        raise unprocessable("invalid_quantity", "Choose a valid quantity.")
    p = session.execute(select(Product.weight_grams, Product.length_cm, Product.width_cm, Product.height_cm).where(Product.id == row["id"])).one()
    divisor = ShippingSettingsService(session).get()["volumetricDivisor"]
    unit = chargeable_weight_grams(p.weight_grams or AppConfig.get().default_weight_grams, p.length_cm, p.width_cm, p.height_cm, divisor)
    return {"productId": row["id"], "quantity": quantity, **quote_view(session, postal_code, unit * quantity, int(row["price_paise"]) * quantity)}
