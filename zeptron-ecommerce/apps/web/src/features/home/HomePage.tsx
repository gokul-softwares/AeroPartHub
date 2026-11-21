"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Clock3, Layers3, LifeBuoy, RotateCcw, ShieldCheck, ShoppingCart, Sparkles, Truck, Zap } from "lucide-react";
import { useHero, useHomeCategories } from "@zeptron/data";
import type { HeroContent, HeroSectionTemplate } from "@zeptron/types";
import { DEALS_CATEGORY, formatMoney, getDiscountPercent } from "@zeptron/utils";
import { PageButton, LoadingBlock } from "@/components/common/ui";
import { ProductCard, useAddToCart } from "@/components/common/ProductCard";
import { ProductVisual } from "@/components/common/ProductVisual";
import { useNav } from "@/hooks/useNav";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";
import { routes } from "@/lib/routes";

/* ───────────── Hero ───────────── */

function HeroComposition({ content, sectionTemplate, imageUrl, cta, note, children }: {
  content: HeroContent; sectionTemplate: HeroSectionTemplate; imageUrl: string; cta: ReactNode; note?: ReactNode; children?: ReactNode;
}) {
  const { eyebrow, headline, accent, description, cardTemplate } = content;
  return (
    <section className={`zep-hero-composition section-${sectionTemplate} card-${cardTemplate} za-templated-hero`} aria-label="Storefront campaign">
      <div className="zep-hero-art" style={{ backgroundImage: `url("${imageUrl}")` }} aria-hidden="true" />
      <div className="zep-hero-shade" aria-hidden="true" />
      <div className="zep-hero-frame">
        <div className="zep-hero-copy">
          <span className="zep-hero-eyebrow">{eyebrow}</span>
          <h1>{headline}<span>{accent}</span></h1>
          <p>{description}</p>
          {cta}
        </div>
      </div>
      {note && <div className="zep-hero-note">{note}</div>}
      {children}
    </section>
  );
}

function Hero() {
  const nav = useNav();
  const { data: config } = useHero();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const cards = config?.cards ?? [];

  useEffect(() => {
    if (paused || cards.length < 2) return;
    const timer = window.setInterval(() => setIndex((value) => (value + 1) % cards.length), 5000);
    return () => window.clearInterval(timer);
  }, [paused, cards.length, index]);

  if (!config || !cards.length) return <div style={{ minHeight: 310 }} aria-hidden="true" />;
  const hero = cards[index % cards.length];
  const select = (next: number) => setIndex((next + cards.length) % cards.length);
  const destination = hero.destination === "All products" ? undefined : hero.destination === "Deals" ? DEALS_CATEGORY : hero.destination;

  return (
    <HeroComposition
      content={hero}
      sectionTemplate={config.sectionTemplate}
      imageUrl={hero.image.startsWith("data:") || hero.image.startsWith("/") ? hero.image : `/images/${hero.image}`}
      cta={<PageButton primary onClick={() => nav.explore({ source: "browse", category: destination })} icon={<ArrowRight size={14} />}>{hero.cta}</PageButton>}
      note={cards.length === 1 ? <><Sparkles size={15} /><span>Built for your next idea</span></> : undefined}
    >
      {cards.length > 1 ? (
        <div className="za-hero-controls" aria-label="Hero slideshow controls">
          <button onClick={() => select(index - 1)} aria-label="Previous hero card">‹</button>
          <span>{index + 1} / {cards.length}</span>
          <button onClick={() => select(index + 1)} aria-label="Next hero card">›</button>
          <button onClick={() => setPaused(!paused)} aria-label={paused ? "Play hero slideshow" : "Pause hero slideshow"}>{paused ? "Play" : "Pause"}</button>
        </div>
      ) : null}
    </HeroComposition>
  );
}

/* ───────────── Page ───────────── */

function scrollTrack(id: string, left: number) {
  document.getElementById(id)?.scrollBy({ left, behavior: "smooth" });
}

export function HomePage() {
  const nav = useNav();
  const addToCart = useAddToCart();
  const { products, popularProducts, isLoading } = useStoreCatalog();
  const { data: homeCategories = [] } = useHomeCategories();

  const featuredDeal = products.find((p) => p.original) ?? products[0];
  const weeklyDeals = products.filter((p) => p.original).slice(0, 4);

  return (
    <>
      <Hero />

      <nav className="za-home-categories" aria-label="Shop by category">
        {[{ id: "all-gear", name: "All gear", label: "All gear", visible: true, image: "" }, ...homeCategories.filter((item) => item.visible)].map((item) => (
          <button key={item.id} className={`za-home-category${item.name === "All gear" ? " active" : ""}`} onClick={() => (item.name === "All gear" ? nav.explore({ source: "browse" }) : nav.category(item.name))}>
            <span className="za-home-category-icon">{item.image ? <img className="za-home-category-art" src={`/images/${item.image}`} alt="" /> : <Layers3 size={24} />}</span>
            <strong>{item.label || item.name}</strong>
          </button>
        ))}
        <button className="za-home-category za-home-category-all" onClick={() => nav.go(routes.categories)}>
          <span className="za-home-category-icon"><ArrowRight size={23} /></span><strong>View all</strong>
        </button>
      </nav>

      <section className="za-banner za-home-quote">
        <div className="za-banner-icon"><Layers3 size={19} /></div>
        <div style={{ flex: 1 }}><strong>Building for a fleet or a very specific idea?</strong><p>Get bulk pricing, compatibility checks, and a clear quote from our build desk.</p></div>
        <PageButton primary onClick={() => nav.go(routes.quotes)}>Talk to the build desk <ArrowRight size={13} /></PageButton>
      </section>

      {isLoading || !featuredDeal ? <LoadingBlock label="Loading the workshop…" /> : (
        <>
          <section className="za-home-section">
            <div className="za-home-section-head">
              <div><div className="za-eyebrow">A good time to tinker</div><h2>Today’s Deal</h2></div>
              <button className="za-link-button" onClick={() => nav.category(DEALS_CATEGORY)}>View all <ArrowRight size={13} /></button>
            </div>
            <article className="za-today-deal">
              <div className="za-today-deal-copy">
                <span className="za-deal-kicker"><Zap size={13} /> Limited-time deal</span>
                <div className="za-home-timer"><Clock3 size={14} /><b>05</b>:<b>42</b>:<b>19</b><small>left</small></div>
                <h3>{featuredDeal.name}</h3>
                <p>Reliable gear for your next build. While this offer lasts.</p>
                <div className="za-today-price"><del>{formatMoney(featuredDeal.original ?? featuredDeal.price)}</del><strong>{formatMoney(featuredDeal.price)}</strong></div>
                <PageButton primary onClick={() => nav.product(featuredDeal.id)}>Shop today’s deal <ArrowRight size={13} /></PageButton>
              </div>
              <button className="za-today-deal-art" aria-label={`View ${featuredDeal.name}`} onClick={() => nav.product(featuredDeal.id)}>
                <ProductVisual product={featuredDeal} large />
                <span className="za-discount-badge">{getDiscountPercent(featuredDeal.price, featuredDeal.original ?? featuredDeal.price)}% off</span>
              </button>
            </article>
          </section>

          <section className="za-home-section">
            <div className="za-home-section-head">
              <div><div className="za-eyebrow">Fresh picks for your next build</div><h2>This Week’s Deals</h2></div>
              <button className="za-link-button" onClick={() => nav.category(DEALS_CATEGORY)}>View all <ArrowRight size={13} /></button>
            </div>
            <div className="za-week-deal-grid">
              {weeklyDeals.map((product) => (
                <article className="za-week-deal-card" key={product.id}>
                  <button className="za-week-deal-image" onClick={() => nav.product(product.id)} aria-label={`View ${product.name}`}>
                    <ProductVisual product={product} />
                    <span className="za-discount-badge">{getDiscountPercent(product.price, product.original ?? product.price)}% off</span>
                  </button>
                  <div className="za-week-deal-copy">
                    <h3>{product.name}</h3>
                    <div>
                      <strong>{formatMoney(product.price)}</strong><del>{formatMoney(product.original ?? product.price)}</del>
                      <button className="za-week-cart" onClick={() => addToCart(product)} aria-label={`Add ${product.name} to cart`}><ShoppingCart size={14} /></button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="za-home-section">
            <div className="za-home-section-head">
              <div><div className="za-eyebrow">Trusted by curious builders</div><h2>Popular Products</h2><p>Customer favorites for workbenches, workshops and weekends.</p></div>
              <div className="za-home-section-tools">
                <button className="za-link-button" onClick={() => nav.explore({ source: "popular" })}>View all <ArrowRight size={13} /></button>
                <div className="za-home-carousel-actions">
                  <button aria-label="Scroll products left" onClick={() => scrollTrack("za-popular-products", -280)}><ChevronLeft size={16} /></button>
                  <button aria-label="Scroll products right" onClick={() => scrollTrack("za-popular-products", 280)}><ChevronRight size={16} /></button>
                </div>
              </div>
            </div>
            <div className="za-product-grid za-popular-products" id="za-popular-products">
              {popularProducts.slice(0, 8).map((product) => <ProductCard key={product.id} product={product} badge={product.bestSeller ? "Best Seller" : undefined} />)}
            </div>
          </section>

          <section className="za-home-section">
            <div className="za-home-section-head">
              <div><div className="za-eyebrow">Keep exploring</div><h2>Discover More Products</h2></div>
              <div className="za-home-section-tools">
                <button className="za-link-button" onClick={() => nav.explore({ source: "discover" })}>View all <ArrowRight size={13} /></button>
                <div className="za-home-carousel-actions">
                  <button aria-label="Scroll discovery products left" onClick={() => scrollTrack("za-discover-products", -260)}><ChevronLeft size={16} /></button>
                  <button aria-label="Scroll discovery products right" onClick={() => scrollTrack("za-discover-products", 260)}><ChevronRight size={16} /></button>
                </div>
              </div>
            </div>
            <div className="za-discover-products" id="za-discover-products">
              {products.map((product) => (
                <button className="za-discover-card" key={product.id} onClick={() => nav.product(product.id)}>
                  <ProductVisual product={product} /><strong>{product.name}</strong><span>{formatMoney(product.price)}</span>
                </button>
              ))}
            </div>
          </section>
        </>
      )}

      <section className="za-home-benefits" aria-label="Shopping benefits">
        <div><span><Truck size={19} /></span><strong>Fast Dispatch</strong><small>Tracked delivery options at checkout</small></div>
        <div><span><ShieldCheck size={19} /></span><strong>Secure Payments</strong><small>Safe checkout, every time</small></div>
        <div><span><LifeBuoy size={19} /></span><strong>Expert Support</strong><small>Help when you need it</small></div>
        <div><span><RotateCcw size={19} /></span><strong>Easy Replacements</strong><small>Helpful, clear support</small></div>
      </section>
    </>
  );
}
