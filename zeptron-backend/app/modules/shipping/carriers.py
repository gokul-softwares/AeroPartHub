"""Shipping quotes behind a carrier interface (Factory + Strategy).

M04 ships the owner-configurable `RateCardCarrier` (weight slabs + pincode blocklist stored in `site_settings`). The DTDC adapter
(live serviceability, AWB, tracking) arrives with M07 and registers itself in `ShippingCarrierFactory` as `dtdc`.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Protocol

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import AppConfig
from app.core.errors import unprocessable
from app.models import SiteSetting
from app.modules.accounts.india import PIN_RE

SETTINGS_KEY = "shipping"
DEFAULT_SETTINGS: dict[str, Any] = {
    "freeShippingThresholdPaise": 500000,
    "defaultWeightGrams": 500,
    "etaDays": {"min": 3, "max": 7},
    "slabs": [{"upToGrams": 500, "paise": 6000}, {"upToGrams": 1000, "paise": 9000}, {"upToGrams": 2000, "paise": 14000}, {"upToGrams": 5000, "paise": 24000}],
    "extraPerKgPaise": 4000,
    "unserviceablePincodePrefixes": [],
    "ownerApproved": False,  # placeholder rates until the owner confirms the DTDC contract (open decision)
}


@dataclass
class Serviceability:
    postal_code: str
    serviceable: bool
    eta_min: int | None = None
    eta_max: int | None = None
    reason: str | None = None


@dataclass
class ShippingQuote:
    carrier: str
    serviceable: bool
    paise: int  # gross, GST included
    free: bool
    eta_min: int | None
    eta_max: int | None
    reason: str | None = None


class ShippingCarrier(Protocol):
    code: str

    def check_serviceability(self, postal_code: str) -> Serviceability: ...

    def quote(self, *, weight_grams: int, postal_code: str, subtotal_paise: int) -> ShippingQuote: ...


class ShippingSettingsService:
    def __init__(self, session: Session) -> None:
        self.s = session

    def get(self) -> dict[str, Any]:
        row = self.s.get(SiteSetting, SETTINGS_KEY)
        return {**DEFAULT_SETTINGS, **(row.value if row else {})}

    def save(self, value: dict[str, Any]) -> dict[str, Any]:
        value = self.validate(value)
        row = self.s.get(SiteSetting, SETTINGS_KEY)
        if row:
            row.value = value
        else:
            self.s.add(SiteSetting(key=SETTINGS_KEY, value=value))
        self.s.flush()
        return value

    @staticmethod
    def validate(v: dict[str, Any]) -> dict[str, Any]:
        errs: list[dict] = []
        out = {**DEFAULT_SETTINGS, **v}
        if not isinstance(out["freeShippingThresholdPaise"], int) or out["freeShippingThresholdPaise"] < 0:
            errs.append({"field": "freeShippingThresholdPaise", "code": "invalid", "message": "Integer paise >= 0 (0 disables free shipping)."})
        slabs = out["slabs"]
        if not isinstance(slabs, list) or not slabs:
            errs.append({"field": "slabs", "code": "required", "message": "At least one weight slab."})
        else:
            last = 0
            for i, sl in enumerate(slabs):
                if not (isinstance(sl.get("upToGrams"), int) and sl["upToGrams"] > last and isinstance(sl.get("paise"), int) and sl["paise"] >= 0):
                    errs.append({"field": f"slabs.{i}", "code": "invalid", "message": "upToGrams must increase; paise >= 0."})
                    break
                last = sl["upToGrams"]
        if not isinstance(out["extraPerKgPaise"], int) or out["extraPerKgPaise"] < 0:
            errs.append({"field": "extraPerKgPaise", "code": "invalid", "message": "Integer paise >= 0."})
        eta = out["etaDays"]
        if not (isinstance(eta, dict) and isinstance(eta.get("min"), int) and isinstance(eta.get("max"), int) and 0 < eta["min"] <= eta["max"]):
            errs.append({"field": "etaDays", "code": "invalid", "message": "min <= max, both > 0."})
        if not isinstance(out["defaultWeightGrams"], int) or out["defaultWeightGrams"] <= 0:
            errs.append({"field": "defaultWeightGrams", "code": "invalid", "message": "Positive integer."})
        pre = out["unserviceablePincodePrefixes"]
        if not isinstance(pre, list) or any(not (isinstance(p, str) and p.isdigit() and 1 <= len(p) <= 6) for p in pre):
            errs.append({"field": "unserviceablePincodePrefixes", "code": "invalid", "message": "List of 1-6 digit prefixes."})
        if errs:
            raise unprocessable("invalid_shipping_settings", "The shipping settings are not valid.", errs)
        out["ownerApproved"] = bool(out.get("ownerApproved"))
        return out


class RateCardCarrier:
    code = "ratecard"

    def __init__(self, settings: dict[str, Any]) -> None:
        self.cfg = settings

    def check_serviceability(self, postal_code: str) -> Serviceability:
        pin = (postal_code or "").strip()
        eta = self.cfg["etaDays"]
        if not PIN_RE.match(pin):
            return Serviceability(pin, False, reason="invalid_pincode")
        if any(pin.startswith(p) for p in self.cfg["unserviceablePincodePrefixes"]):
            return Serviceability(pin, False, reason="not_serviceable")
        return Serviceability(pin, True, eta["min"], eta["max"])

    def quote(self, *, weight_grams: int, postal_code: str, subtotal_paise: int) -> ShippingQuote:
        svc = self.check_serviceability(postal_code)
        if not svc.serviceable:
            return ShippingQuote(self.code, False, 0, False, None, None, svc.reason)
        threshold = self.cfg["freeShippingThresholdPaise"]
        if threshold > 0 and subtotal_paise >= threshold:
            return ShippingQuote(self.code, True, 0, True, svc.eta_min, svc.eta_max)
        w = max(weight_grams, 1)
        slabs = self.cfg["slabs"]
        for sl in slabs:
            if w <= sl["upToGrams"]:
                return ShippingQuote(self.code, True, sl["paise"], False, svc.eta_min, svc.eta_max)
        top = slabs[-1]
        extra_kg = math.ceil((w - top["upToGrams"]) / 1000)
        return ShippingQuote(self.code, True, top["paise"] + extra_kg * self.cfg["extraPerKgPaise"], False, svc.eta_min, svc.eta_max)


class ShippingCarrierFactory:
    """Chooses the carrier from configuration. M07 registers the live DTDC adapter here."""

    _registry = {"ratecard": lambda session: RateCardCarrier(ShippingSettingsService(session).get())}

    @classmethod
    def create(cls, session: Session) -> ShippingCarrier:
        key = AppConfig.get().shipping_provider.lower()
        if key not in cls._registry:
            raise RuntimeError(f"Unknown SHIPPING_PROVIDER '{key}'. Available: {', '.join(cls._registry)}.")
        return cls._registry[key](session)

    @classmethod
    def register(cls, key: str, creator) -> None:
        cls._registry[key] = creator
