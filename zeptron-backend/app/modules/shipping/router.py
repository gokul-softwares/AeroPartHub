"""Public delivery checks on the product page and in the cart (FR-050, FR-052)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse

from app.core.config import AppConfig
from app.core.database import UnitOfWork, get_uow
from app.core.errors import ApiError, unprocessable
from app.core.ratelimit import rate_limit
from app.core.security import CustomerContext, get_optional_customer
from app.modules.accounts.india import PIN_RE
from app.modules.checkout.cart import CartService
from app.modules.shipping.carriers import ShippingSettingsService, chargeable_weight_grams
from app.modules.shipping.tracking import handle_carrier_webhook
from app.modules.shipping.delivery import product_delivery, quote_view
from app.models import Product
from sqlalchemy import select

router = APIRouter()
POSTAL = Query(alias="postalCode", min_length=6, max_length=6)


def _json(data) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True))
    resp.headers["Cache-Control"] = "no-store"
    return resp


def _pin(postal_code: str) -> str:
    if not PIN_RE.match(postal_code):
        raise unprocessable("invalid_pincode", "Enter a valid 6-digit PIN code.", [{"field": "postalCode", "code": "invalid", "message": "Enter a valid 6-digit PIN code."}])
    return postal_code


@router.get("/products/{id_or_slug}/delivery", tags=["Shipping"], summary="Can we deliver this product to a PIN code, when, and for how much?",
            dependencies=[Depends(rate_limit("delivery_check", 60, 60))])
def product_delivery_check(id_or_slug: str, postal_code: str = POSTAL, quantity: int = 1, uow: UnitOfWork = Depends(get_uow)):
    return _json(product_delivery(uow.session, id_or_slug, _pin(postal_code), quantity))


@router.get("/cart/delivery", tags=["Shipping"], summary="Delivery estimate and shipping cost for the current cart", dependencies=[Depends(rate_limit("delivery_check", 60, 60))])
def cart_delivery_check(request: Request, postal_code: str = POSTAL, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    postal_code = _pin(postal_code)
    carts = CartService(uow.session)
    token = request.headers.get("x-cart-token") or request.cookies.get("zp_cart")
    cart = carts.find(customer_id=me.id) if me else (carts.find(guest_token=token) if token else None)
    if cart is None:
        return _json({**quote_view(uow.session, postal_code, 0, 0), "shippingPaise": None, "weightGrams": 0, "cartEmpty": True})
    comp = carts.compute(cart, me.id if me else None, adjust=False)
    ids = [l.item.product_id for l in comp.active_lines]
    dims = {r.id: r for r in uow.session.execute(select(Product.id, Product.weight_grams, Product.length_cm, Product.width_cm, Product.height_cm).where(Product.id.in_(ids))).all()}
    divisor = ShippingSettingsService(uow.session).get()["volumetricDivisor"]
    default = AppConfig.get().default_weight_grams
    weight = sum(chargeable_weight_grams(dims[l.item.product_id].weight_grams or default, dims[l.item.product_id].length_cm, dims[l.item.product_id].width_cm, dims[l.item.product_id].height_cm, divisor) * l.quantity for l in comp.active_lines)
    return _json({**quote_view(uow.session, postal_code, weight, comp.subtotal_paise - comp.discount_paise), "cartEmpty": not comp.active_lines})


# ───────────── courier webhook (authenticated by a shared key, not a session) ─────────────
MAX_WEBHOOK_BYTES = 1024 * 1024


@router.post("/webhooks/dtdc", tags=["Webhooks"], summary="Courier tracking updates. The adapter for the configured courier parses the body; duplicates are ignored")
async def carrier_webhook(request: Request, x_zeptron_webhook_key: str | None = Header(default=None)):
    from starlette.concurrency import run_in_threadpool

    raw = bytearray()
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > MAX_WEBHOOK_BYTES:
            raise ApiError(413, "payload_too_large", "The event is too large.")

    def work() -> dict:
        with UnitOfWork() as uow:  # one transaction: every scan in the call is stored together or retried together
            return handle_carrier_webhook(uow.session, uow, bytes(raw), x_zeptron_webhook_key or "")

    return _json(await run_in_threadpool(work))
