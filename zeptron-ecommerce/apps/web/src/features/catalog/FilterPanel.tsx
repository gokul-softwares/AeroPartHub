"use client";

import type { Dispatch, ReactNode, SetStateAction } from "react";
import { ChevronDown } from "lucide-react";
import type { CatalogQuery } from "@zeptron/types";
import { ALL_GEAR, formatMoney, type buildFacets } from "@zeptron/utils";

type Facets = ReturnType<typeof buildFacets>;

type Props = {
  instance: "desktop" | "mobile";
  query: CatalogQuery;
  facets: Facets;
  hasCategoryProducts: boolean;
  activeFilterCount: number;
  openGroups: Record<string, boolean>;
  setOpenGroups: Dispatch<SetStateAction<Record<string, boolean>>>;
  onChange: (patch: Partial<CatalogQuery>) => void;
  onSelectCategory: (category: string) => void;
  onToggleSubcategory: (subcategory: string) => void;
  onClear: () => void;
};

const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

export function FilterPanel({
  instance, query, facets, hasCategoryProducts, activeFilterCount, openGroups, setOpenGroups,
  onChange, onSelectCategory, onToggleSubcategory, onClear,
}: Props) {
  const { priceBounds } = facets;
  const minValue = query.minPrice ?? priceBounds.min;
  const maxValue = query.maxPrice ?? priceBounds.max;

  const setRange = (label: string, edge: "min" | "max", value: number | null) =>
    onChange({ specRanges: { ...query.specRanges, [label]: { min: query.specRanges[label]?.min ?? null, max: query.specRanges[label]?.max ?? null, [edge]: value } } });

  const accordion = (key: string, title: string, content: ReactNode) => {
    const isOpen = openGroups[key] ?? false;
    return (
      <section className="za-filter-group" key={`${instance}-${key}`}>
        <button type="button" className="za-filter-group-toggle" aria-expanded={isOpen} aria-controls={`${instance}-facet-${key}`} onClick={() => setOpenGroups((c) => ({ ...c, [key]: !isOpen }))}>
          <span>{title}</span><ChevronDown size={14} className={isOpen ? "open" : ""} />
        </button>
        {isOpen && <div className="za-filter-group-content" id={`${instance}-facet-${key}`}>{content}</div>}
      </section>
    );
  };

  return (
    <div className="za-filter-panel">
      <div className="za-filter-panel-head">
        <div><span>FILTER PRODUCTS</span><small>{activeFilterCount ? `${activeFilterCount} selected` : "Refine your results"}</small></div>
        <button type="button" onClick={onClear}>Clear All</button>
      </div>
      <div className="za-filter-groups-scroll">
        {accordion("category", "Category", (
          <div className="za-filter-options za-category-filter-options">
            {facets.categoryChoices.map((option) => (
              <div className="za-category-filter-item" key={option}>
                <button type="button" className={`za-category-option${query.category === option ? " selected" : ""}`} aria-pressed={query.category === option} onClick={() => onSelectCategory(option)}>
                  <span>{option}</span><small>{facets.categoryCount(option)}</small>
                </button>
                {query.category === option && facets.subcategoryChoices.length > 0 && (
                  <div className="za-category-subcategory-list" aria-label={`${option} subcategories`}>
                    <span className="za-category-subcategory-label">Subcategories</span>
                    {facets.subcategoryChoices.map((sub) => (
                      <label className="za-subcategory-filter-option" key={sub}>
                        <input type="checkbox" checked={query.subcategories.includes(sub)} onChange={() => onToggleSubcategory(sub)} />
                        <span>{sub}</span><small>{facets.subcategoryCount(sub)}</small>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))}

        {facets.brandOptions.length > 0 && accordion("brand", "Brand / Manufacturer", (
          <div className="za-brand-filter">
            <div className="za-filter-options">
              {facets.brandOptions.map(({ brand, count }) => (
                <label className="za-filter-option" key={brand}>
                  <input type="checkbox" checked={query.brands.includes(brand)} onChange={() => onChange({ brands: toggle(query.brands, brand) })} /><span>{brand}</span><small>{count}</small>
                </label>
              ))}
            </div>
          </div>
        ))}

        {hasCategoryProducts && accordion("price", "Price Range", (
          <div className="za-price-filter">
            <div className="za-price-inputs">
              <label><span>Min price</span><div><b>₹</b>
                <input type="number" min={priceBounds.min} max={query.maxPrice ?? priceBounds.max} step={100} value={query.minPrice ?? ""} placeholder={`${priceBounds.min}`}
                  onChange={(e) => onChange({ minPrice: e.target.value === "" ? null : Math.min(Number(e.target.value), query.maxPrice ?? priceBounds.max) })} />
              </div></label>
              <label><span>Max price</span><div><b>₹</b>
                <input type="number" min={query.minPrice ?? priceBounds.min} max={priceBounds.max} step={100} value={query.maxPrice ?? ""} placeholder={`${priceBounds.max}`}
                  onChange={(e) => onChange({ maxPrice: e.target.value === "" ? null : Math.max(Number(e.target.value), query.minPrice ?? priceBounds.min) })} />
              </div></label>
            </div>
            <label className="za-price-range"><span>From {formatMoney(minValue)}</span>
              <input type="range" min={priceBounds.min} max={priceBounds.max} step={100} value={Math.min(minValue, maxValue)} aria-label="Minimum price range"
                onChange={(e) => onChange({ minPrice: Math.min(Number(e.target.value), maxValue) })} />
            </label>
            <label className="za-price-range"><span>Up to {formatMoney(maxValue)}</span>
              <input type="range" min={priceBounds.min} max={priceBounds.max} step={100} value={Math.max(maxValue, minValue)} aria-label="Maximum price range"
                onChange={(e) => onChange({ maxPrice: Math.max(Number(e.target.value), minValue) })} />
            </label>
          </div>
        ))}

        {facets.availabilityOptions.length > 0 && accordion("availability", "Availability", (
          <div className="za-filter-options">
            {facets.availabilityOptions.map(({ label, count }) => (
              <label className="za-filter-option" key={label}>
                <input type="checkbox" checked={query.availability.includes(label)} onChange={() => onChange({ availability: toggle(query.availability, label) })} /><span>{label}</span><small>{count}</small>
              </label>
            ))}
          </div>
        ))}

        {facets.specFilters.map((filter) => {
          const range = query.specRanges[filter.label];
          const lo = range?.min ?? filter.min;
          const hi = range?.max ?? filter.max;
          return accordion(`spec-${filter.label}`, filter.label, filter.numeric ? (
            <div className="za-spec-range-filter">
              <div className="za-spec-range-summary"><span>{filter.label}</span><small>{filter.unit}</small></div>
              <div className="za-price-inputs">
                <label><span>Min {filter.unit}</span><div>
                  <input type="number" min={filter.min} max={range?.max ?? filter.max} step="any" value={range?.min ?? ""} placeholder={`${filter.min}`}
                    onChange={(e) => setRange(filter.label, "min", e.target.value === "" ? null : Math.min(Number(e.target.value), range?.max ?? filter.max))} />
                </div></label>
                <label><span>Max {filter.unit}</span><div>
                  <input type="number" min={range?.min ?? filter.min} max={filter.max} step="any" value={range?.max ?? ""} placeholder={`${filter.max}`}
                    onChange={(e) => setRange(filter.label, "max", e.target.value === "" ? null : Math.max(Number(e.target.value), range?.min ?? filter.min))} />
                </div></label>
              </div>
              <label className="za-price-range"><span>At least {lo} {filter.unit}</span>
                <input type="range" min={filter.min} max={filter.max} step="any" value={Math.min(lo, hi)} aria-label={`Minimum ${filter.label}`}
                  onChange={(e) => setRange(filter.label, "min", Math.min(Number(e.target.value), hi))} />
              </label>
              <label className="za-price-range"><span>Up to {hi} {filter.unit}</span>
                <input type="range" min={filter.min} max={filter.max} step="any" value={Math.max(hi, lo)} aria-label={`Maximum ${filter.label}`}
                  onChange={(e) => setRange(filter.label, "max", Math.max(Number(e.target.value), lo))} />
              </label>
            </div>
          ) : (
            <div className="za-filter-options">
              {filter.options.map(({ value, count }) => (
                <label className="za-filter-option" key={value}>
                  <input type="checkbox" checked={(query.specs[filter.label] ?? []).includes(value)}
                    onChange={() => onChange({ specs: { ...query.specs, [filter.label]: toggle(query.specs[filter.label] ?? [], value) } })} />
                  <span>{value}</span><small>{count}</small>
                </label>
              ))}
            </div>
          ));
        })}
        <p className="za-filter-data-note">Only filters supported by this category’s product data are shown.</p>
      </div>
    </div>
  );
}

export const isDefaultCategory = (category: string) => category === ALL_GEAR;
