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


def mark_paid(order_number: str) -> str:
    """Stand-in for a verified Razorpay payment. Refuses to run in production: only M06 may confirm real payments."""
    if AppConfig.get().is_production:
        raise SystemExit("mark-paid is disabled in production.")
    from app.modules.orders.service import OrderWorkflowService

    with UnitOfWork() as uow:
        order = OrderWorkflowService(uow).confirm_payment(order_number)
        return f"{order.order_number}: payment {order.payment_status}"


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(prog="python -m app.cli")
    sub = ap.add_subparsers(dest="cmd", required=True)
    co = sub.add_parser("create-owner", help="create the first Owner/Admin and print the set-password link")
    co.add_argument("--email", required=True)
    co.add_argument("--name", required=True)
    sub.add_parser("detect-abandoned", help="flag idle carts (run every ~15 minutes)")
    sub.add_parser("expire-unpaid", help="cancel unpaid orders past their payment window and release their stock (run every minute)")
    sub.add_parser("send-notifications", help="send queued or failed-once emails (run every minute)")
    sub.add_parser("refresh-sales-stats", help="recount 30-day units sold for Popular Products (run daily)")
    mp = sub.add_parser("mark-paid", help="DEVELOPMENT ONLY: mark an order paid until Razorpay (M06) is built")
    mp.add_argument("order_number")
    args = ap.parse_args(argv)
    if args.cmd == "create-owner":
        print(create_owner(args.email, args.name))
    elif args.cmd == "detect-abandoned":
        from app.modules.marketing.abandoned import detect_abandoned_carts

        print(f"flagged {detect_abandoned_carts()} cart(s)")
    elif args.cmd == "expire-unpaid":
        from app.modules.checkout.service import expire_unpaid_orders

        print(f"expired {expire_unpaid_orders()} order(s)")
    elif args.cmd == "send-notifications":
        from app.modules.notifications.service import dispatch_pending

        print(f"sent {dispatch_pending(200)} email(s)")
    elif args.cmd == "refresh-sales-stats":
        from app.modules.orders.service import refresh_sales_stats

        with UnitOfWork() as uow:
            print(f"updated {refresh_sales_stats(uow.session)} product(s)")
    elif args.cmd == "mark-paid":
        print(mark_paid(args.order_number))
    Database.get_instance().close()


if __name__ == "__main__":
    main(sys.argv[1:])
