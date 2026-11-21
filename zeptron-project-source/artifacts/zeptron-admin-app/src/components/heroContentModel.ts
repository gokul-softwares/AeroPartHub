import { useEffect, useState } from "react";

export const heroSectionTemplates = ["classic", "framed", "wide", "showcase"] as const;
export type HeroSectionTemplate = typeof heroSectionTemplates[number];
export const heroCardTemplates = ["overlay", "split", "centered", "minimal"] as const;
export type HeroCardTemplate = typeof heroCardTemplates[number];
export type HeroContent = {
  eyebrow: string; headline: string; accent: string; description: string;
  cta: string; destination: string; image: string;
  cardTemplate: HeroCardTemplate;
};
export const defaultHero: HeroContent = {
  eyebrow: "Innovation takes flight", headline: "Explore. Discover.", accent: "Innovate.",
  description: "Premium drones, advanced components and power systems — all in one place.",
  cta: "Shop the collection", destination: "All products", image: "/images/zeptron-hero.jpg",
  cardTemplate: "overlay",
};
const publishedKey = "zeptron:hero:published";
const draftKey = "zeptron:hero:draft";
const eventName = "zeptron:hero:changed";
export function readHeroCards(draft = false): HeroContent[] {
  try {
    const stored = JSON.parse(localStorage.getItem(draft ? draftKey : publishedKey) || (draft ? localStorage.getItem(publishedKey) : null) || "null");
    // Accept the original single-card format so existing demo content is retained.
    const cards = Array.isArray(stored) ? stored : Array.isArray(stored?.cards) ? stored.cards : [stored];
    const valid = cards.filter((card: unknown) => card && typeof card === "object").map((card: Record<string, unknown>) => {
      const normalized = Object.fromEntries(Object.entries(defaultHero).map(([key, value]) =>
        [key, typeof card[key] === "string" ? card[key] : value])) as HeroContent;
      if (!heroCardTemplates.includes(normalized.cardTemplate)) normalized.cardTemplate = "overlay";
      return normalized;
    });
    return valid.length ? valid : [{ ...defaultHero }];
  } catch { return [{ ...defaultHero }]; }
}
export function readHero(draft = false): HeroContent { return readHeroCards(draft)[0]; }
export function readHeroSection(draft = false): HeroSectionTemplate {
  try {
    const stored = JSON.parse(localStorage.getItem(draft ? draftKey : publishedKey) || (draft ? localStorage.getItem(publishedKey) : null) || "null");
    return heroSectionTemplates.includes(stored?.sectionTemplate) ? stored.sectionTemplate : "classic";
  } catch { return "classic"; }
}
export function saveHero(content: HeroContent | HeroContent[], publish = false, sectionTemplate: HeroSectionTemplate = readHeroSection(true)) {
  // Browser-only demo persistence. Never stores credentials or calls a backend.
  const serialized = JSON.stringify({ cards: Array.isArray(content) ? content : [content], sectionTemplate });
  localStorage.setItem(draftKey, serialized);
  if (publish) {
    localStorage.setItem(publishedKey, serialized);
    window.dispatchEvent(new Event(eventName));
  }
}
export function usePublishedHero() {
  const [cards, setCards] = useState(() => readHeroCards());
  const [sectionTemplate, setSectionTemplate] = useState(() => readHeroSection());
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const refresh = () => { setCards(readHeroCards()); setSectionTemplate(readHeroSection()); setIndex(0); };
    window.addEventListener(eventName, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(eventName, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  useEffect(() => {
    if (paused || cards.length < 2) return;
    const timer = window.setInterval(() => setIndex(value => (value + 1) % cards.length), 5000);
    return () => window.clearInterval(timer);
  }, [paused, cards.length, index]);
  return {
    ...cards[index % cards.length], cards, index: index % cards.length,
    select: setIndex, paused, setPaused, sectionTemplate,
  };
}
