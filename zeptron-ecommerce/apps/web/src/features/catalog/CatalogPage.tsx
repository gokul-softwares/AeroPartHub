"use client";

import { Fragment, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Search, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import type { ProductSort } from "@zeptron/types";
import {
  ALL_GEAR, CATALOG_PAGE_SIZE, buildFacets, clearFilters, countActiveFilters, countClearableFilters, filterCatalog,
  formatMoney, getCatalogBreadcrumb, getCatalogTitle, getCategoryProducts, getSourceProducts,
} from "@zeptron/utils";
import { LoadingBlock, PageButton } from "@/components/common/ui";
import { ProductCard } from "@/components/common/ProductCard";
import { useCatalogParams } from "@/hooks/useCatalogParams";
import { useNav } from "@/hooks/useNav";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";
import { routes } from "@/lib/routes";
import { FilterPanel } from "./FilterPanel";

const toggle = (list: string[], value: string) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

export function CatalogPage() {
  const nav = useNav();
  const { products, isLoading } = useStoreCatalog();
  const { query, update, set } = useCatalogParams();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({ category: true, brand: true, price: true, availability: true });

  const sourceProducts = useMemo(() => getSourceProducts(products, query), [products, query]);
  const categoryProducts = useMemo(() => getCategoryProducts(products, sourceProducts, query), [products, sourceProducts, query]);
  const catalogProducts = useMemo(() => filterCatalog(categoryProducts, query), [categoryProducts, query]);
  const facets = useMemo(() => buildFacets(sourceProducts, categoryProducts, query), [sourceProducts, categoryProducts, query]);

  const pageCount = Math.max(1, Math.ceil(catalogProducts.length / CATALOG_PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const visible = catalogProducts.slice((page - 1) * CATALOG_PAGE_SIZE, page * CATALOG_PAGE_SIZE);
  const firstShown = catalogProducts.length ? (page - 1) * CATALOG_PAGE_SIZE + 1 : 0;
  const lastShown = Math.min(page * CATALOG_PAGE_SIZE, catalogProducts.length);

  const activeFilterCount = countActiveFilters(query);
  const clearableCount = countClearableFilters(query);
  const chipCount = activeFilterCount + Number(query.source === "search" && !!query.q.trim());
  const breadcrumb = getCatalogBreadcrumb(query);

  /* Actions — each mirrors a handler from the design */
  const selectCategory = (category: string) =>
    update({ category, subcategories: [], specs: {}, specRanges: {}, ...(query.source === "subcategory" ? { source: "category" as const } : {}) });
  const toggleSubcategory = (sub: string) => update({ subcategories: toggle(query.subcategories, sub), specs: {}, specRanges: {} });
  const clearAll = () => set(clearFilters(query));
  const goToPage = (next: number) => {
    if (next < 1 || next > pageCount || next === page) return;
    update({ page: next });
    window.requestAnimationFrame(() => document.querySelector(".za-search-breadcrumb")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const panel = (instance: "desktop" | "mobile") => (
    <FilterPanel
      instance={instance} query={query} facets={facets} hasCategoryProducts={categoryProducts.length > 0}
      activeFilterCount={activeFilterCount} openGroups={openGroups} setOpenGroups={setOpenGroups}
      onChange={update} onSelectCategory={selectCategory} onToggleSubcategory={toggleSubcategory} onClear={clearAll}
    />
  );

  return (
    <>
      <nav className="za-search-breadcrumb" aria-label="Breadcrumb">
        <button type="button" onClick={() => nav.go(routes.home)}>Home</button>
        {breadcrumb.map((segment, index) => <Fragment key={`${segment}-${index}`}><ChevronRight size={12} /><span>{segment}</span></Fragment>)}
      </nav>

      <div className="za-search-heading-row">
        <div className="za-search-page-heading">
          <h1>{getCatalogTitle(query)}</h1>
          <p>{catalogProducts.length} {catalogProducts.length === 1 ? "product" : "products"} found</p>
        </div>
        <div className="za-search-sort-row">
          <button type="button" className="za-open-filters" onClick={() => setDrawerOpen(true)}>
            <SlidersHorizontal size={14} /> Filters{activeFilterCount > 0 && <span>{activeFilterCount}</span>}
          </button>
          <label className="za-sort-control">
            <span>Sort by</span>
            <select className="za-sort" aria-label="Sort products" value={query.sort} onChange={(e) => update({ sort: e.target.value as ProductSort })}>
              <option value="relevance">Relevance</option>
              <option value="popular">Popularity – High to Low</option>
              <option value="newest">Newest First</option>
              <option value="price-asc">Price – Low to High</option>
              <option value="price-desc">Price – High to Low</option>
            </select>
          </label>
        </div>
      </div>

      <div className="za-catalog-layout">
        <aside className="za-filter-sidebar">{panel("desktop")}</aside>
        <section className="za-catalog-results" aria-label="Product search results">
          {chipCount > 0 && (
            <div className="za-active-filter-chips" aria-label="Active filters">
              {query.category !== ALL_GEAR && <button type="button" onClick={() => update({ category: ALL_GEAR, subcategories: [], specs: {}, specRanges: {}, source: query.source === "category" || query.source === "subcategory" ? "browse" : query.source })}>{query.category}<X size={12} /></button>}
              {query.subcategories.map((item) => <button type="button" key={item} onClick={() => update({ subcategories: query.subcategories.filter((s) => s !== item), specs: {}, specRanges: {}, source: query.source === "subcategory" ? "category" : query.source })}>{item}<X size={12} /></button>)}
              {query.source === "search" && query.q.trim() && <button type="button" onClick={() => update({ q: "" })}>Search: {query.q}<X size={12} /></button>}
              {query.brands.map((brand) => <button type="button" key={brand} onClick={() => update({ brands: query.brands.filter((b) => b !== brand) })}>{brand}<X size={12} /></button>)}
              {query.availability.map((a) => <button type="button" key={a} onClick={() => update({ availability: query.availability.filter((v) => v !== a) })}>{a}<X size={12} /></button>)}
              {query.minPrice !== null && <button type="button" onClick={() => update({ minPrice: null })}>From {formatMoney(query.minPrice)}<X size={12} /></button>}
              {query.maxPrice !== null && <button type="button" onClick={() => update({ maxPrice: null })}>Up to {formatMoney(query.maxPrice)}<X size={12} /></button>}
              {Object.entries(query.specs).flatMap(([label, values]) => values.map((value) => (
                <button type="button" key={`${label}-${value}`} onClick={() => update({ specs: { ...query.specs, [label]: (query.specs[label] ?? []).filter((v) => v !== value) } })}>{label}: {value}<X size={12} /></button>
              )))}
              {Object.entries(query.specRanges).map(([label, range]) => (range.min !== null || range.max !== null) && (
                <button type="button" key={label} onClick={() => update({ specRanges: { ...query.specRanges, [label]: { min: null, max: null } } })}>{label}: {range.min ?? "Any"}–{range.max ?? "Any"}<X size={12} /></button>
              ))}
              {clearableCount > 0 && <button type="button" className="za-clear-all-inline" onClick={clearAll}>Clear All</button>}
            </div>
          )}

          {isLoading ? <LoadingBlock label="Loading products…" /> : (
            <div className="za-product-grid za-catalog-product-grid">
              {visible.length ? visible.map((product) => <ProductCard key={product.id} product={product} showCatalogueDetails />) : (
                <div className="za-empty za-catalog-empty">
                  <Search size={24} /><strong>No products match these filters.</strong>
                  Try clearing one or more filters, or search by a model, brand, or specification.
                  <PageButton onClick={() => nav.explore({ source: "browse" })}>Clear filters and search</PageButton>
                </div>
              )}
            </div>
          )}

          <div className="za-table-note"><ShieldCheck size={14} /> Product specs, stock status, and prices are shown from the available catalogue data.</div>

          {!!catalogProducts.length && (
            <nav className="za-search-pagination" aria-label="Search result pages">
              <div className="za-search-pagination-count"><strong>{firstShown}–{lastShown}</strong><span>of {catalogProducts.length} products</span></div>
              <div className="za-search-pagination-controls">
                <button type="button" aria-label="Previous results page" disabled={page === 1} onClick={() => goToPage(page - 1)}><ChevronLeft size={14} /><span>Previous</span></button>
                <div className="za-search-page-numbers">
                  {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                    <button type="button" key={n} aria-label={`Page ${n}`} aria-current={page === n ? "page" : undefined} className={page === n ? "active" : ""} onClick={() => goToPage(n)}>{n}</button>
                  ))}
                </div>
                <button type="button" aria-label="Next results page" disabled={page === pageCount} onClick={() => goToPage(page + 1)}><span>Next</span><ChevronRight size={14} /></button>
              </div>
            </nav>
          )}
        </section>
      </div>

      {drawerOpen && (
        <div className="za-filter-drawer-backdrop" role="presentation" onClick={() => setDrawerOpen(false)}>
          <aside className="za-filter-drawer" role="dialog" aria-modal="true" aria-label="Product filters" onClick={(e) => e.stopPropagation()}>
            <div className="za-filter-drawer-head">
              <strong>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</strong>
              <button type="button" aria-label="Close filters" onClick={() => setDrawerOpen(false)}><X size={18} /></button>
            </div>
            {panel("mobile")}
            <div className="za-filter-drawer-actions">
              <button type="button" onClick={clearAll}>Clear All</button>
              <PageButton primary onClick={() => setDrawerOpen(false)}>Show {catalogProducts.length} results</PageButton>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
