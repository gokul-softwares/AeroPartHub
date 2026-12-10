"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Check } from "lucide-react";
import { useHero, useHomeCategories, useSaveHero, useSaveHomeCategories } from "@zeptron/data";
import type { HeroContent, HomeCategory } from "@zeptron/types";
import { useToast } from "@/lib/useToast";
import { Heading, LoadingBlock, PageButton } from "@/components/ui";

const HERO_IMAGES = ["zeptron-hero.jpg"];
const DESTINATIONS = ["All products", "Deals", "Drones", "Batteries", "Motors", "Chargers"];

export function HeroContentPage() {
  const { data: config, isLoading } = useHero();
  const save = useSaveHero();
  const { toast, show } = useToast();
  const [card, setCard] = useState<HeroContent | null>(null);
  useEffect(() => { if (config && !card) setCard(config.cards[0]); }, [config, card]);
  if (isLoading || !config || !card) return <LoadingBlock />;
  const set = (key: keyof HeroContent) => (e: { target: { value: string } }) => setCard({ ...card, [key]: e.target.value });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!card.headline.trim() || !card.cta.trim()) return show("The hero needs a headline and a button label.");
    save.mutate({ ...config, cards: [card, ...config.cards.slice(1)] }, { onSuccess: () => show("Hero content published to the storefront.") });
  };
  return (
    <>
      <Heading title="Hero content" subtitle="The campaign banner at the top of the storefront home page." />
      <div className="za-report-grid">
        <section className="za-card"><form className="za-card-body za-form-grid" onSubmit={submit}>
          <div className="za-field full"><label>Eyebrow</label><input value={card.eyebrow} onChange={set("eyebrow")} /></div>
          <div className="za-field"><label>Headline</label><input value={card.headline} onChange={set("headline")} /></div>
          <div className="za-field"><label>Accent line</label><input value={card.accent} onChange={set("accent")} /></div>
          <div className="za-field full"><label>Description</label><textarea value={card.description} onChange={set("description")} /></div>
          <div className="za-field"><label>Button label</label><input value={card.cta} onChange={set("cta")} /></div>
          <div className="za-field"><label>Button destination</label><select value={card.destination} onChange={set("destination")}>{DESTINATIONS.map((d) => <option key={d}>{d}</option>)}</select></div>
          <div className="za-field"><label>Image</label><select value={card.image} onChange={set("image")}>{HERO_IMAGES.map((i) => <option key={i}>{i}</option>)}</select></div>
          <div className="za-field"><label>Card layout</label><select value={card.cardTemplate} onChange={set("cardTemplate")}><option value="overlay">Overlay</option><option value="split">Split</option><option value="centered">Centered</option><option value="minimal">Minimal</option></select></div>
          <div className="za-field full"><PageButton primary>Publish hero <Check size={13} /></PageButton></div>
        </form></section>
        <section className="za-card"><div className="za-card-head"><h2>Preview</h2></div><div className="za-card-body">
          <div style={{ position: "relative", borderRadius: 14, overflow: "hidden", minHeight: 220, background: "#0b1f5c", color: "#fff", padding: 22 }}>
            <img src={`/images/${card.image}`} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "82% center", opacity: 0.75 }} />
            <div style={{ position: "relative" }}>
              <small style={{ letterSpacing: "0.14em", textTransform: "uppercase", color: "#cdd9f6" }}>{card.eyebrow}</small>
              <h3 style={{ fontSize: 30, lineHeight: 1, margin: "8px 0", fontWeight: 700 }}>{card.headline}<br /><span style={{ color: "#ff8a4c" }}>{card.accent}</span></h3>
              <p style={{ maxWidth: 300, color: "#dfe4f0", fontSize: 12 }}>{card.description}</p>
              <span className="za-btn za-btn-primary" style={{ marginTop: 10 }}>{card.cta}</span>
            </div>
          </div>
        </div></section>
      </div>
      {toast}
    </>
  );
}

export function HomepageCategoriesPage() {
  const { data: stored, isLoading } = useHomeCategories();
  const save = useSaveHomeCategories();
  const { toast, show } = useToast();
  const [list, setList] = useState<HomeCategory[] | null>(null);
  useEffect(() => { if (stored && !list) setList(stored); }, [stored, list]);
  if (isLoading || !list) return <LoadingBlock />;
  const patch = (index: number, change: Partial<HomeCategory>) => setList(list.map((c, i) => (i === index ? { ...c, ...change } : c)));
  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[index], next[target]] = [next[target], next[index]];
    setList(next);
  };
  return (
    <>
      <Heading title="Homepage categories" subtitle="Choose which categories appear as tiles on the storefront home page, and their order." actions={<PageButton primary onClick={() => save.mutate(list, { onSuccess: () => show("Homepage categories applied.") })}>Apply to storefront <Check size={13} /></PageButton>} />
      <section className="za-card"><div className="za-table-wrap"><table>
        <thead><tr><th>Show</th><th>Image</th><th>Display label</th><th>Order</th></tr></thead>
        <tbody>{list.map((c, i) => (
          <tr key={c.id}>
            <td><input type="checkbox" checked={c.visible} onChange={(e) => patch(i, { visible: e.target.checked })} aria-label={`Show ${c.name}`} /></td>
            <td><img src={`/images/${c.image}`} alt="" style={{ width: 44, height: 36, objectFit: "contain" }} /></td>
            <td><input style={{ width: "100%", minHeight: 34, border: "1px solid #dde0e8", borderRadius: 7, padding: "0 9px" }} value={c.label} onChange={(e) => patch(i, { label: e.target.value })} /><small className="za-cell-sub">{c.name}</small></td>
            <td><div className="za-inline-actions"><button className="za-mini-button" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><ArrowUp size={12} /></button><button className="za-mini-button" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><ArrowDown size={12} /></button></div></td>
          </tr>
        ))}</tbody>
      </table></div></section>
      {toast}
    </>
  );
}
