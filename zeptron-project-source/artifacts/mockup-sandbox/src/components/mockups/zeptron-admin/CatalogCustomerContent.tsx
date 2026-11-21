import { useState } from "react";
import { Check, Shield, Truck } from "lucide-react";
import {
  contentLines, customerDefaults, customerProductFields, productGallery,
} from "./customerProductContent";
import type { CustomerContentValues, CustomerProduct } from "./customerProductContent";

export function ProductCustomerEditor({ values, disabled, onChange }: {
  values: CustomerContentValues; disabled: boolean; onChange: (values: CustomerContentValues) => void;
}) {
  return <section className="za-card" style={{ marginTop: 13 }}>
    <div className="za-card-head"><div><h2>Customer-facing product information</h2><small>Saved with this product and shown in the catalogue detail view</small></div></div>
    <div className="za-card-body za-form">
      {customerProductFields.map(field => <label className="za-field" key={field.key}>
        {field.label}<small>{field.hint}</small>
        <textarea disabled={disabled} value={values[field.key]} onChange={event => onChange({ ...values, [field.key]: event.target.value })}/>
      </label>)}
    </div>
  </section>;
}

export function CatalogProductOverview({ item, description, specifications }: {
  item: CustomerProduct; description: string; specifications: { label: string; value: string }[];
}) {
  const gallery = productGallery(item);
  const [activeImage, setActiveImage] = useState(0);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const image = gallery.images[activeImage] || gallery.images[0];
  const stock = Math.max(0, Number(item.onHand || 0) - Number(item.reserved || 0));
  const features = contentLines(item.features);
  const applications = contentLines(item.applications || item.useCase);
  const fallbackApplications = item.category === "Drones" ? ["FPV flight and freestyle builds", "Practice and field sessions", "Custom aircraft projects"] :
    item.category === "Batteries" ? ["Compatible RC and drone builds", "Bench testing and field use", "Replacement or spare power"] :
      ["Workshop builds and upgrades", "Compatible hobby electronics", "Replacement and maintenance"];
  return <>
    <section className="za-card za-customer-overview">
      <div className="za-card-head"><div><h2>Product images & overview</h2><small>Customer-facing product content</small></div><span className="za-pill violet">Storefront information</span></div>
      <div className="za-card-body za-customer-overview-grid">
        <div className="za-customer-gallery">
          <div className="za-customer-image-frame">
            {failedImages.includes(image) ? <span role="status">Image could not be loaded. Update this product’s image URL.</span> :
              <img src={image} alt={`${item.name} — product image ${activeImage + 1}`} onError={() => setFailedImages(previous => [...previous, image])}/>}
          </div>
          <div className="za-customer-thumbnails" aria-label="Product images">
            {gallery.images.map((src, index) => <button type="button" aria-label={`Show product image ${index + 1}`} aria-pressed={activeImage === index} key={`${src}-${index}`} onClick={() => setActiveImage(index)}>
              <img src={src} alt="" loading="lazy"/>
            </button>)}
          </div>
          <small className="za-subtle">{gallery.sample ? "Prototype category imagery. Add product image URLs in Edit product to replace these samples." : `${gallery.images.length} saved product image${gallery.images.length === 1 ? "" : "s"} · first image is the storefront hero`}</small>
        </div>
        <div className="za-customer-overview-copy">
          <div className="za-catalog-product-tags">
            <span>{item.preOrder ? "Pre-order" : stock === 0 ? "Out of stock" : stock <= Number(item.threshold || 0) ? "Low stock" : "In stock"}</span>
            {!!item.bestSeller && <span>Best Seller</span>}
            {!!item.expectedAvailability && <span>Expected: {String(item.expectedAvailability)}</span>}
          </div>
          <h3>Product description</h3><p>{description}</p>
          <h3>Key features</h3>
          <ul className="za-customer-feature-list">{(features.length ? features : specifications.slice(0, 4).map(spec => `${spec.label}: ${spec.value}`)).map((feature, index) =>
            <li key={index}><Check size={13}/><span>{feature}</span></li>)}</ul>
          {!features.length && !specifications.length && <p className="za-subtle">No product features configured.</p>}
          <h3>Product applications</h3><ul>{(applications.length ? applications : fallbackApplications).map(application => <li key={application}>{application}</li>)}</ul>
          <div className="za-customer-meta">
            <span>Brand <b>{String(item.brand || "Not configured")}</b></span>
            <span>Model / MPN <b>{String(item.model || "Not configured")}</b></span>
            <span>Subcategory <b>{String(item.sub || "Not configured")}</b></span>
          </div>
        </div>
      </div>
    </section>
    <section className="za-card">
      <div className="za-card-head"><h2>What’s included & compatibility</h2></div>
      <div className="za-card-body za-customer-policy-grid">
        <article><h3>What’s included</h3><p>{String(item.packageContents || customerDefaults.packageContents)}</p></article>
        <article><h3>Compatibility & before your first build</h3><p>{String(item.compatibility || customerDefaults.compatibility)}</p></article>
      </div>
    </section>
  </>;
}

export function CatalogCustomerPolicies({ item, products, onRelated }: {
  item: CustomerProduct; products: CustomerProduct[]; onRelated: (product: CustomerProduct) => void;
}) {
  const drone = String(item.category).toLowerCase() === "drones";
  const configuredRelated = String(item.related || "").split(", ").filter(Boolean);
  const related = products.filter(product => product.id !== item.id && (configuredRelated.length ?
    configuredRelated.includes(String(product.id)) : product.category === item.category)).slice(0, 4);
  return <>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Compliance, safety & documentation</h2><small>Customer guidance, not a certification or regulatory approval</small></div><Shield size={17}/></div>
      <div className="za-card-body za-customer-policy-grid">
        <article><h3>{drone ? "DGCA & operating guidance" : "Compliance information"}</h3>
          <p>{String(item.compliance || item.dgcaNote || (drone ? "Check current DGCA guidance, airspace restrictions and local permissions before flying." : "Check applicable product requirements and manufacturer documentation before installation or use."))}</p>
          {!!item.compliance && !!item.dgcaNote && <p>{String(item.dgcaNote)}</p>}
          <h3>Safety & care</h3><p>{String(item.safety || (item.category === "Batteries" ? "Follow the battery manufacturer’s charging, handling and storage instructions. Use compatible charging equipment." : "Follow manufacturer instructions and verify component compatibility before assembly or use."))}</p>
        </article>
        <article><h3>Product documentation</h3><dl className="za-customer-document-list">
          <div><dt>Certifications / references</dt><dd>{String(item.certifications || "Not supplied — no certification claim is displayed")}</dd></div>
          <div><dt>Manufacturer</dt><dd>{String(item.manufacturer || "Not configured")}</dd></div>
          <div><dt>Country of origin</dt><dd>{String(item.countryOfOrigin || "Not configured")}</dd></div>
        </dl></article>
      </div>
    </section>
    <section className="za-card">
      <div className="za-card-head"><div><h2>Delivery, warranty & replacement support</h2><small>Customer-facing service information</small></div><Truck size={17}/></div>
      <div className="za-card-body za-customer-policy-grid three">
        <article><h3>Delivery</h3><p>{String(item.shipping || customerDefaults.shipping)}</p></article>
        <article><h3>Warranty & care</h3><p>{String(item.warranty || customerDefaults.warranty)}</p></article>
        <article><h3>Replacement support</h3><p>{String(item.replacement || customerDefaults.replacement)}</p></article>
      </div>
    </section>
    <div className="za-catalog-product-detail-grid">
      <section className="za-card"><div className="za-card-head"><h2>Reviews & ratings</h2></div><div className="za-card-body">
        {Number(item.reviews) > 0 ? <p><b>{String(item.rating || "—")} / 5</b> · {String(item.reviews)} published customer reviews</p> :
          <p className="za-subtle">No published review summary is available in this catalogue record.</p>}
        <small className="za-subtle">Customer feedback is read-only in this product view.</small>
      </div></section>
      <section className="za-card"><div className="za-card-head"><h2>Bulk pricing & merchandising</h2></div><div className="za-card-body">
        <p>{String(item.bulkTiers || "No quantity-based discounts configured.")}</p>
        <p>Best Seller badge: {item.bestSeller ? "Shown" : "Not shown"} · Pre-order: {item.preOrder ? "Available" : "Not enabled"}</p>
      </div></section>
    </div>
    <section className="za-card"><div className="za-card-head"><div><h2>You may also like</h2><small>{configuredRelated.length ? "Configured related products" : "Category suggestions in this prototype"}</small></div></div>
      <div className="za-card-body za-customer-related">{related.length ? related.map(product =>
        <button className="za-btn" key={String(product.id)} onClick={() => onRelated(product)}>{String(product.name)}</button>) : <p className="za-subtle">No related products configured.</p>}</div>
    </section>
  </>;
}
