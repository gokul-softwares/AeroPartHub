import { customerProductFields } from "./customerProductContent.ts";
export type KnowledgeProduct = Record<string, string | number | boolean>;
export const knowledgeFields: Record<string, string> = {
  name: "Product name", sku: "SKU", category: "Category", sub: "Subcategory",
  brand: "Brand", description: "Description", specs: "Specifications",
  price: "Price incl. GST", onHand: "Stock on hand", reserved: "Reserved stock",
  status: "Sale status", categoryTemplate: "Category template",
  images: "Product images", dgcaNote: "DGCA note", replacementDays: "Replacement window",
  related: "Related products", bulkTiers: "Bulk pricing", preOrder: "Pre-order",
  expectedAvailability: "Expected availability", bestSeller: "Best Seller badge",
  ...Object.fromEntries(customerProductFields.map(field=>[field.key,field.label])),
};
export type KnowledgeChange = {
  product: KnowledgeProduct;
  kind: "New" | "Updated" | "Removed";
  fields: { label: string; before: string; after: string }[];
};

export function getKnowledgeChanges(current: KnowledgeProduct[], indexed: KnowledgeProduct[]): KnowledgeChange[] {
  const previous = new Map(indexed.map(product => [product.id, product]));
  const currentIds = new Set(current.map(product => product.id));
  const changes: KnowledgeChange[] = [];
  for (const product of current) {
    const old = previous.get(product.id);
    if (!old) {
      changes.push({ product, kind: "New", fields: [] });
      continue;
    }
    const fields = Object.entries(knowledgeFields).flatMap(([key, label]) =>
      String(old[key] ?? "") === String(product[key] ?? "") ? [] :
        [{ label, before: String(old[key] ?? "Not set"), after: String(product[key] ?? "Not set") }]);
    if (fields.length) changes.push({ product, kind: "Updated", fields });
  }
  for (const product of indexed) {
    if (!currentIds.has(product.id)) changes.push({ product, kind: "Removed", fields: [] });
  }
  return changes;
}

export function sampleIndexedProducts(products: KnowledgeProduct[]): KnowledgeProduct[] {
  // A sample previous index makes all three review states visible in the UI prototype.
  return [
    ...products.slice(0, -1).map((product, index) => index === 0 ?
      { ...product, price: Number(product.price) + 1000 } : index === 1 ?
        { ...product, onHand: Number(product.onHand) + 6 } : { ...product }),
    { id: "P-ARCHIVED-01", name: "AeroForge X3 FPV Starter Drone", sku: "AF-X3-LEGACY",
      category: "Drones", brand: "AeroForge", status: "Removed" },
  ];
}
