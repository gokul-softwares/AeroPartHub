export type CustomerProduct = Record<string, string | number | boolean>;
export const customerProductFields = [
  { key: "features", label: "Key features", hint: "One feature per line" },
  { key: "applications", label: "Product applications", hint: "One application per line" },
  { key: "packageContents", label: "What's included", hint: "List the exact items and quantities supplied" },
  { key: "compatibility", label: "Compatibility & setup guidance", hint: "Supported components and requirements" },
  { key: "compliance", label: "Compliance information", hint: "Product-specific regulatory guidance; do not claim unverified approvals" },
  { key: "certifications", label: "Certifications & documentation", hint: "Verified certificate references, or leave blank if not supplied" },
  { key: "safety", label: "Safety & care instructions", hint: "Handling, assembly and storage guidance" },
  { key: "manufacturer", label: "Manufacturer", hint: "Manufacturer as stated on product documentation" },
  { key: "countryOfOrigin", label: "Country of origin", hint: "Country as stated on the label" },
  { key: "warranty", label: "Warranty & care", hint: "Applicable manufacturer coverage" },
  { key: "shipping", label: "Delivery information", hint: "Serviceability and dispatch guidance" },
  { key: "replacement", label: "Replacement support", hint: "Customer-facing replacement guidance" },
] as const;
export type CustomerContentKey = typeof customerProductFields[number]["key"];
export type CustomerContentValues = Record<CustomerContentKey, string>;
export const customerContentValues = (item: CustomerProduct = {}): CustomerContentValues =>
  Object.fromEntries(customerProductFields.map(field => [field.key, String(item[field.key] || "")])) as CustomerContentValues;

export function categoryProductImage(item: CustomerProduct) {
  const category = String(item.category || item.name).toLowerCase();
  const type = category.includes("batter") ? "battery" : category.includes("motor") ? "motor" :
    category.includes("charger") ? "charger" : category.includes("power") ? "module" :
    category.includes("toy") ? "toy" : "drone";
  return `/__mockup/images/zeptron-categories-${type}.png`;
}
export const validProductImage = (value: string) => /^https:\/\/[^\s]+$/i.test(value) || /^\/__mockup\/[^\s]+$/.test(value);
export function productGallery(item: CustomerProduct) {
  const saved = String(item.images || "").split(" · ").map(value => value.trim()).filter(Boolean);
  const images = saved.filter(validProductImage);
  return { sample: !images.length || images.every(src=>/^\/__mockup\/images\/zeptron-(categories-|hero)/.test(src)), images: images.length ? images :
    String(item.category).toLowerCase() === "drones" ? [categoryProductImage(item), "/__mockup/images/zeptron-hero.jpg"] : [categoryProductImage(item)] };
}
export const contentLines = (value: unknown) => String(value || "").split("\n").map(line => line.trim()).filter(Boolean);
export const customerDefaults = {
  packageContents: "Core product, setup guidance and manufacturer documentation. Exact in-box accessories may vary by product batch.",
  compatibility: "Check connector type, available mounting space and power requirements against the rest of your setup. Review the product documentation before assembly.",
  warranty: "Manufacturer coverage and care guidance vary by product. Check the package documentation or contact our support team.",
  shipping: "Standard DTDC shipping across serviceable Indian pincodes. Delivery timing is confirmed after checking your location.",
  replacement: "If an item arrives damaged or has a covered issue, contact support for guidance on the replacement process.",
};
