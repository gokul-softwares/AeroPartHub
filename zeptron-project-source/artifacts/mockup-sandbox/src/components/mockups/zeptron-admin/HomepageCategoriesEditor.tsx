import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, Image, Plus, Rocket, Save, Trash2 } from "lucide-react";
import DemoOtpModal from "../zeptron-hero-editor/DemoOtpModal";
import { categoryImageChoices, getHomeCategoryImage, readHomeCategoryDraft, saveHomeCategoryDraft, type HomeCategory } from "./homeCategoriesModel";
import "./homepage-categories-editor.css";

export default function HomepageCategoriesEditor({ names, imagePrefix = "/__mockup" }: { names: string[]; imagePrefix?: string }) {
  const stableNames = useMemo(() => names, [names.join("|")]);
  const assetPath = (path: string) => imagePrefix ? path.replace(/^\/__mockup(?=\/)/, imagePrefix) : path.replace(/^\/__mockup(?=\/)/, "");
  const [items, setItems] = useState(() => readHomeCategoryDraft(stableNames).map(item => ({ ...item, image: assetPath(item.image) })));
  const imageChoices = categoryImageChoices.map(choice => ({ ...choice, src: assetPath(choice.src) }));
  const [otp, setOtp] = useState(false);
  const [notice, setNotice] = useState("");
  const update = (id: string, patch: Partial<HomeCategory>) => setItems(current => current.map(item => item.id === id ? { ...item, ...patch } : item));
  const save = (apply: boolean) => {
    try { saveHomeCategoryDraft(items, apply); setNotice(apply ? "Homepage categories applied to this browser’s Shop demo." : "Draft saved. The Shop remains unchanged."); setOtp(false); }
    catch { setNotice("Could not save: browser storage is unavailable or full."); }
  };
  const move = (index: number, direction: number) => {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    setItems(current => { const next = [...current]; [next[index], next[target]] = [next[target], next[index]]; return next; });
  };
  const add = () => {
    const available = stableNames.find(name => !items.some(item => item.name === name));
    if (!available) { setNotice("Every available homepage category is already in the lineup."); return; }
    const name = available;
    setItems(current => [...current, { id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${Date.now()}`, name, label: name, image: assetPath(getHomeCategoryImage(name)), visible: true }]);
  };
  return <div className="hc-category-editor">
    <div className="hc-category-intro"><div><span className="hc-kicker">STOREFRONT CONTENT</span><h1>Homepage categories</h1><p>Curate the category tiles directly beneath the hero. Catalogue definitions and header navigation stay untouched.</p></div><span className="hc-local-tag"><span/> BROWSER-LOCAL DEMO</span></div>
    <div className="hc-category-note"><Image size={15}/><span><b>Homepage strip only</b> · Edit display labels, tile artwork, visibility and order. Storefront tile frames remain consistent across screen sizes.</span></div>
    <div className="hc-category-workspace">
      <section className="hc-category-list">
        <header><div><h2>Tile lineup <small>{items.filter(item => item.visible).length} visible</small></h2><p>Changes stay in draft until applied.</p></div><button className="hc-btn light" onClick={add} disabled={stableNames.every(name => items.some(item => item.name === name))}><Plus size={14}/> Add category</button></header>
        {items.map((item, index) => <article className={`hc-category-row${item.visible ? "" : " muted"}`} key={item.id}>
          <div className="hc-category-row-top"><span className="hc-category-order">{String(index + 1).padStart(2, "0")}</span><img src={item.image} alt=""/><label className="hc-category-label">Display label<input value={item.label} maxLength={24} onChange={event => update(item.id, { label: event.target.value })}/></label></div>
          <div className="hc-category-row-controls"><label>Category destination<select value={item.name} onChange={event => update(item.id, { name: event.target.value, label: event.target.value, image: assetPath(getHomeCategoryImage(event.target.value)) })}>{[...new Set([...stableNames, item.name])].map(name => <option key={name}>{name}</option>)}</select></label>
            <label>Tile image<select value={item.image} onChange={event => update(item.id, { image: event.target.value })}>{imageChoices.map(choice => <option key={choice.src} value={choice.src}>{choice.label}</option>)}</select></label>
          </div>
          <div className="hc-category-actions"><button className="hc-icon-action" disabled={index === 0} aria-label={`Move ${item.label} earlier`} onClick={() => move(index, -1)}><ArrowUp size={14}/></button><button className="hc-icon-action" disabled={index === items.length - 1} aria-label={`Move ${item.label} later`} onClick={() => move(index, 1)}><ArrowDown size={14}/></button>
            <button className="hc-icon-action" onClick={() => update(item.id, { visible: !item.visible })}>{item.visible ? <><EyeOff size={14}/> Hide</> : <><Eye size={14}/> Show</>}</button><button className="hc-icon-action danger" onClick={() => setItems(current => current.filter(entry => entry.id !== item.id))}><Trash2 size={14}/> Remove</button>
          </div>
        </article>)}
        {!items.length && <div className="hc-category-empty"><Image size={23}/><b>No homepage tiles yet</b><span>Add a category to build the strip under the hero.</span><button className="hc-btn primary" onClick={add}><Plus size={14}/> Add category</button></div>}
        <div className="hc-category-save"><div><Check size={14}/><span>Draft and applied storefront content are stored separately on this device.</span></div><button className="hc-btn light" onClick={() => save(false)}><Save size={14}/> Save draft</button><button className="hc-btn primary" onClick={() => setOtp(true)}><Rocket size={14}/> Apply to Shop demo</button></div>
      </section>
      <aside className="hc-category-preview">
        <div className="hc-preview-head"><div><span className="hc-kicker">RESPONSIVE PREVIEW</span><h2>Below the hero</h2></div><span><Eye size={13}/> Draft view</span></div>
        <div className="hc-category-device"><div className="hc-category-device-top"><b>ZEPTRON</b><span>Search products</span><i/></div><div className="hc-category-hero-skeleton"><b>Explore. Discover.</b><span>Innovation takes flight</span></div>
          <div className="hc-category-preview-label">SHOP BY CATEGORY</div>
          <div className="hc-category-preview-tiles">{items.filter(item => item.visible).map(item => <div className="hc-category-preview-tile" key={item.id}><span><img src={item.image} alt=""/></span><b>{item.label || item.name}</b></div>)}<div className="hc-category-preview-tile all"><span>→</span><b>View all</b></div></div>
        </div>
        <p>Desktop and mobile keep the storefront’s existing image-frame proportions and tile treatment.</p>
      </aside>
    </div>
    {notice && <div className="hc-category-toast"><Check size={14}/>{notice}<button onClick={() => setNotice("")}>Dismiss</button></div>}
    {otp && <DemoOtpModal title="Apply homepage categories?" onCancel={() => setOtp(false)} onConfirm={() => save(true)}/>}
  </div>;
}
