"""/me — the signed-in customer's profile, addresses, wishlist and security settings (FR-027)."""
from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, Depends, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import EmailStr, Field

from app.core.database import UnitOfWork, get_uow
from app.core.security import CustomerContext, get_customer
from app.modules.accounts.service import AccountService
from app.modules.auth.otp import challenge_view
from app.modules.auth.service import CustomerAuthService, customer_view
from app.schemas import CamelModel, StrictModel

router = APIRouter(prefix="/me")


class ProfileUpdate(StrictModel):
    full_name: str | None = Field(default=None, max_length=100)
    phone: str | None = Field(default=None, max_length=20)
    alternate_phone: str | None = Field(default=None, max_length=20)
    notification_channel: Literal["email", "whatsapp"] | None = None


class AddressIn(StrictModel):
    recipient: str = Field(min_length=2, max_length=100)
    phone: str = Field(max_length=20)
    line1: str = Field(min_length=3, max_length=200)
    line2: str = Field(default="", max_length=200)
    city: str = Field(min_length=2, max_length=80)
    state: str = Field(max_length=60)
    postal_code: str = Field(max_length=10)
    type: Literal["home", "office", "warehouse", "other"] = "home"
    is_default: bool = False


class AddressPatch(StrictModel):
    recipient: str | None = Field(default=None, min_length=2, max_length=100)
    phone: str | None = Field(default=None, max_length=20)
    line1: str | None = Field(default=None, min_length=3, max_length=200)
    line2: str | None = Field(default=None, max_length=200)
    city: str | None = Field(default=None, min_length=2, max_length=80)
    state: str | None = Field(default=None, max_length=60)
    postal_code: str | None = Field(default=None, max_length=10)
    type: Literal["home", "office", "warehouse", "other"] | None = None
    is_default: bool | None = None


class EmailChangeIn(StrictModel):
    new_email: EmailStr
    password: str | None = Field(default=None, max_length=128)


class WishlistMergeIn(StrictModel):
    product_ids: list[str] = Field(max_length=100)


def _json(data: Any, status: int = 200) -> JSONResponse:
    resp = JSONResponse(jsonable_encoder(data, by_alias=True), status_code=status)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@router.get("", tags=["Account"], summary="My profile")
def get_me(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return _json(customer_view(AccountService(uow.session, me.id).customer()))


@router.patch("", tags=["Account"], summary="Edit profile (saves immediately)")
def update_me(dto: ProfileUpdate, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return _json(AccountService(uow.session, me.id).update_profile(dto.model_dump(exclude_unset=True)))


@router.post("/email/change", tags=["Account"], status_code=202, summary="Start an email change: OTP is sent to the NEW address")
def email_change(dto: EmailChangeIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    ch = CustomerAuthService(uow).start_email_change(me.id, dto.new_email, dto.password)
    return _json({"challenge": challenge_view(ch)}, 202)  # confirm with POST /auth/otp/verify


@router.get("/addresses", tags=["Account"])
def list_addresses(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return _json({"data": AccountService(uow.session, me.id).list_addresses()})


@router.post("/addresses", tags=["Account"], status_code=201)
def create_address(dto: AddressIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return _json(AccountService(uow.session, me.id).create_address(dto.model_dump()), 201)


@router.patch("/addresses/{address_id}", tags=["Account"])
def update_address(address_id: str, dto: AddressPatch, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return _json(AccountService(uow.session, me.id).update_address(address_id, dto.model_dump(exclude_unset=True)))


@router.delete("/addresses/{address_id}", tags=["Account"], status_code=204)
def delete_address(address_id: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    AccountService(uow.session, me.id).delete_address(address_id)
    return Response(status_code=204)


@router.get("/wishlist", tags=["Account"])
def get_wishlist(uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    return _json(AccountService(uow.session, me.id).wishlist())


@router.post("/wishlist/merge", tags=["Account"], summary="Merge a guest wishlist after sign-in")
def merge_wishlist(dto: WishlistMergeIn, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    svc = AccountService(uow.session, me.id)
    svc.merge_wishlist(dto.product_ids)
    uow.session.flush()
    return _json(svc.wishlist())


@router.put("/wishlist/{product_id}", tags=["Account"], status_code=204)
def add_wishlist(product_id: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    AccountService(uow.session, me.id).add_to_wishlist(product_id)
    return Response(status_code=204)


@router.delete("/wishlist/{product_id}", tags=["Account"], status_code=204)
def remove_wishlist(product_id: str, uow: UnitOfWork = Depends(get_uow), me: CustomerContext = Depends(get_customer)):
    AccountService(uow.session, me.id).remove_from_wishlist(product_id)
    return Response(status_code=204)
