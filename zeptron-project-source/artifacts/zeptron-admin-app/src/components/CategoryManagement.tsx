import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { SetStateAction } from "react";
import type { FormEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Filter,
  ImagePlus,
  Layers3,
  LockKeyhole,
  Menu,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import "./CategoryManagement.css";
import "../../../mockup-sandbox/src/components/mockups/zeptron-admin/category-image-crop.css";
import HeroImageCropModal from "../../../mockup-sandbox/src/components/mockups/zeptron-hero-editor/HeroImageCropModal";

type CatalogField = { id: string; key: string; label: string };
type SchemaField = { id: string; fieldId: string; unit: string; filterable: boolean };
type Subcategory = { id: string; name: string; productCount: number; fields: SchemaField[]; image?: string };
type Category = {
  id: string;
  name: string;
  slug: string;
  productCount: number;
  fields: SchemaField[];
  subcategories: Subcategory[];
  image?: string;
};
type FormMode = { type: "category" } | { type: "subcategory"; parentId: string };

const schemaRow = (fieldId = "", unit = "", filterable = false): SchemaField => ({
  id: `schema-row-${crypto.randomUUID()}`,
  fieldId,
  unit,
  filterable,
});

const initialFieldLibrary: CatalogField[] = [
  { id: "frame-size", key: "frame_size", label: "Frame size" },
  { id: "motor-kv", key: "motor_kv", label: "Motor KV" },
  { id: "cell-count", key: "cell_count", label: "Cell count" },
  { id: "flight-time", key: "flight_time", label: "Flight time" },
  { id: "camera-resolution", key: "camera_resolution", label: "Camera resolution" },
  { id: "propeller-size", key: "propeller_size", label: "Propeller size" },
  { id: "video-system", key: "video_system", label: "Video system" },
  { id: "chemistry", key: "chemistry", label: "Chemistry" },
  { id: "capacity", key: "capacity", label: "Capacity" },
  { id: "nominal-voltage", key: "nominal_voltage", label: "Nominal voltage" },
  { id: "connector", key: "connector", label: "Connector" },
  { id: "stator-size", key: "stator_size", label: "Stator size" },
  { id: "weight", key: "weight", label: "Weight" },
  { id: "mount-pattern", key: "mount_pattern", label: "Mount pattern" },
  { id: "continuous-current", key: "continuous_current", label: "Continuous current" },
  { id: "sensor-size", key: "sensor_size", label: "Sensor size" },
  { id: "gimbal-axes", key: "gimbal_axes", label: "Gimbal axes" },
  { id: "charge-power", key: "charge_power", label: "Charge power" },
  { id: "input-voltage", key: "input_voltage", label: "Input voltage" },
  { id: "channels", key: "channels", label: "Channels" },
];

const initialUnits = ["", "mm", "in", "KV", "mAh", "S", "V", "A", "g", "min", "MP", "W", "%"];
const initialCategories: Category[] = [
  {
    id: "category-drones",
    name: "Drones",
    slug: "drones",
    productCount: 24,
    fields: [
      schemaRow("frame-size", "in", true),
      schemaRow("motor-kv", "KV", true),
      schemaRow("cell-count", "S", true),
      schemaRow("flight-time", "min", true),
      schemaRow("camera-resolution", "MP", false),
    ],
    subcategories: [
      { id: "subcategory-fpv", name: "FPV Racing", productCount: 7, fields: [schemaRow("propeller-size", "in", true), schemaRow("video-system", "", false)] },
      { id: "subcategory-camera", name: "Camera Drones", productCount: 9, fields: [schemaRow("sensor-size", "mm", false), schemaRow("gimbal-axes", "", true)] },
    ],
  },
  {
    id: "category-batteries",
    name: "Batteries",
    slug: "batteries",
    productCount: 18,
    fields: [
      schemaRow("chemistry", "", false),
      schemaRow("capacity", "mAh", true),
      schemaRow("cell-count", "S", true),
      schemaRow("nominal-voltage", "V", true),
      schemaRow("connector", "", true),
    ],
    subcategories: [{ id: "subcategory-lipo", name: "LiPo", productCount: 12, fields: [schemaRow("continuous-current", "A", false)] }],
  },
  {
    id: "category-motors",
    name: "Motors",
    slug: "motors",
    productCount: 12,
    fields: [
      schemaRow("motor-kv", "KV", true),
      schemaRow("stator-size", "mm", true),
      schemaRow("continuous-current", "A", true),
      schemaRow("weight", "g", false),
      schemaRow("mount-pattern", "mm", false),
    ],
    subcategories: [{ id: "subcategory-brushless", name: "Brushless motors", productCount: 12, fields: [] }],
  },
  {
    id: "category-power",
    name: "Power modules",
    slug: "power-modules",
    productCount: 8,
    fields: [
      schemaRow("continuous-current", "A", true),
      schemaRow("cell-count", "S", true),
      schemaRow("weight", "g", false),
    ],
    subcategories: [{ id: "subcategory-stack", name: "Flight stack", productCount: 8, fields: [] }],
  },
  { id: "category-chargers", name: "Chargers", slug: "chargers", productCount: 6, fields: [schemaRow("charge-power","W",true),schemaRow("input-voltage","V",true),schemaRow("channels","",true)], subcategories: [{id:"subcategory-smart",name:"Smart chargers",productCount:6,fields:[]}] },
  { id: "category-toys", name: "Technical toys", slug: "technical-toys", productCount: 0, fields: [schemaRow("weight","g",true)], subcategories: [] },
];

type SchemaSnapshot = { categories: Category[]; fieldLibrary: CatalogField[]; units: string[] };
const schemaStorageKey="zeptron:prototype:category-schema";
let schemaSnapshot: SchemaSnapshot={categories:initialCategories,fieldLibrary:initialFieldLibrary,units:initialUnits};
let schemaLoaded=false;
const schemaListeners=new Set<()=>void>();
function loadSchema() {
  if(schemaLoaded) return;
  schemaLoaded=true;
  try {
    const saved=localStorage.getItem(schemaStorageKey);
    if(saved) {
      const value=JSON.parse(saved);
      if(Array.isArray(value.categories)&&Array.isArray(value.fieldLibrary)&&Array.isArray(value.units)) schemaSnapshot=value;
    }
  } catch { /* Storage may be unavailable; the connected prototype still shares session state. */ }
}
function subscribeSchema(listener:()=>void) {
  schemaListeners.add(listener);
  const sync=(event:StorageEvent)=>{
    if(event.key!==schemaStorageKey||!event.newValue) return;
    try {
      const value=JSON.parse(event.newValue);
      if(Array.isArray(value.categories)&&Array.isArray(value.fieldLibrary)&&Array.isArray(value.units)) {
        schemaSnapshot=value;
        schemaListeners.forEach(notify=>notify());
      }
    } catch { console.warn("Could not read updated prototype category schema."); }
  };
  window.addEventListener("storage",sync);
  return ()=>{schemaListeners.delete(listener);window.removeEventListener("storage",sync);};
}
function updateSchema<K extends keyof SchemaSnapshot>(key:K,action:SetStateAction<SchemaSnapshot[K]>) {
  const value=typeof action==="function"?(action as (previous:SchemaSnapshot[K])=>SchemaSnapshot[K])(schemaSnapshot[key]):action;
  schemaSnapshot={...schemaSnapshot,[key]:value};
  try { localStorage.setItem(schemaStorageKey,JSON.stringify(schemaSnapshot)); }
  catch { console.warn("Prototype changes are available for this session only; browser storage is unavailable."); }
  schemaListeners.forEach(notify=>notify());
}
export function useCategorySchema() {
  loadSchema();
  const snapshot=useSyncExternalStore(subscribeSchema,()=>schemaSnapshot);
  return {...snapshot,
    setCategories:(action:SetStateAction<Category[]>)=>updateSchema("categories",action),
    setFieldLibrary:(action:SetStateAction<CatalogField[]>)=>updateSchema("fieldLibrary",action),
    setUnits:(action:SetStateAction<string[]>)=>updateSchema("units",action),
  };
}

const slugify = (value: string) =>
  value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");

export function CategoryManagement({embedded=false,onNavigate,onAudit}:{embedded?:boolean;onNavigate?:(page:string)=>void;onAudit?:(action:string,entity:string,reference:string,before?:unknown,after?:unknown)=>void}={}) {
  const {categories,setCategories,fieldLibrary,setFieldLibrary,units,setUnits}=useCategorySchema();
  const [selectedCategoryId, setSelectedCategoryId] = useState("category-drones");
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState<string | null>(null);
  const [formMode, setFormMode] = useState<FormMode | null>(null);
  const [draftName, setDraftName] = useState("");
  const [draftImage, setDraftImage] = useState("");
  const [cropFile, setCropFile] = useState<File | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [draftFields, setDraftFields] = useState<SchemaField[]>([]);
  const [draftError, setDraftError] = useState("");
  const [newFieldRowId, setNewFieldRowId] = useState<string | null>(null);
  const [newFieldLabel, setNewFieldLabel] = useState("");
  const [newFieldKey, setNewFieldKey] = useState("");
  const [newUnitRowId, setNewUnitRowId] = useState<string | null>(null);
  const [newUnitName, setNewUnitName] = useState("");
  const [search, setSearch] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notice, setNotice] = useState("");

  const selectedCategory = useMemo(
    () => categories.find((category) => category.id === selectedCategoryId) ?? categories[0],
    [categories, selectedCategoryId],
  );
  const selectedSubcategory = selectedCategory?.subcategories.find((subcategory) => subcategory.id === selectedSubcategoryId);
  const visibleCategories = categories.filter((category) =>
    `${category.name} ${category.subcategories.map((item) => item.name).join(" ")}`.toLowerCase().includes(search.toLowerCase()),
  );
  const inheritedFields = formMode?.type === "subcategory"
    ? categories.find((category) => category.id === formMode.parentId)?.fields ?? []
    : [];

  const fieldById = (id: string) => fieldLibrary.find((field) => field.id === id);

  const beginCategory = () => {
    setFormMode({ type: "category" });
    setDraftName("");
    setDraftImage("");
    setDraftFields([schemaRow("frame-size", "in", true)]);
    setDraftError("");
  };

  const beginSubcategory = (parentId: string) => {
    setFormMode({ type: "subcategory", parentId });
    setDraftName("");
    setDraftImage("");
    setDraftFields([]);
    setDraftError("");
  };

  const closeForm = () => {
    setFormMode(null);
    setDraftError("");
  };

  const updateDraftField = (rowId: string, updates: Partial<SchemaField>) => {
    setDraftFields((current) => current.map((field) => field.id === rowId ? { ...field, ...updates } : field));
  };

  const addDraftField = () => setDraftFields((current) => [...current, schemaRow()]);
  const removeDraftField = (rowId: string) => setDraftFields((current) => current.filter((field) => field.id !== rowId));

  const saveNewField = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = newFieldLabel.trim();
    const key = slugify(newFieldKey || label);
    if (!label || !key || !newFieldRowId) return;
    const existing = fieldLibrary.find((field) => field.key === key);
    if (existing) {
      updateDraftField(newFieldRowId, { fieldId: existing.id });
      setNewFieldRowId(null);
      return;
    }
    const field = { id: `custom-${key}`, key, label };
    setFieldLibrary((current) => [...current, field]);
    onAudit?.("Field created",label,field.id,undefined,field);
    updateDraftField(newFieldRowId, { fieldId: field.id });
    setNewFieldRowId(null);
    setNewFieldLabel("");
    setNewFieldKey("");
  };

  const saveNewUnit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const unit = newUnitName.trim();
    if (!unit || !newUnitRowId) return;
    const alreadyExists=units.includes(unit);
    setUnits((current) => current.includes(unit) ? current : [...current, unit]);
    if(!alreadyExists)onAudit?.("Unit created",unit,unit,undefined,{unit});
    updateDraftField(newUnitRowId, { unit });
    setNewUnitRowId(null);
    setNewUnitName("");
  };

  const saveSchema = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draftName.trim()) {
      setDraftError("Add a name before saving this schema.");
      return;
    }
    if (!draftImage) {
      setDraftError(`Upload and crop an image before creating this ${formMode?.type === "subcategory" ? "sub-category" : "category"}.`);
      return;
    }
    if (draftFields.some((field) => !field.fieldId)) {
      setDraftError("Choose a field for each row, or remove the empty row.");
      return;
    }
    const normalizedName = draftName.trim();
    const slug = slugify(normalizedName);
    if (formMode?.type === "category") {
      if (!draftFields.length) {
        setDraftError("Add at least one product field to create a category.");
        return;
      }
      const category: Category = {
        id: `category-${slug}-${categories.length + 1}`,
        name: normalizedName,
        slug,
        productCount: 0,
        fields: draftFields,
        subcategories: [],
        image: draftImage,
      };
      setCategories((current) => [...current, category]);
      onAudit?.("Category created",category.name,category.id,undefined,{name:category.name,slug:category.slug,fields:draftFields,image:"Uploaded category image"});
      setSelectedCategoryId(category.id);
      setSelectedSubcategoryId(null);
      setNotice(`${normalizedName} category created with ${draftFields.length} fields.`);
    } else if (formMode?.type === "subcategory") {
      const parentId = formMode.parentId;
      const siblingCount=categories.find((category) => category.id === parentId)?.subcategories.length??0;
      const subcategory: Subcategory = {
        id: `subcategory-${slug}-${siblingCount + 1}`,
        name: normalizedName,
        productCount: 0,
        fields: draftFields,
        image: draftImage,
      };
      setCategories((current) => current.map((category) =>
        category.id === parentId ? { ...category, subcategories: [...category.subcategories, subcategory] } : category,
      ));
      onAudit?.("Sub-category created",subcategory.name,`${parentId} · ${subcategory.id}`,undefined,{name:subcategory.name,parent:categories.find((category)=>category.id===parentId)?.name,fields:draftFields,image:"Uploaded sub-category image"});
      setSelectedCategoryId(parentId);
      setSelectedSubcategoryId(subcategory.id);
      setNotice(`${normalizedName} added under ${categories.find((category) => category.id === parentId)?.name}.`);
    }
    setFormMode(null);
    setDraftName("");
    setDraftImage("");
    setDraftFields([]);
    setDraftError("");
    window.setTimeout(() => setNotice(""), 3400);
  };

  const selectCategory = (categoryId: string) => {
    setSelectedCategoryId(categoryId);
    setSelectedSubcategoryId(null);
    closeForm();
  };

  const startNewField = (rowId: string) => {
    setNewFieldRowId(rowId);
    setNewFieldLabel("");
    setNewFieldKey("");
  };

  const renderSchemaRow = (field: SchemaField, options: { inherited?: boolean; draft?: boolean } = {}) => {
    const definition = fieldById(field.fieldId);
    const filterKey = definition?.key ?? "field_key";
    const metric = field.unit || "unitless";
    return (
      <div className={`cm-field-row ${options.inherited ? "is-inherited" : ""}`} key={field.id}>
        <div className="cm-field-identity">
          <span className="cm-field-mark"><Layers3 size={14} /></span>
          <div>
            <strong>{definition?.label ?? "Choose a field"}</strong>
            <code>{definition?.key ?? "field_key"}</code>
          </div>
          {options.inherited && <span className="cm-inherited"><LockKeyhole size={11} /> Inherited</span>}
        </div>
        <div className="cm-field-metric">
          <span className="cm-mobile-label">Metric / unit</span>
          <span className="cm-unit-pill">{field.unit || "No unit"}</span>
        </div>
        <div className="cm-field-filter">
          {field.filterable ? (
            <div className="cm-filter-key"><Filter size={12} /><span><b>{filterKey}</b><small>Filter metric · {metric}</small></span></div>
          ) : <span className="cm-not-filterable">Not a storefront filter</span>}
        </div>
        {options.draft && (
          <div className="cm-field-draft-controls">
            <label className="cm-switch-control">
              <input
                type="checkbox"
                checked={field.filterable}
                onChange={(event) => updateDraftField(field.id, { filterable: event.target.checked })}
              />
              <span className="cm-switch" aria-hidden="true" />
              <span>Filterable</span>
            </label>
            <button type="button" className="cm-icon-button cm-remove-field" aria-label="Remove field" onClick={() => removeDraftField(field.id)}>
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>
    );
  };

  const renderDraftRows = () => draftFields.map((field) => {
    const inheritedIds = formMode?.type === "subcategory" ? inheritedFields.map((entry) => entry.fieldId) : [];
    const selectedElsewhere = draftFields.filter((entry) => entry.id !== field.id).map((entry) => entry.fieldId);
    const choices = fieldLibrary.filter((entry) =>
      entry.id === field.fieldId || (!inheritedIds.includes(entry.id) && !selectedElsewhere.includes(entry.id)),
    );
    return (
      <div className="cm-field-row cm-draft-row" key={field.id}>
        <label className="cm-field-select-wrap">
          <span className="cm-mobile-label">Product field</span>
          <select
            value={field.fieldId}
            aria-label="Product field"
            onChange={(event) => {
              if (event.target.value === "__create_field__") startNewField(field.id);
              else updateDraftField(field.id, { fieldId: event.target.value });
            }}
          >
            <option value="">Select a field…</option>
            {choices.map((entry) => <option key={entry.id} value={entry.id}>{entry.label} · {entry.key}</option>)}
            <option value="__create_field__">+ Create new field…</option>
          </select>
        </label>
        <label className="cm-unit-select-wrap">
          <span className="cm-mobile-label">Metric / unit</span>
          <select
            value={field.unit}
            aria-label="Metric or unit"
            onChange={(event) => {
              if (event.target.value === "__create_unit__") setNewUnitRowId(field.id);
              else updateDraftField(field.id, { unit: event.target.value });
            }}
          >
            <option value="">No unit</option>
            {units.filter(Boolean).map((unit) => <option key={unit} value={unit}>{unit}</option>)}
            <option value="__create_unit__">+ Create new unit…</option>
          </select>
        </label>
        <label className="cm-switch-control">
          <input
            type="checkbox"
            checked={field.filterable}
            onChange={(event) => updateDraftField(field.id, { filterable: event.target.checked })}
          />
          <span className="cm-switch" aria-hidden="true" />
          <span>Filterable</span>
        </label>
        <button type="button" className="cm-icon-button cm-remove-field" aria-label="Remove field" onClick={() => removeDraftField(field.id)}>
          <Trash2 size={14} />
        </button>
        {field.fieldId && field.filterable && (
          <div className="cm-filter-preview"><Filter size={12} /> Storefront filter key <code>{fieldById(field.fieldId)?.key}</code><span>Metric · {field.unit || "unitless"}</span></div>
        )}
      </div>
    );
  });

  const renderCategoryDetails = () => {
    if (!selectedCategory) return null;
    const effectiveFields = selectedSubcategory
      ? [...selectedCategory.fields.map((field) => ({ ...field, inherited: true })), ...selectedSubcategory.fields.map((field) => ({ ...field, inherited: false }))]
      : selectedCategory.fields.map((field) => ({ ...field, inherited: false }));
    const currentName = selectedSubcategory?.name ?? selectedCategory.name;
    return (
      <div className="cm-detail-pane">
        <div className="cm-detail-heading">
          <div>
            <div className="cm-breadcrumb">Catalogue <ChevronRight size={13} /> Categories <ChevronRight size={13} /> {currentName}</div>
            <h2>{currentName}</h2>
            <p>{selectedSubcategory ? `A sub-category of ${selectedCategory.name}. It inherits the parent template and adds its own fields.` : "Product fields become the template for every product assigned to this category."}</p>
          </div>
          <div className="cm-heading-actions">
            <button type="button" className="cm-button cm-button-secondary" onClick={() => beginSubcategory(selectedCategory.id)}><Plus size={14} /> Add sub-category</button>
          </div>
        </div>

        <div className="cm-stat-row">
          <div className="cm-stat-card"><span>Products using schema</span><strong>{selectedSubcategory?.productCount ?? selectedCategory.productCount}</strong><small>Catalogue items</small></div>
          <div className="cm-stat-card"><span>Effective product fields</span><strong>{effectiveFields.length}</strong><small>{selectedSubcategory ? `${selectedCategory.fields.length} inherited · ${selectedSubcategory.fields.length} added` : "Category template"}</small></div>
          <div className="cm-stat-card"><span>Storefront filters</span><strong>{effectiveFields.filter((field) => field.filterable).length}</strong><small>Key + metric published</small></div>
        </div>

        <section className="cm-panel cm-schema-panel">
          <div className="cm-panel-header">
            <div><div className="cm-eyebrow">PRODUCT DATA MODEL</div><h3>{selectedSubcategory ? "Inherited + sub-category fields" : "Category fields"}</h3><p>{selectedSubcategory ? "Inherited fields stay intact. Additions are only applied to this sub-category." : "Each field has a reusable key, a metric or unit, and an optional storefront filter."}</p></div>
            <span className="cm-count-pill">{effectiveFields.length} fields</span>
          </div>
          <div className="cm-schema-head"><span>Field / key</span><span>Metric / unit</span><span>Storefront filter</span></div>
          <div className="cm-schema-list">{effectiveFields.map((field) => renderSchemaRow(field, { inherited: field.inherited }))}</div>
          {selectedSubcategory && (
            <div className="cm-inheritance-note"><LockKeyhole size={13} /> {selectedCategory.name} fields are inherited and remain available to all {selectedSubcategory.name} products.</div>
          )}
        </section>

        <div className="cm-lower-grid">
          <section className="cm-panel cm-subcategories-panel">
            <div className="cm-panel-header compact">
              <div><div className="cm-eyebrow">TAXONOMY</div><h3>Sub-categories</h3></div>
              <button type="button" className="cm-icon-button" aria-label="Add sub-category" onClick={() => beginSubcategory(selectedCategory.id)}><Plus size={16} /></button>
            </div>
            {selectedCategory.subcategories.length ? (
              <div className="cm-subcategory-list">
                {selectedCategory.subcategories.map((subcategory) => (
                  <button
                    type="button"
                    className={`cm-subcategory-row ${selectedSubcategoryId === subcategory.id ? "is-selected" : ""}`}
                    key={subcategory.id}
                    onClick={() => setSelectedSubcategoryId(subcategory.id)}
                  >
                    <span className="cm-subcategory-icon"><Layers3 size={14} /></span>
                    <span><b>{subcategory.name}</b><small>{selectedCategory.fields.length} inherited · {subcategory.fields.length} added</small></span>
                    <span className="cm-product-count">{subcategory.productCount}</span>
                    <ChevronRight size={14} />
                  </button>
                ))}
              </div>
            ) : <div className="cm-empty-state"><Layers3 size={19} /><b>No sub-categories yet</b><span>Add one to extend this category’s field template.</span></div>}
          </section>

          <section className="cm-panel cm-filter-preview">
            <div className="cm-panel-header compact">
              <div><div className="cm-eyebrow">STOREFRONT PREVIEW</div><h3>Filters shoppers can use</h3></div>
              <Filter size={16} className="cm-panel-icon" />
            </div>
            <p>Only marked fields appear as filters. Their keys and units travel with each product value.</p>
            <div className="cm-filter-chip-list">
              {effectiveFields.filter((field) => field.filterable).map((field) => {
                const definition = fieldById(field.fieldId);
                return <span className="cm-filter-chip" key={field.id}>{definition?.label}<small>{definition?.key} · {field.unit || "unitless"}</small></span>;
              })}
            </div>
          </section>
        </div>
      </div>
    );
  };

  const renderForm = () => {
    if (!formMode || !selectedCategory) return null;
    const isCategory = formMode.type === "category";
    const parent = isCategory ? null : categories.find((category) => category.id === formMode.parentId) ?? null;
    const inherited = parent?.fields ?? [];
    return (
      <form className="cm-detail-pane cm-create-form" onSubmit={saveSchema}>
        <div className="cm-detail-heading">
          <div>
            <div className="cm-breadcrumb"><button type="button" onClick={closeForm}>Categories</button><ChevronRight size={13} /> {isCategory ? "New category" : "New sub-category"}</div>
            <h2>{isCategory ? "Create a category" : "Create a sub-category"}</h2>
            <p>{isCategory ? "Define the product fields every item in this category will share." : "Choose a parent category, inherit its schema, then add only the fields specific to this sub-category."}</p>
          </div>
          <button type="button" className="cm-button cm-button-secondary" onClick={closeForm}>Cancel</button>
        </div>

        <section className="cm-panel cm-form-section">
          <div className="cm-panel-header compact"><div><div className="cm-eyebrow">BASIC INFORMATION</div><h3>{isCategory ? "Category details" : "Sub-category details"}</h3></div><span className="cm-step">01</span></div>
          {isCategory ? (
            <div className="cm-name-fields">
              <label className="cm-form-label">Category name<input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="e.g. Cameras" autoFocus /></label>
              <label className="cm-form-label">Category key<input value={slugify(draftName)} readOnly placeholder="generated_from_name" /><small>Generated from the category name.</small></label>
            </div>
          ) : (
            <div className="cm-name-fields">
              <label className="cm-form-label">Sub-category name<input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="e.g. Long-range FPV" autoFocus /></label>
              <div className="cm-parent-category"><span>Extends category</span><b><Layers3 size={14} /> {parent?.name ?? "Choose a parent"}</b></div>
            </div>
          )}
        </section>

        <section className="cm-panel cm-form-section">
          <div className="cm-panel-header compact"><div><div className="cm-eyebrow">STOREFRONT IMAGE</div><h3>{isCategory ? "Category image" : "Sub-category image"}</h3><p>Upload an image and crop it to the square catalogue tile.</p></div><span className="cm-step">02</span></div>
          <div className="cm-image-upload">
            <div className="cm-image-preview">{draftImage ? <img src={draftImage} alt="Cropped category preview" /> : <span><ImagePlus size={23}/><small>Square image preview</small></span>}</div>
            <div className="cm-image-upload-copy"><b>{draftImage ? "Image cropped and ready" : "Add a category image"}</b><span>JPG, PNG or WebP · up to 5 MB · square crop</span>
              <input ref={imageInputRef} className="cm-file-input" type="file" accept="image/jpeg,image/png,image/webp" aria-label={`Upload ${isCategory ? "category" : "sub-category"} image`} onChange={event=>{const file=event.target.files?.[0];if(file)setCropFile(file);event.currentTarget.value="";}}/>
              <button type="button" className="cm-button cm-button-secondary" onClick={()=>imageInputRef.current?.click()}><ImagePlus size={14}/>{draftImage?"Replace image":"Upload image"}</button>
            </div>
          </div>
        </section>

        {!isCategory && (
          <section className="cm-panel cm-form-section">
            <div className="cm-panel-header compact"><div><div className="cm-eyebrow">INHERITED TEMPLATE</div><h3>Fields from {parent?.name}</h3><p>These fields are included automatically and cannot be removed here.</p></div><span className="cm-count-pill">{inherited.length} inherited</span></div>
            <div className="cm-inherited-list">{inherited.map((field) => renderSchemaRow(field, { inherited: true }))}</div>
          </section>
        )}

        <section className="cm-panel cm-form-section">
          <div className="cm-panel-header">
            <div><div className="cm-eyebrow">{isCategory ? "CATEGORY TEMPLATE" : "SUB-CATEGORY EXTENSIONS"}</div><h3>{isCategory ? "Product fields" : "Additional fields"}</h3><p>{isCategory ? "Select a saved field and its metric. You can also define reusable fields and units." : "Add only the extra product attributes needed for this specific kind of item."}</p></div>
            <button type="button" className="cm-button cm-button-secondary" onClick={addDraftField}><Plus size={14} /> Add field</button>
          </div>
          {draftFields.length ? (
            <div className="cm-draft-fields">{renderDraftRows()}</div>
          ) : (
            <div className="cm-empty-inline"><span>No extra fields required.</span><button type="button" className="cm-text-button" onClick={addDraftField}><Plus size={13} /> Add a field</button></div>
          )}
          {draftError && <p className="cm-form-error" role="alert">{draftError}</p>}
        </section>

        <div className="cm-form-footer">
          <span><LockKeyhole size={13} /> Filterable fields publish their key and metric to storefront filters.</span>
          <button type="submit" className="cm-button cm-button-primary"><Check size={15} /> {isCategory ? "Create category" : "Create sub-category"}</button>
        </div>
      </form>
    );
  };

  return (
    <div className={`cm-app ${embedded?"cm-embedded":""}`}>
      <header className="cm-topbar">
        <button className="cm-mobile-menu" aria-label="Toggle navigation" onClick={() => setMobileNavOpen((open) => !open)}><Menu size={18} /></button>
        <div className="cm-brand"><span className="cm-brand-mark">Z</span><span>ZEPTRON<small>Operations</small></span></div>
        <div className="cm-top-search"><Search size={14} /><input placeholder="Search catalogue, products, or settings" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
        <span className="cm-role-pill">Owner / Admin</span>
        <button className="cm-help-button" onClick={() => setNotice("Category fields become product form fields; filterable fields appear in the storefront.")}><CircleHelp size={16} /><span>Help</span></button>
        <div className="cm-user-avatar">AR</div>
      </header>

      <div className="cm-layout">
        {mobileNavOpen && <button className="cm-nav-scrim" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
        <aside className={`cm-sidebar ${mobileNavOpen ? "is-open" : ""}`}>
          <div className="cm-sidebar-label">WORKSPACE</div>
          <div className="cm-nav-link"><span className="cm-nav-icon">⌂</span> Overview</div>
          <div className="cm-nav-section"><span className="cm-nav-icon"><Layers3 size={15} /></span><b>Catalogue</b><ChevronDown size={14} /></div>
          <div className="cm-nav-link">Products</div>
          <div className="cm-nav-link is-active"><span className="cm-nav-icon"><Layers3 size={14} /></span> Categories & sub-categories</div>
          <div className="cm-nav-link">Brands</div>
          <div className="cm-nav-section muted"><span className="cm-nav-icon">▦</span><b>Inventory</b><ChevronDown size={14} /></div>
          <div className="cm-nav-section muted"><span className="cm-nav-icon">▣</span><b>Orders</b><ChevronDown size={14} /></div>
          <div className="cm-sidebar-footer"><div className="cm-user-avatar">AR</div><div><b>Ananya Rao</b><small>Owner / Admin</small></div></div>
        </aside>

        <main className="cm-main">
          <div className="cm-page-intro">
            <div className="cm-breadcrumb">Workspace <ChevronRight size={13} /> Catalogue <ChevronRight size={13} /> Categories & sub-categories</div>
            <div className="cm-page-title-row">
              <div><h1>Categories & sub-categories</h1><p>Define reusable product fields, units, and storefront filter rules.</p></div>
              <button className="cm-button cm-button-primary" onClick={beginCategory}><Plus size={15} /> New category</button>
            </div>
          </div>

          {embedded&&onNavigate&&<div className="cm-connected-nav"><span>Shared category templates are used by the product editor.</span><button className="cm-button cm-button-secondary" onClick={()=>onNavigate("products")}>Products</button><button className="cm-button cm-button-secondary" onClick={()=>onNavigate("add-product")}>Product editor</button></div>}
          <div className="cm-workspace">
            <aside className="cm-category-list-panel">
              <div className="cm-category-panel-heading"><div><span className="cm-eyebrow">CATALOGUE TAXONOMY</span><h2>Product categories</h2></div><span className="cm-total-count">{categories.length}</span></div>
              <label className="cm-category-search"><Search size={13} /><input placeholder="Find a category" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
              <div className="cm-category-list">
                {visibleCategories.map((category) => (
                  <div className="cm-category-group" key={category.id}>
                    <button className={`cm-category-item ${selectedCategoryId === category.id && !selectedSubcategoryId ? "is-active" : ""}`} onClick={() => selectCategory(category.id)}>
                      <span className="cm-category-icon">{category.image ? <img src={category.image} alt="" /> : <Layers3 size={15} />}</span>
                      <span className="cm-category-name"><b>{category.name}</b><small>{category.fields.length} fields · {category.productCount} products</small></span>
                      <ChevronRight size={14} />
                    </button>
                    {category.subcategories.map((subcategory) => (
                      <button
                        className={`cm-subcategory-item ${selectedSubcategoryId === subcategory.id ? "is-active" : ""}`}
                        key={subcategory.id}
                        onClick={() => { setSelectedCategoryId(category.id); setSelectedSubcategoryId(subcategory.id); closeForm(); }}
                      >
                        <span className="cm-subtree-line" />
                        <span className="cm-subcategory-name">{subcategory.image && <img src={subcategory.image} alt="" />}{subcategory.name}</span>
                        <small>{subcategory.productCount}</small>
                      </button>
                    ))}
                  </div>
                ))}
                {!visibleCategories.length && <div className="cm-no-results">No categories match “{search}”.</div>}
              </div>
              <button className="cm-add-category-link" onClick={beginCategory}><Plus size={14} /> Add a category</button>
            </aside>

            {formMode ? renderForm() : renderCategoryDetails()}
          </div>

          <footer className="cm-page-footer">
            <span><LockKeyhole size={12} /> Changes update product forms and storefront filters in this prototype.</span>
            <span><span className="cm-status-dot" /> Saved locally</span>
          </footer>
        </main>
      </div>

      {notice && <div className="cm-toast" role="status"><Check size={15} />{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}><X size={13} /></button></div>}
      {cropFile && <HeroImageCropModal file={cropFile} aspectRatio={1} outputWidth={640} outputHeight={640} title="Crop category image" onCancel={()=>setCropFile(null)} onApply={image=>{setDraftImage(image);setCropFile(null);setDraftError("");}} onError={setDraftError}/>}

      {newFieldRowId && (
        <div className="cm-modal-backdrop" onClick={() => setNewFieldRowId(null)}>
          <form className="cm-create-modal" onSubmit={saveNewField} onClick={(event) => event.stopPropagation()}>
            <button className="cm-modal-close" type="button" aria-label="Close" onClick={() => setNewFieldRowId(null)}><X size={16} /></button>
            <span className="cm-modal-icon"><Layers3 size={17} /></span>
            <div className="cm-eyebrow">FIELD LIBRARY</div><h2>Create a product field</h2><p>Save a reusable key and label. Choose its unit when you add it to a category.</p>
            <label className="cm-form-label">Display label<input autoFocus value={newFieldLabel} onChange={(event) => { setNewFieldLabel(event.target.value); if (!newFieldKey) setNewFieldKey(slugify(event.target.value)); }} placeholder="e.g. Propeller diameter" required /></label>
            <label className="cm-form-label">Field key<input value={newFieldKey} onChange={(event) => setNewFieldKey(slugify(event.target.value))} placeholder="propeller_diameter" required /><small>Used as the product attribute and filter key.</small></label>
            <div className="cm-modal-actions"><button type="button" className="cm-button cm-button-secondary" onClick={() => setNewFieldRowId(null)}>Cancel</button><button type="submit" className="cm-button cm-button-primary">Save field</button></div>
          </form>
        </div>
      )}

      {newUnitRowId && (
        <div className="cm-modal-backdrop" onClick={() => setNewUnitRowId(null)}>
          <form className="cm-create-modal" onSubmit={saveNewUnit} onClick={(event) => event.stopPropagation()}>
            <button className="cm-modal-close" type="button" aria-label="Close" onClick={() => setNewUnitRowId(null)}><X size={16} /></button>
            <span className="cm-modal-icon"><Settings2 size={17} /></span>
            <div className="cm-eyebrow">UNIT LIBRARY</div><h2>Create a metric or unit</h2><p>Add a unit to the shared list so it can be reused across product categories.</p>
            <label className="cm-form-label">Unit or metric<input autoFocus value={newUnitName} onChange={(event) => setNewUnitName(event.target.value)} placeholder="e.g. rpm/V" required /></label>
            <div className="cm-modal-actions"><button type="button" className="cm-button cm-button-secondary" onClick={() => setNewUnitRowId(null)}>Cancel</button><button type="submit" className="cm-button cm-button-primary">Save unit</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
