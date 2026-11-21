"""/cart, /checkout, /orders — guest-capable cart, server-priced checkout, idempotent order placement."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Header, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import Field

from app.core.config import AppConfig
from app.core.database import UnitOfWork, get_uow
from app.core.errors import ApiError, not_found
from app.core.ratelimit import rate_limit
from app.core.security import CustomerContext, get_customer, get_optional_customer
from app.models_commerce import CartOffer, Order
from app.modules.accounts.service import AccountService
from app.modules.checkout.cart import CartService, token_hash
from app.modules.checkout.service import CheckoutService, read_preview
from app.modules.shipping.carriers import ShippingCarrierFactory
from app.schemas import StrictModel

router = APIRouter()
GUEST_COOKIE = "zp_cart"


class AddItemIn(StrictModel):
    product_id: str
    quantity: int = Field(default=1, ge=1, le=100)


class QuantityIn(StrictModel):
    quantity: int = Field(ge=0, le=100)


class CouponIn(StrictModel):
    code: str = Field(min_length=1, max_length=30)


class OfferIn(StrictModel):
    token: str = Field(min_length=10, max_length=2000)


class ServiceabilityIn(StrictModel):
    postal_code: str = Field(min_length=6, max_length=6)


class PreviewIn(StrictModel):
    shipping_address_id: str
    billing_address_id: str | None = None
    gstin: str | None = Field(default=None, max_length=15)
    coupon_code: str | None = Field(default=None, max_length=30)


class PlaceOrderIn(PreviewIn):
    preview_token: str
    notes: str = Field(default="", max_length=500)


def _json(data: Any, status: int = 200, headers: dict[str, str] | None = None) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status, headers=headers)
    resp.headers["Cache-Control"] = "no-store"
    return resp


def _guest_token(request: Request) -> str | None:
    return request.headers.get("x-cart-token") or request.cookies.get(GUEST_COOKIE)


def _cart_response(request: Request, view: dict, issued_token: str | None, status: int = 200) -> JSONResponse:
    body = dict(view)
    mobile = request.headers.get("x-client", "").lower() == "mobile"
    if issued_token and mobile:
        body["cartToken"] = issued_token  # native clients keep it and send it back as X-Cart-Token
    resp = _json(body, status)
    if issued_token and not mobile:
        cfg = AppConfig.get()
        resp.set_cookie(GUEST_COOKIE, issued_token, httponly=True, secure=cfg.cookie_secure, samesite="lax", max_age=30 * 24 * 3600, path="/", domain=cfg.cookie_domain)
    return resp


def _empty_view() -> dict:
    return {"id": None, "items": [], "coupon": None, "offer": None, "hasPreOrder": False, "warnings": [],
            "totals": {"itemCount": 0, "subtotalPaise": 0, "discountPaise": 0, "totalPaise": 0, "freeShippingRemainingPaise": None, "taxInclusive": AppConfig.get().tax_inclusive_prices}}


def _owner(request: Request, me: CustomerContext | None) -> dict:
    return {"customer_id": me.id if me else None, "guest_token": None if me else _guest_token(request)}


# ───────────── cart ─────────────
@router.get("/cart", tags=["Cart"], summary="Current cart (empty object when none)")
def get_cart(request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    svc = CartService(uow.session)
    cart = svc.find(**_owner(request, me))
    return _json(svc.view(cart, me.id if me else None) if cart else _empty_view())


@router.post("/cart/items", tags=["Cart"], summary="Add (or increase) a product; capped to available stock")
def add_item(dto: AddItemIn, request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    svc = CartService(uow.session)
    cart, issued = svc.get_or_create(**_owner(request, me))
    return _cart_response(request, svc.add_item(cart, dto.product_id, dto.quantity, me.id if me else None), issued)


def _existing_cart(svc: CartService, request: Request, me: CustomerContext | None):
    cart = svc.find(**_owner(request, me))
    if cart is None:
        raise not_found("cart_not_found", "You do not have a cart yet.")
    return cart


@router.patch("/cart/items/{line_id}", tags=["Cart"], summary="Set a line quantity (0 removes it)")
def update_item(line_id: str, dto: QuantityIn, request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    svc = CartService(uow.session)
    return _json(svc.update_item(_existing_cart(svc, request, me), line_id, dto.quantity, me.id if me else None))


@router.delete("/cart/items/{line_id}", tags=["Cart"])
def remove_item(line_id: str, request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    svc = CartService(uow.session)
    return _json(svc.remove_item(_existing_cart(svc, request, me), line_id, me.id if me else None))


@router.delete("/cart", tags=["Cart"], summary="Empty the cart")
def clear_cart(request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    svc = CartService(uow.session)
    cart = svc.find(**_owner(request, me))
    return _json(svc.clear(cart, me.id if me else None) if cart else _empty_view())


@router.post("/cart/coupon", tags=["Cart"], summary="Apply a coupon (422 coupon_* with a clear reason when it cannot be used)")
def apply_coupon(dto: CouponIn, request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    svc = CartService(uow.session)
    return _json(svc.apply_coupon(_existing_cart(svc, request, me), dto.code, me.id if me else None))


@router.delete("/cart/coupon", tags=["Cart"])
def remove_coupon(request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext | None = Depends(get_optional_customer)):
    svc = CartService(uow.session)
    return _json(svc.remove_coupon(_existing_cart(svc, request, me), me.id if me else None))


@router.post("/cart/merge", tags=["Cart"], summary="After sign-in: merge the guest cart into the account cart (quantities add up, capped by stock)")
def merge_cart(request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    token = _guest_token(request)
    svc = CartService(uow.session)
    view = svc.merge(me.id, token) if token else svc.view(svc.get_or_create(customer_id=me.id)[0], me.id)
    resp = _json(view)
    resp.delete_cookie(GUEST_COOKIE, path="/", domain=AppConfig.get().cookie_domain)
    return resp


@router.get("/cart/offer", tags=["Cart"], summary="The special offer applied to my cart, if any")
def get_offer(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    svc = CartService(uow.session)
    cart = svc.find(customer_id=me.id)
    view = svc.view(cart, me.id) if cart else _empty_view()
    return _json({"offer": view["offer"]})


@router.post("/cart/offer", tags=["Cart"], summary="Redeem the offer link emailed by Zeptron (signed, expiring, tied to your account)")
def apply_offer(dto: OfferIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    data = read_preview(dto.token, "offer_expired", "This offer has expired.", "offer_invalid")
    if data.get("k") != "offer" or data.get("u") != me.id:
        raise ApiError(400, "offer_invalid", "This link or token is not valid.")
    offer = uow.session.get(CartOffer, data["o"])
    svc = CartService(uow.session)
    cart = svc.find(customer_id=me.id)
    from app.models_commerce import AbandonedCart

    ab = uow.session.get(AbandonedCart, offer.abandoned_cart_id) if offer else None
    if offer is None or ab is None or cart is None or ab.cart_id != cart.id or offer.state != "sent":
        raise ApiError(409, "offer_not_available", "This offer can no longer be applied to your cart.")
    from datetime import datetime, timezone

    if offer.expires_at < datetime.now(timezone.utc):
        raise ApiError(409, "offer_expired", "This offer has expired.")
    cart.offer_id, cart.coupon_code = offer.id, None
    uow.session.flush()
    return _json(svc.view(cart, me.id))


@router.delete("/cart/offer", tags=["Cart"], status_code=204)
def remove_offer(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    cart = CartService(uow.session).find(customer_id=me.id)
    if cart:
        cart.offer_id = None
    return Response(status_code=204)


@router.post("/me/wishlist/{product_id}/move-to-cart", tags=["Account"], summary="Move a wishlist item to the cart (FR-031)")
def move_to_cart(product_id: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    svc = CartService(uow.session)
    cart, _ = svc.get_or_create(customer_id=me.id)
    view = svc.add_item(cart, product_id, 1, me.id)  # 409 out_of_stock leaves the wishlist untouched
    AccountService(uow.session, me.id).remove_from_wishlist(product_id)
    return _json(view)


# ───────────── checkout ─────────────
@router.post("/checkout/serviceability", tags=["Checkout"], summary="Can we deliver to this PIN code, and how long does it take?", dependencies=[Depends(rate_limit("serviceability", 60, 60))])
def serviceability(dto: ServiceabilityIn, uow: UnitOfWork = Depends(get_uow)):
    r = ShippingCarrierFactory.create(uow.session).check_serviceability(dto.postal_code)
    return _json({"postalCode": r.postal_code, "serviceable": r.serviceable, "etaDays": {"min": r.eta_min, "max": r.eta_max} if r.serviceable else None, "reason": r.reason})


@router.post("/checkout/preview", tags=["Checkout"], summary="Authoritative order summary: items, discount, shipping, GST split, total (not a reservation)")
def checkout_preview(dto: PreviewIn, request: Request, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    body = {"shippingAddressId": dto.shipping_address_id, "billingAddressId": dto.billing_address_id, "gstin": dto.gstin, "couponCode": dto.coupon_code}
    return _json(CheckoutService(uow, me.id, _channel(request)).preview(body))


def _channel(request: Request) -> str:
    return "mobile" if request.headers.get("x-client", "").lower() == "mobile" else "web"


@router.post("/orders", tags=["Orders"], status_code=201, summary="Place the order (needs Idempotency-Key). Reserves stock atomically")
def place_order(dto: PlaceOrderIn, request: Request, idempotency_key: str | None = Header(default=None), uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    if not idempotency_key or not (8 <= len(idempotency_key) <= 128):
        raise ApiError(400, "idempotency_key_required", "Send an Idempotency-Key header (8-128 characters).")
    body = {"shippingAddressId": dto.shipping_address_id, "billingAddressId": dto.billing_address_id, "gstin": dto.gstin, "couponCode": dto.coupon_code, "notes": dto.notes, "previewToken": dto.preview_token}
    view, created = CheckoutService(uow, me.id, _channel(request)).place_order(body, idempotency_key)
    return _json({"order": view}, 201 if created else 200, {"Idempotent-Replayed": "false" if created else "true"})


@router.get("/me/orders/{order_number}", tags=["Orders"], summary="Order confirmation view (full order management arrives with M05)")
def my_order(order_number: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    from sqlalchemy import select

    o = uow.session.execute(select(Order).where(Order.order_number == order_number, Order.customer_id == me.id)).scalar_one_or_none()
    if o is None:
        raise not_found("order_not_found", "Order not found.")
    return _json(CheckoutService(uow, me.id).order_view(o))
