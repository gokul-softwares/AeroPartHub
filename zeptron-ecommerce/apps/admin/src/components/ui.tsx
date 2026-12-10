import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { statusKind } from "@zeptron/utils";

/** Coloured status pill (delivered, in stock, failed…). Colour is derived from the text like the design. */
export function Status({ children }: { children: string }) {
  return (
    <span className={`za-pill za-pill-${statusKind(children)}`}>
      <span aria-hidden="true">●</span>
      {children}
    </span>
  );
}

export function Heading({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="za-page-heading">
      <div>
        <div className="za-breadcrumb"><span>AeroPartHub</span><ChevronRight size={12} /><span>{title}</span></div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="za-heading-actions">{actions}</div>}
    </div>
  );
}

type PageButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  soft?: boolean;
  danger?: boolean;
  icon?: ReactNode;
};

/** With an onClick it is a plain button; without one it submits its parent form (as in the design). */
export function PageButton({ children, onClick, primary = false, soft = false, danger = false, icon }: PageButtonProps) {
  return (
    <button
      type={onClick ? "button" : "submit"}
      className={`za-btn${primary ? " za-btn-primary" : ""}${soft ? " za-btn-soft" : ""}${danger ? " za-btn-danger" : ""}`}
      onClick={onClick}
    >
      {icon}
      {children}
    </button>
  );
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="za-empty" role="status" aria-live="polite">
      <strong>{label}</strong>
    </div>
  );
}

/* ───────────── Admin-only helpers ───────────── */

import type { Product } from "@zeptron/types";
import { productPhotoFile } from "@zeptron/utils";

export function ProductThumb({ product }: { product: Product }) {
  return (
    <div className="za-product-visual">
      <img className="za-store-product-photo" src={`/images/${productPhotoFile(product)}`} alt={product.name} loading="lazy" />
    </div>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="za-modal-backdrop" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}>
      <section className="za-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="za-modal-head">
          <div><div className="za-eyebrow">AeroPartHub workspace</div><h2 id="modal-title">{title}</h2></div>
          <button className="za-icon-button" onClick={onClose} aria-label="Close dialog">✕</button>
        </div>
        {children}
      </section>
    </div>
  );
}
