import { DEFAULT_HOMEPAGE_CATEGORY_NAMES } from "./customerCategoryNames";

export type HomeCategory = { id: string; name: string; label: string; image: string; visible: boolean };
const draftKey = "zeptron:home-categories:draft";
const appliedKey = "zeptron:home-categories:applied";
const changed = "zeptron:home-categories:changed";
export const categoryImageChoices = [
  { type: "motor", label: "Brushless motors", src: "/__mockup/images/zeptron-categories-motor.png" },
  { type: "drone", label: "Aircraft & propellers", src: "/__mockup/images/zeptron-categories-drone.png" },
  { type: "module", label: "Electronics & modules", src: "/__mockup/images/zeptron-categories-module.png" },
  { type: "battery", label: "Batteries & cells", src: "/__mockup/images/zeptron-categories-battery.png" },
  { type: "charger", label: "Chargers", src: "/__mockup/images/zeptron-categories-charger.png" },
  { type: "toy", label: "Controls & accessories", src: "/__mockup/images/zeptron-categories-toy.png" },
];
export function getHomeCategoryImage(name: string) {
  const text = name.toLowerCase();
  const type = /motor/.test(text) ? "motor"
    : /propeller|drone|airframe|camera/.test(text) ? "drone"
      : /batter|cell/.test(text) ? "battery"
        : /charger/.test(text) ? "charger"
          : /remote|case|accessor|toy/.test(text) ? "toy" : "module";
  return categoryImageChoices.find(choice => choice.type === type)?.src ?? categoryImageChoices[2].src;
}
export function normalizeHomeCategories(_names: string[], stored?: unknown): HomeCategory[] {
  if (Array.isArray(stored)) {
    return stored.flatMap((value): HomeCategory[] => {
      if (!value || typeof value !== "object") return [];
      const item = value as Partial<HomeCategory>;
      if (typeof item.name !== "string" || !item.name) return [];
      return [{
        id: typeof item.id === "string" && item.id ? item.id : item.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
        name: item.name,
        label: typeof item.label === "string" ? item.label : item.name,
        image: typeof item.image === "string" && item.image ? item.image : getHomeCategoryImage(item.name),
        visible: typeof item.visible === "boolean" ? item.visible : true,
      }];
    });
  }
  return DEFAULT_HOMEPAGE_CATEGORY_NAMES.map(name => ({
    id: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    label: name,
    image: getHomeCategoryImage(name),
    visible: true,
  }));
}
function read(key: string, names: string[], fallback?: string) {
  try {
    const current = localStorage.getItem(key);
    const source = current !== null ? current : fallback ? localStorage.getItem(fallback) : null;
    return normalizeHomeCategories(names, source === null ? null : JSON.parse(source));
  } catch { return normalizeHomeCategories(names); }
}
export const readHomeCategoryDraft = (names: string[]) => read(draftKey, names, appliedKey);
export const readAppliedHomeCategories = (names: string[]) => read(appliedKey, names);
export function saveHomeCategoryDraft(categories: HomeCategory[], apply = false) {
  const value = JSON.stringify(categories);
  localStorage.setItem(draftKey, value);
  if (apply) { localStorage.setItem(appliedKey, value); window.dispatchEvent(new Event(changed)); }
}
export function subscribeHomeCategories(listener: () => void) {
  window.addEventListener(changed, listener); window.addEventListener("storage", listener);
  return () => { window.removeEventListener(changed, listener); window.removeEventListener("storage", listener); };
}
