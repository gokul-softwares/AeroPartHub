"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity, Bell, Box, Briefcase, ChartColumn, CirclePlus, Download, FileText, Folder, Home, Image as ImageIcon, Layers, LayoutGrid, LifeBuoy, LogOut,
  Package, Percent, RotateCcw, Scissors, Send, Settings, Shield, ShieldCheck, ShoppingCart, Tag, TrendingUp, Upload, Users, Zap, type LucideIcon,
} from "lucide-react";
import { useAdminStore } from "@zeptron/store";
import { adminHomeFor, adminNavGroupsFor, adminSegment, canOpen, type AdminPageId } from "@zeptron/utils";
import { STORE_URL } from "@/lib/config";

const ICONS: Record<string, LucideIcon> = {
  home: Home, layers: Layers, box: Box, package: Package, "rotate-ccw": RotateCcw, "file-text": FileText, users: Users, "life-buoy": LifeBuoy,
  image: ImageIcon, grid: LayoutGrid, "trending-up": TrendingUp, percent: Percent, folder: Folder, tag: Tag, "plus-circle": CirclePlus, upload: Upload,
  download: Download, bell: Bell, "bar-chart-2": ChartColumn, briefcase: Briefcase, zap: Zap, scissors: Scissors, "shopping-cart": ShoppingCart,
  send: Send, shield: Shield, activity: Activity, settings: Settings,
};

/** "Add product" opens the product form on the Products page. */
const pathFor = (id: AdminPageId) => (id === "add-product" ? "/products?new=1" : `/${adminSegment(id)}`);
const pageOf = (pathname: string): AdminPageId => (pathname === "/" ? "dashboard" : (pathname.split("/")[1] as AdminPageId));

/** Auth guard + the role-aware shell (topbar, grouped sidebar). Redirects to /login when there is no staff session. */
export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const session = useAdminStore((s) => s.session);
  const signOut = useAdminStore((s) => s.signOut);
  const [hydrated, setHydrated] = useState(() => useAdminStore.persist.hasHydrated());

  useEffect(() => useAdminStore.persist.onFinishHydration(() => setHydrated(true)), []);
  useEffect(() => {
    if (!hydrated) return;
    if (!session) router.replace("/login");
    else if (!canOpen(session.role, pageOf(pathname))) router.replace(pathFor(adminHomeFor(session.role)));
  }, [hydrated, session, pathname, router]);

  if (!hydrated || !session) return <div className="za" style={{ display: "grid", placeItems: "center", minHeight: "100dvh" }}><span className="za-subtle">Loading…</span></div>;

  const groups = adminNavGroupsFor(session.role);
  const initials = session.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

  return (
    <div className="za">
      <header className="za-topbar">
        <div className="za-brand">
          <Link className="za-logo" href="/" aria-label="AeroPartHub admin home"><img src="/assets/aeroparthub-logo.png" alt="AeroPartHub" /></Link>
          <div className="za-brand-caption"><strong>Store operations</strong>AeroPartHub · staff console</div>
        </div>
        <div style={{ flex: 1 }} />
        <div className="za-global-actions">
          <a className="za-store-header-link" href={STORE_URL} target="_blank" rel="noopener noreferrer">View store</a>
          <button className="za-store-header-link" onClick={() => { signOut(); router.replace("/login"); }}><LogOut size={15} /><span>Sign out</span></button>
        </div>
      </header>
      <div className="za-app-grid">
        <aside className="za-sidebar">
          <div className="za-workspace"><small>Workspace</small><strong><span className="za-avatar">Z</span>{session.role === "Owner/Admin" ? "Owner Console" : `${session.role.replace(" Manager", "")} Desk`}</strong></div>
          <nav aria-label={`${session.role} navigation`}>
            {groups.map((group) => (
              <div className="za-nav-group" key={group.name}>
                <div className="za-nav-label">{group.name}</div>
                {group.items.map((item) => {
                  const Icon = ICONS[item.icon] ?? Home;
                  const path = pathFor(item.id);
                  const base = path.split("?")[0];
                  const active = item.id === "add-product" ? false : pathname === base || (item.id !== "dashboard" && pathname.startsWith(`${base}/`));
                  return (
                    <Link key={item.id} href={path} className={`za-nav-link${active ? " active" : ""}`} aria-current={active ? "page" : undefined}>
                      <Icon size={16} /><span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
          <div className="za-sidebar-foot">
            <div className="za-profile-chip"><span className="za-avatar">{initials}</span><span><strong>{session.name}</strong><small>{session.role}</small></span></div>
          </div>
        </aside>
        <main className="za-main">
          <div className="za-content">
            {children}
            <footer className="za-footer"><span><ShieldCheck size={12} /> Staff only · demo data</span><span>AeroPartHub E-Commerce Platform</span></footer>
          </div>
        </main>
      </div>
    </div>
  );
}
