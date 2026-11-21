import assert from "node:assert/strict";
import test from "node:test";
import { getKnowledgeChanges, sampleIndexedProducts } from "./knowledgeSyncModel.ts";
import { customerContentValues, productGallery, validProductImage } from "./customerProductContent.ts";

const product = { id: "one", name: "Drone", sku: "D1", onHand: 5, status: "On sale", specs: "Frame: 5 in" };
test("unchanged index has no pending changes", () => {
  assert.deepEqual(getKnowledgeChanges([{ ...product }], [product]), []);
});
test("new, updated and removed records are classified separately", () => {
  const changes = getKnowledgeChanges([{ ...product, onHand: 2 }, { ...product, id: "new" }], [product, { ...product, id: "removed" }]);
  assert.deepEqual(changes.map(change => change.kind), ["Updated", "New", "Removed"]);
  assert.deepEqual(changes[0].fields, [{ label: "Stock on hand", before: "5", after: "2" }]);
});
test("stopping sales updates availability, never removes the product", () => {
  assert.equal(getKnowledgeChanges([{ ...product, status: "Stopped" }], [product])[0].kind, "Updated");
});
test("reverting an edit removes it from the queue; syncing advances the baseline", () => {
  const edited = [{ ...product, name: "New drone", specs: "Frame: 7 in" }];
  assert.equal(getKnowledgeChanges(edited, [product])[0].fields.length, 2);
  assert.deepEqual(getKnowledgeChanges([product], [product]), []);
  assert.deepEqual(getKnowledgeChanges(edited, edited.map(item => ({ ...item }))), []);
});
test("category template changes are included", () => {
  const changes = getKnowledgeChanges([{ ...product, categoryTemplate: "Voltage · V" }], [{ ...product, categoryTemplate: "Weight · g" }]);
  assert.equal(changes[0].fields[0].label, "Category template");
});
test("sample snapshot demonstrates new, updated, and removed products", () => {
  const current = [product, { ...product, id: "two" }, { ...product, id: "three" }];
  assert.deepEqual(new Set(getKnowledgeChanges(current, sampleIndexedProducts(current)).map(change => change.kind)), new Set(["New", "Updated", "Removed"]));
});
test("customer-facing content and image changes are added to the AI review queue", () => {
  const change=getKnowledgeChanges([{...product,compliance:"Check current guidance",warranty:"Manufacturer terms",images:"https://example.com/drone.png"}],[product])[0];
  assert.deepEqual(change.fields.map(field=>field.label).sort(),["Compliance information","Product images","Warranty & care"]);
});
test("saved product images retain their order, and category samples are labelled", () => {
  const gallery=productGallery({...product,category:"Drones",images:"https://example.com/front.png · https://example.com/back.png"});
  assert.equal(gallery.sample,false);
  assert.deepEqual(gallery.images,["https://example.com/front.png","https://example.com/back.png"]);
  assert.equal(productGallery({...product,category:"Batteries"}).sample,true);
  assert.match(productGallery({...product,category:"Batteries"}).images[0],/battery/);
  assert.equal(validProductImage("javascript:alert(1)"),false);
  assert.equal(validProductImage("file:///secret"),false);
});
test("new product content is empty rather than copied from the previous product", () => {
  assert.equal(customerContentValues({...product,compliance:"Existing note"}).compliance,"Existing note");
  assert.equal(customerContentValues().compliance,"");
  assert.equal(customerContentValues().certifications,"");
});
test("replacement day changes are included in the knowledge sync queue", () => {
  const change=getKnowledgeChanges([{...product,replacementDays:"7"}],[{...product,replacementDays:"3"}])[0];
  assert.deepEqual(change.fields,[{label:"Replacement window",before:"3",after:"7"}]);
});
