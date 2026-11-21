"""Operational commands.

    python -m app.cli create-owner --email owner@zeptron.co --name "Full Name"

Creates the first Owner/Admin (state `invited`) and prints the one-time set-password link (valid 72 h). Use this to bootstrap
production, where no staff exist yet and the development seed is disabled.
"""
from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone

from sqlalchemy import func, select

from app.core.config import AppConfig
from app.core.database import Database, UnitOfWork
from app.core.ids import new_id
from app.models_auth import StaffMember, StaffRole
from app.modules.auth.tokens import AuthTokenService


def create_owner(email: str, name: str) -> str:
    cfg = AppConfig.get()
    email = email.strip().lower()
    if email.rsplit("@", 1)[-1] not in [d.lower() for d in cfg.staff_email_domains]:
        raise SystemExit(f"Email must be on an allowed staff domain: {', '.join(cfg.staff_email_domains)}")
    with UnitOfWork() as uow:
        s = uow.session
        if s.execute(select(StaffMember.id).where(func.lower(StaffMember.email) == email)).first():
            raise SystemExit("A staff member with that email already exists.")
        st = StaffMember(id=new_id("staff"), full_name=name.strip(), email=email, state="invited", invited_at=datetime.now(timezone.utc))
        s.add(st)
        s.flush()
        s.add(StaffRole(staff_id=st.id, role="owner_admin"))
        raw = AuthTokenService(s).issue(kind="staff_setup", realm="staff", email=email, subject_id=st.id)
    return f"{cfg.admin_base_url.rstrip('/')}/setup-password?token={raw}"


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m app.cli")
    sub = ap.add_subparsers(dest="cmd", required=True)
    co = sub.add_parser("create-owner", help="create the first Owner/Admin and print the set-password link")
    co.add_argument("--email", required=True)
    co.add_argument("--name", required=True)
    sub.add_parser("detect-abandoned", help="flag idle carts (run every ~15 minutes)")
    sub.add_parser("expire-unpaid", help="cancel unpaid orders past their payment window and release their stock (run every minute)")
    args = ap.parse_args(argv)
    if args.cmd == "create-owner":
        print(create_owner(args.email, args.name))
    elif args.cmd == "detect-abandoned":
        from app.modules.marketing.abandoned import detect_abandoned_carts

        print(f"flagged {detect_abandoned_carts()} cart(s)")
    elif args.cmd == "expire-unpaid":
        from app.modules.checkout.service import expire_unpaid_orders

        print(f"expired {expire_unpaid_orders()} order(s)")
    Database.get_instance().close()


if __name__ == "__main__":
    main(sys.argv[1:])
