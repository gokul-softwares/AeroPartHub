import { useRef, useState } from "react";
import {
  ArrowRight, Bell, Check, ChevronDown, CircleHelp,
  Eye, Image, LayoutDashboard, LockKeyhole, Menu, Monitor, MoreHorizontal,
  Package, Rocket, Save, Search, Settings, Smartphone, Sparkles, Store,
  UserRound,
} from "lucide-react";
import "./hero-content-editor.css";
import "./hero-edit-mode.css";
import { defaultHero, readHeroCards, readHeroSection, saveHero, type HeroCardTemplate, type HeroContent, type HeroSectionTemplate } from "../../../../../zeptron-admin-app/src/components/heroContentModel";
import HeroComposition from "./HeroComposition";
import DemoOtpModal from "./DemoOtpModal";
import HeroImageCropModal from "./HeroImageCropModal";

type Role = "Owner/Admin" | "Inventory Manager" | "Order Manager";

const imageOptions = [
  { label: "Mountain flight", src: "/__mockup/images/zeptron-hero.jpg" },
  { label: "FPV drone", src: "/__mockup/images/zeptron-drone-racing.webp" },
  { label: "Mini camera drone", src: "/__mockup/images/zeptron-mini-camera-drone.webp" },
];
const cardChoices: { id: HeroCardTemplate; title: string; description: string }[] = [
  { id: "overlay", title: "Overlay", description: "Copy over artwork" },
  { id: "split", title: "Split", description: "Text and image planes" },
  { id: "centered", title: "Centered", description: "Campaign statement" },
  { id: "minimal", title: "Minimal", description: "Quiet typographic lead" },
];

export default function HeroContentEditor({ embedded = false, accessRole, imagePrefix = "/__mockup" }: { embedded?: boolean; accessRole?: string; imagePrefix?: string } = {}) {
  const [cards, setCards] = useState(() => readHeroCards(true));
  const [sectionTemplate] = useState<HeroSectionTemplate>(() => readHeroSection(true));
  const [selected, setSelected] = useState(0);
  const [isEditing, setIsEditing] = useState(false);
  const [role, setRole] = useState<Role>("Owner/Admin");
  const current = cards[selected];
  const { eyebrow, headline, accent: headlineAccent, description, cta, destination, image: imageSrc } = current;
  const update = (key: keyof HeroContent, value: string) => {
    setCards(items => items.map((card, index) => index === selected ? { ...card, [key]: value } : card));
    setSaved(false); setPublished(false);
  };
  const chooseCardTemplate = (value: HeroCardTemplate) => {
    setCards(items => items.map((card, index) => index === selected ? { ...card, cardTemplate: value } : card));
    setSaved(false); setPublished(false);
  };
  const setEyebrow = (value: string) => update("eyebrow", value);
  const setHeadline = (value: string) => update("headline", value);
  const setHeadlineAccent = (value: string) => update("accent", value);
  const setDescription = (value: string) => update("description", value);
  const setCta = (value: string) => update("cta", value);
  const setDestination = (value: string) => update("destination", value);
  const setImageSrc = (value: string) => update("image", value);
  const addCard = () => {
    setCards(items => [...items, { ...defaultHero, headline: `Campaign ${items.length + 1}` }]);
    setSelected(cards.length); setSaved(false); setPublished(false);
  };
  const removeCard = () => {
    if (cards.length === 1) return;
    setCards(items => items.filter((_, index) => index !== selected));
    setSelected(Math.max(0, selected - 1)); setSaved(false); setPublished(false);
  };
  const moveCard = (direction: number) => {
    const target = selected + direction;
    if (target < 0 || target >= cards.length) return;
    setCards(items => { const next = [...items]; [next[selected], next[target]] = [next[target], next[selected]]; return next; });
    setSelected(target); setSaved(false); setPublished(false);
  };
  const artwork = (src: string) => src.startsWith("data:") ? src : `${imagePrefix}${src.replace(/^\/__mockup/, "")}`;
  const commit = (publish: boolean) => {
    try {
      saveHero(cards, publish, sectionTemplate);
      setSaved(true); setPublished(publish);
      setIsEditing(false);
      notify(publish ? "Hero applied to the Shop demo in this browser." : "Draft saved in this browser. Shop is unchanged.");
    } catch { notify("Could not save: browser storage is unavailable or full."); }
  };
  const [saved, setSaved] = useState(false);
  const [published, setPublished] = useState(false);
  const [toast, setToast] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [confirmApply, setConfirmApply] = useState(false);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const activeRole = accessRole ?? role;
  const permitted = activeRole === "Owner/Admin" || activeRole === "Inventory Manager";
  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  };

  const preview = (compact = false) => (
    <div className={`hc-preview ${compact ? "hc-preview-mobile" : "hc-preview-desktop"}`}>
      <div className="hc-store-nav">
        <div className="hc-store-brand"><span className="hc-mark">Z</span><b>ZEPTRON</b></div>
        {!compact && <div className="hc-store-search"><Search size={12} /> Search drones, batteries, motors...</div>}
        <div className="hc-store-actions"><span>Account</span><span>Wishlist</span><span>Cart</span></div>
      </div>
      <div className="hc-store-categories">
        {compact ? "☰  All Categories     Drones     Components" : "All Categories      Drones      Components      Power Systems      Accessories      Deals      Business"}
      </div>
      <div className="hc-hero-stage">
        <HeroComposition content={current} sectionTemplate={sectionTemplate} compact={compact} imageUrl={artwork(imageSrc)}
          cta={<button className="hc-template-cta">{cta}<ArrowRight size={compact ? 10 : 13} /></button>} />
        {cards.length > 1 && <div className="hc-dots">{cards.map((card, index) => <button key={index} aria-label={`Preview card ${index + 1}: ${card.headline}`} aria-pressed={selected === index} onClick={() => setSelected(index)} style={{ width: 9, height: 9, minHeight: 0, padding: 0, border: 0, borderRadius: "50%", background: selected === index ? "#ad8bff" : "#ffffff66" }} />)}</div>}
      </div>
      {compact && <div className="hc-mobile-below"><span /><span /><span /><span /></div>}
    </div>
  );

  return (
    <div className={`hc-app ${embedded ? "hc-embedded" : ""}`}>
      <header className="hc-topbar">
        <button className="hc-menu" aria-label="Open navigation" onClick={() => setMobileMenu(!mobileMenu)}><Menu size={18} /></button>
        <div className="hc-brand"><span className="hc-brand-mark">Z</span><span><b>ZEPTRON</b><small>Admin console</small></span></div>
        <div className="hc-global-search"><Search size={14} /><span>Search anything...</span><kbd>⌘ K</kbd></div>
        <div className="hc-top-right"><button aria-label="Help"><CircleHelp size={17} /></button><button aria-label="Notifications"><Bell size={17} /><i /></button><div className="hc-user"><span>AR</span><b>Ananya Rao</b><ChevronDown size={13} /></div></div>
      </header>
      <div className={`hc-workspace ${mobileMenu ? "menu-open" : ""}`}>
        <aside className="hc-sidebar">
          <div className="hc-side-label">WORKSPACE</div>
          <button className="hc-nav"><LayoutDashboard size={15} /> Overview</button>
          <button className="hc-nav"><Package size={15} /> Catalogue</button>
          <button className="hc-nav"><Store size={15} /> Orders</button>
          <div className="hc-side-label">STOREFRONT</div>
          {permitted && <button className="hc-nav active"><Sparkles size={15} /> Hero content <span className="hc-live-dot" /></button>}
          <button className="hc-nav"><Settings size={15} /> Store settings</button>
          <div className="hc-access-card"><LockKeyhole size={15} /><div><b>Restricted access</b><small>Admins & Inventory Managers</small></div></div>
          <div className="hc-side-bottom"><span>ZR</span><div><b>Zeptron Retail</b><small>Storefront workspace</small></div><MoreHorizontal size={16} /></div>
        </aside>
        <main className="hc-main">
          {permitted ? (
            <>
              <div className="hc-breadcrumb"><span>Storefront</span><ArrowRight size={11} /><b>Hero content</b></div>
              <div className="hc-page-heading">
                <div><div className="hc-kicker">STOREFRONT CONTENT</div><h1>Homepage hero</h1><p>Shape the first impression across desktop and mobile storefronts.</p></div>
                <div className="hc-heading-actions"><span className={`hc-status ${published ? "published" : ""}`}><i />{published ? "Live on storefront" : "Published version active"}</span><button className="hc-preview-button" onClick={() => notify("Storefront preview is showing your latest edits.")}><Eye size={14} /> Preview store</button></div>
              </div>
              <div className="hc-save-strip">
                <div><span className="hc-save-icon"><Check size={15} /></span><span><b>{saved ? "Changes saved just now" : "Draft editor"}</b><small>Browser-local demo only · not shared with other visitors</small></span></div>
                <div>{isEditing ? <><button className="hc-btn light" onClick={() => { setCards(readHeroCards(true)); setSelected(0); setIsEditing(false); setSaved(false); setPublished(false); }}>Cancel</button><button className="hc-btn light" onClick={() => commit(false)}><Save size={14} /> Save draft</button><button className="hc-btn primary" onClick={() => setConfirmApply(true)}><Rocket size={14} /> Apply to Shop demo</button></> : <button className="hc-btn primary" onClick={() => setIsEditing(true)}>Edit hero content</button>}</div>
              </div>
              <section className="hc-card hc-campaign-cards" aria-label="Hero cards">
                <div className="hc-campaign-heading"><div><h2>Hero cards · {cards.length}</h2><p>{isEditing ? "Edit the selected card, then save it as a draft or apply it to the Shop." : "Choose a card to preview it. Select Edit hero content to make changes."}</p></div><button className="hc-btn primary" disabled={!isEditing} onClick={addCard}>+ Add card</button></div>
                <div className="hc-campaign-list">{cards.map((card, index) => <button key={index} className={`hc-campaign-item${selected === index ? " selected" : ""}`} onClick={() => setSelected(index)} aria-pressed={selected === index}><img src={artwork(card.image)} alt="" /><span><b>Card {index + 1}</b><small>{card.headline || "Untitled campaign"}</small></span></button>)}</div>
                <div className="hc-campaign-actions"><span>Card {selected + 1} of {cards.length}</span><button className="hc-btn light" disabled={!isEditing || selected === 0} onClick={() => moveCard(-1)}>Move earlier</button><button className="hc-btn light" disabled={!isEditing || selected === cards.length - 1} onClick={() => moveCard(1)}>Move later</button><button className="hc-btn light" disabled={!isEditing || cards.length === 1} onClick={removeCard}>Remove card</button></div>
              </section>
              <div className="hc-editor-grid">
                <section className="hc-card hc-form-card">
                  <div className="hc-card-heading"><div><span className="hc-step">01</span><div><h2>Hero content</h2><p>{isEditing ? "Edit the message customers see first." : "Read-only preview. Choose Edit hero content to make changes."}</p></div></div><span className={`hc-edit-state${isEditing ? " editing" : ""}`}>{isEditing ? "Editing" : "View only"}</span></div>
                  <div className="hc-form">
                    <div className="hc-card-template-block"><div className="hc-template-subheading"><b>Card layout</b><small>Only this campaign card</small></div><div className="hc-template-grid card-templates">{cardChoices.map(choice => <button type="button" key={choice.id} disabled={!isEditing} className={`hc-template-choice${current.cardTemplate === choice.id ? " selected" : ""}`} aria-pressed={current.cardTemplate === choice.id} onClick={() => chooseCardTemplate(choice.id)}>
                      <span className={`hc-template-thumb hc-thumb-card ${choice.id}`} aria-hidden="true"><i style={{ backgroundImage: `linear-gradient(90deg,#130923dd,#37205750),url("${artwork(imageOptions[0].src)}")` }} /><b /><em /></span><span className="hc-template-label"><b>{choice.title}</b><small>{choice.description}</small></span>{current.cardTemplate === choice.id && <Check className="hc-template-check" size={14} />}
                    </button>)}</div></div>
                    <label>Eyebrow <span>Optional</span><input disabled={!isEditing} value={eyebrow} onChange={event => { setEyebrow(event.target.value); setSaved(false); }} /></label>
                    <label>Headline — first line<input disabled={!isEditing} value={headline} maxLength={40} onChange={event => { setHeadline(event.target.value); setSaved(false); }} /><small>{headline.length}/40 characters</small></label>
                    <label>Headline — accent line<input disabled={!isEditing} value={headlineAccent} maxLength={28} onChange={event => { setHeadlineAccent(event.target.value); setSaved(false); }} /><small>Shown in the signature lavender accent.</small></label>
                    <label>Supporting description<textarea disabled={!isEditing} rows={3} value={description} maxLength={120} onChange={event => { setDescription(event.target.value); setSaved(false); }} /><small>{description.length}/120 characters</small></label>
                    <div className="hc-form-pair"><label>Button label<input disabled={!isEditing} value={cta} maxLength={24} onChange={event => { setCta(event.target.value); setSaved(false); }} /></label><label>Button destination<select disabled={!isEditing} value={destination} onChange={event => { setDestination(event.target.value); setSaved(false); }}><option>All products</option><option>Deals</option><option>Drones</option><option>Accessories</option></select></label></div>
                  </div>
                </section>
                <section className="hc-card hc-art-card">
                  <div className="hc-card-heading"><div><span className="hc-step">02</span><div><h2>Hero image</h2><p>Choose the campaign artwork.</p></div></div><button aria-label="Image options"><MoreHorizontal size={18} /></button></div>
                  <div className="hc-image-picker">
                    <div className="hc-image-thumb"><img src={artwork(imageSrc)} alt="Selected hero image preview" /><span><Check size={11} /> Desktop & mobile</span></div>
                    <div className="hc-image-actions"><select disabled={!isEditing} value={imageSrc.startsWith("data:") ? "uploaded" : imageSrc} onChange={event => { if (event.target.value === "uploaded") return; setImageSrc(event.target.value); setSaved(false); }} aria-label="Choose hero artwork">{imageOptions.map(option => <option key={option.src} value={option.src.replace("/__mockup", "")}>{option.label}</option>)}{imageSrc.startsWith("data:") && <option value="uploaded">Uploaded image</option>}</select><input ref={fileInput} className="hc-upload-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={event => { const file = event.target.files?.[0]; if(file) setCropFile(file); event.currentTarget.value = ""; }}/><button className="hc-btn light" disabled={!isEditing} onClick={() => fileInput.current?.click()}><Image size={13}/> Upload image</button></div>
                    <div className="hc-image-hint"><Image size={13} /><span><b>Required crop:</b> 1920 × 640 px · JPG, PNG or WebP · source up to 5 MB</span><button onClick={() => notify("Choose an image, then drag and zoom within the required 3:1 banner crop.")}>Guidelines</button></div>
                  </div>
                  <div className="hc-card-foot"><span>Mobile uses a centre-cropped version of this image.</span><button disabled={!isEditing} onClick={() => { setImageSrc("/images/zeptron-hero.jpg"); setSaved(false); }}>Reset image</button></div>
                </section>
              </div>
              <section className="hc-previews">
                <div className="hc-preview-heading"><div><span className="hc-step">03</span><div><h2>Live preview</h2><p>Edits update instantly. Check both storefront sizes before publishing.</p></div></div><div className="hc-preview-labels"><span className="selected"><Monitor size={13} /> Web</span><span><Smartphone size={13} /> Mobile</span></div></div>
                <div className="hc-preview-grid">
                  <div className="hc-device-panel"><div className="hc-device-heading"><span><Monitor size={13} /> Desktop storefront</span><span>1440 px</span></div>{preview(false)}</div>
                  <div className="hc-device-panel mobile-device-panel"><div className="hc-device-heading"><span><Smartphone size={13} /> Mobile storefront</span><span>390 px</span></div>{preview(true)}</div>
                </div>
              </section>
              <div className="hc-bottom-note"><LockKeyhole size={14} /><span>Drafts do not change the Shop. Apply updates the demo only in this browser; no backend or database is used.</span></div>
            </>
          ) : (
            <div className="hc-denied"><span><LockKeyhole size={23} /></span><h1>Hero content is restricted</h1><p>This storefront section is available to Admin and Inventory Manager roles only.</p><button className="hc-btn light" onClick={() => setRole("Inventory Manager")}>Switch to Inventory Manager preview</button></div>
          )}
        </main>
      </div>
      <div className="hc-role-demo"><span>Role preview</span><select value={role} onChange={event => setRole(event.target.value as Role)} aria-label="Preview access by role"><option>Owner/Admin</option><option>Inventory Manager</option><option>Order Manager</option></select><ChevronDown size={12} /></div>
      {toast && <div className="hc-toast"><Check size={15} />{toast}</div>}
      {confirmApply && <DemoOtpModal title="Apply hero changes?" onCancel={() => setConfirmApply(false)} onConfirm={() => { setConfirmApply(false); commit(true); }}/>}
      {cropFile && <HeroImageCropModal file={cropFile} onCancel={() => setCropFile(null)} onApply={data => { setImageSrc(data); setSaved(false); setPublished(false); setCropFile(null); notify("Cropped image is ready in this browser draft."); }} onError={notify}/>}
    </div>
  );
}
