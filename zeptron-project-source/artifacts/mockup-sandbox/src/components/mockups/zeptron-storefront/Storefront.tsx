import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownRight, ArrowRight, BatteryCharging, Check, ChevronDown, Clock3,
  Heart, Menu, Minus, PackageCheck, Plus, Search, ShieldCheck, ShoppingBag,
  ShoppingCart, SlidersHorizontal, Sparkles, Star, Truck, UserRound, X,
} from "lucide-react";

type Product = {
  id: number;
  name: string;
  category: string;
  price: number;
  original?: number;
  rating: number;
  reviews: number;
  badge?: string;
  shipping: string;
  kind: "drone" | "battery" | "motor" | "charger" | "module" | "toy";
  tint: string;
  deal?: "today" | "week";
};

const categories = ["All gear", "Drones", "Batteries", "Motors", "Power Modules", "Chargers", "Technical Toys", "Life's Deals"];
const products: Product[] = [
  { id: 1, name: "AeroForge X5 FPV Racing Drone", category: "Drones", price: 18990, original: 22990, rating: 4.8, reviews: 128, badge: "Best seller", shipping: "Ships in 24 hrs", kind: "drone", tint: "#EDE6FA", deal: "today" },
  { id: 2, name: "VoltEdge 4S 1500mAh LiPo Battery", category: "Batteries", price: 2490, original: 2990, rating: 4.7, reviews: 86, badge: "12% off", shipping: "Delivery options at checkout", kind: "battery", tint: "#F3EFFF", deal: "week" },
  { id: 3, name: "TorqueLab 2207 1750KV Brushless Motor", category: "Motors", price: 3290, rating: 4.9, reviews: 64, badge: "Builder pick", shipping: "Ships in 24 hrs", kind: "motor", tint: "#EEEAF7" },
  { id: 4, name: "PulsePro 6S Smart Balance Charger", category: "Chargers", price: 6490, original: 7490, rating: 4.6, reviews: 53, badge: "Limited deal", shipping: "Delivery options at checkout", kind: "charger", tint: "#F5ECFF", deal: "today" },
  { id: 5, name: "Nexus 45A 4-in-1 Power Module", category: "Power Modules", price: 4190, rating: 4.8, reviews: 39, badge: "New arrival", shipping: "Ships in 24 hrs", kind: "module", tint: "#F1ECF8", deal: "week" },
  { id: 6, name: "SkyScout Mini Camera Drone", category: "Drones", price: 12990, original: 14990, rating: 4.7, reviews: 91, badge: "Easy to fly", shipping: "Delivery options at checkout", kind: "drone", tint: "#EBE8F5", deal: "week" },
  { id: 7, name: "VoltEdge 6S 2200mAh LiPo Battery", category: "Batteries", price: 3790, rating: 4.8, reviews: 47, shipping: "Ships in 24 hrs", kind: "battery", tint: "#F5F0FA" },
  { id: 8, name: "Circuit Quest Rover Build Kit", category: "Technical Toys", price: 2890, original: 3490, rating: 4.9, reviews: 76, badge: "Great for curious minds", shipping: "Delivery options at checkout", kind: "toy", tint: "#F0EAF8", deal: "today" },
];
const money = (value: number) => `₹${value.toLocaleString("en-IN")}`;

function ProductArt({ kind, tint }: { kind: Product["kind"]; tint: string }) {
  return (
    <div className="product-art" style={{ background: `radial-gradient(circle at 50% 46%, #fff 0%, ${tint} 72%)` }}>
      <svg viewBox="0 0 240 170" role="img" aria-label={`${kind} product illustration`} className="art-svg">
        <defs>
          <linearGradient id={`metal-${kind}`} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#57516C"/><stop offset=".45" stopColor="#171329"/><stop offset="1" stopColor="#776E8F"/></linearGradient>
          <linearGradient id={`violet-${kind}`} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#B199E8"/><stop offset=".55" stopColor="#5C10E1"/><stop offset="1" stopColor="#2C1358"/></linearGradient>
        </defs>
        {kind === "drone" && <g stroke={`url(#metal-${kind})`} strokeWidth="10" strokeLinecap="round" fill="none">
          <path d="M119 82 56 41M121 82l63-41M119 91 55 131M121 91l65 40"/>
          <ellipse cx="47" cy="36" rx="26" ry="8" strokeWidth="5"/><ellipse cx="193" cy="36" rx="26" ry="8" strokeWidth="5"/><ellipse cx="46" cy="137" rx="26" ry="8" strokeWidth="5"/><ellipse cx="194" cy="137" rx="26" ry="8" strokeWidth="5"/>
          <path d="m95 76 24-15 26 17-3 20-24 12-25-15z" fill={`url(#violet-${kind})`} strokeWidth="3"/>
          <path d="m112 109 8 0 0 15-8 0z" fill="#171329" strokeWidth="2"/>
        </g>}
        {kind === "battery" && <g>
          <rect x="49" y="50" width="142" height="82" rx="13" fill={`url(#metal-${kind})`}/><rect x="59" y="60" width="122" height="62" rx="8" fill="#2C1358"/>
          <path d="M191 75h9v31h-9" fill="#8B829A"/><path d="M80 81h37v14H80zM127 81h37v14h-37z" fill="#9B60ED" opacity=".9"/>
          <path d="M80 104h83" stroke="#B199E8" strokeWidth="3" strokeDasharray="3 7"/><path d="M113 50V38h14v12" fill="#7D748E"/>
        </g>}
        {kind === "motor" && <g>
          <path d="M87 46h66l13 20v55l-13 12H87l-13-12V66z" fill={`url(#metal-${kind})`}/><circle cx="120" cy="88" r="32" fill="#2C1358"/><circle cx="120" cy="88" r="20" fill={`url(#violet-${kind})`}/><circle cx="120" cy="88" r="7" fill="#E7E1F0"/>
          <path d="M107 45V28h26v17" fill="#81798F"/><path d="M100 133v12m40-12v12" stroke="#5C10E1" strokeWidth="4" strokeLinecap="round"/>
        </g>}
        {kind === "charger" && <g>
          <rect x="57" y="42" width="126" height="88" rx="18" fill={`url(#metal-${kind})`}/><rect x="72" y="54" width="96" height="40" rx="8" fill="#171329"/><rect x="82" y="63" width="49" height="21" rx="4" fill="#B199E8"/><path d="M91 74h28" stroke="#2C1358" strokeWidth="3"/><circle cx="148" cy="74" r="7" fill="#9B60ED"/>
          <circle cx="92" cy="111" r="5" fill="#B199E8"/><circle cx="111" cy="111" r="5" fill="#B199E8"/><circle cx="130" cy="111" r="5" fill="#B199E8"/><path d="M183 68h16v38h-16" fill="none" stroke="#6B6678" strokeWidth="4"/>
        </g>}
        {kind === "module" && <g>
          <path d="m77 47 84 0 26 26v54H53V71z" fill={`url(#metal-${kind})`}/><rect x="77" y="67" width="86" height="39" rx="7" fill="#2C1358"/>
          <circle cx="94" cy="86" r="8" fill="#9B60ED"/><circle cx="120" cy="86" r="8" fill="#B199E8"/><circle cx="146" cy="86" r="8" fill="#9B60ED"/>
          <path d="M70 119h100" stroke="#B199E8" strokeWidth="3" strokeDasharray="7 5"/><path d="M75 47V34m90 13V34" stroke="#81798F" strokeWidth="5"/>
        </g>}
        {kind === "toy" && <g>
          <path d="M72 103h94l13 19H60z" fill={`url(#violet-${kind})`}/><path d="m88 101 13-30h40l18 30" fill="#39324F"/><circle cx="85" cy="126" r="13" fill="#171329"/><circle cx="159" cy="126" r="13" fill="#171329"/><circle cx="85" cy="126" r="5" fill="#B199E8"/><circle cx="159" cy="126" r="5" fill="#B199E8"/>
          <path d="M119 70V52m-16 19h32" stroke="#9B60ED" strokeWidth="5" strokeLinecap="round"/><circle cx="119" cy="50" r="8" fill="#B199E8"/>
        </g>}
      </svg>
      <span className="art-caption">ZEPTRON / FIELD TESTED</span>
    </div>
  );
}

export function Storefront() {
  const [activeCategory, setActiveCategory] = useState("All gear");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [wishlist, setWishlist] = useState<number[]>([]);
  const [cart, setCart] = useState<Record<number, number>>({});
  const [notice, setNotice] = useState("");
  const [dealTab, setDealTab] = useState<"today" | "week">("today");
  const [sortBy, setSortBy] = useState("popular");
  const [seconds, setSeconds] = useState(5 * 3600 + 42 * 60 + 19);
  const [cartOpen, setCartOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteSent, setQuoteSent] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((s) => (s <= 0 ? 24 * 3600 : s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2800);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const filtered = useMemo(() => {
    const matchingProducts = products.filter((product) => {
      const matchesCategory = activeCategory === "All gear" || activeCategory === "Life's Deals"
        ? activeCategory !== "Life's Deals" || !!product.original
        : product.category === activeCategory;
      return matchesCategory && `${product.name} ${product.category}`.toLowerCase().includes(query.trim().toLowerCase());
    });
    if (sortBy === "rating") return [...matchingProducts].sort((a, b) => b.rating - a.rating);
    if (sortBy === "price-asc") return [...matchingProducts].sort((a, b) => a.price - b.price);
    if (sortBy === "price-desc") return [...matchingProducts].sort((a, b) => b.price - a.price);
    return matchingProducts;
  }, [activeCategory, query, sortBy]);
  const suggestions = useMemo(() => query.trim() ? products.filter((p) => p.name.toLowerCase().includes(query.toLowerCase())).slice(0, 4) : [], [query]);
  const cartCount = Object.values(cart).reduce((sum, count) => sum + count, 0);
  const cartTotal = products.reduce((sum, product) => sum + product.price * (cart[product.id] || 0), 0);
  const featuredDeals = products.filter((product) => product.deal === dealTab);
  const time = `${String(Math.floor(seconds / 3600)).padStart(2, "0")}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  function addToCart(product: Product) {
    setCart((current) => ({ ...current, [product.id]: (current[product.id] || 0) + 1 }));
    setNotice("Boom! Added to your cart.");
  }
  function toggleWishlist(id: number) {
    const selected = wishlist.includes(id);
    setWishlist((current) => selected ? current.filter((item) => item !== id) : [...current, id]);
    setNotice(selected ? "Removed from your wishlist." : "Saved to your wishlist.");
  }
  function chooseCategory(category: string) {
    setActiveCategory(category);
    setMobileMenu(false);
    document.getElementById("catalogue")?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div className="zeptron-store">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&display=swap');
        .zeptron-store{--midnight:#0C0721;--plum:#2C1358;--violet:#5C10E1;--lav:#9B60ED;--soft:#B199E8;--mist:#F7F5FC;--border:#E7E1F0;--ink:#171329;--muted:#6B6678;background:#fff;color:var(--ink);font-family:'DM Sans',sans-serif;min-height:100dvh;overflow-x:hidden}
        .zeptron-store *{box-sizing:border-box}.zeptron-store button,.zeptron-store input,.zeptron-store select,.zeptron-store textarea{font:inherit}.zeptron-store button{cursor:pointer}
        .z-container{width:min(1192px,calc(100% - 56px));margin:0 auto}.z-topline{height:32px;background:#0C0721;color:#e5dcf8;display:flex;align-items:center;justify-content:center;font-size:11px;letter-spacing:.03em;gap:8px}.z-topline strong{color:#fff;font-weight:600}
        .z-header{height:76px;border-bottom:1px solid #eee9f4;background:rgba(255,255,255,.96);position:sticky;top:0;z-index:30;backdrop-filter:blur(14px)}.z-header-inner{width:min(1192px,calc(100% - 56px));height:100%;margin:auto;display:flex;align-items:center;gap:35px}
        .z-logo{width:111px;height:56px;display:flex;align-items:center;overflow:hidden;flex:none}.z-logo img{width:108px;height:82px;object-fit:cover;object-position:center 56%;mix-blend-mode:multiply}
        .z-main-nav{display:flex;align-items:center;gap:23px;white-space:nowrap}.z-main-nav button{border:0;background:transparent;color:#504b5e;font-size:12px;font-weight:600;padding:10px 0;transition:color .2s}.z-main-nav button:hover,.z-main-nav button.active{color:var(--violet)}
        .z-search-wrap{position:relative;flex:1;max-width:360px;margin-left:auto}.z-search{height:42px;border-radius:10px;border:1px solid var(--border);background:#faf9fc;display:flex;align-items:center;gap:10px;padding:0 13px;color:#817a8e}.z-search:focus-within{border-color:#a67ce9;box-shadow:0 0 0 3px #9b60ed1a}.z-search input{border:0;outline:none;background:transparent;width:100%;min-width:0;color:var(--ink);font-size:12px}.z-search input::placeholder{color:#8c8699}
        .z-suggestions{position:absolute;top:48px;left:0;right:0;background:#fff;border:1px solid var(--border);border-radius:12px;padding:7px;box-shadow:0 18px 40px #22103b1b;z-index:50}.z-suggestion{width:100%;display:flex;align-items:center;justify-content:space-between;text-align:left;padding:11px 10px;border:0;background:#fff;border-radius:8px;font-size:12px;color:var(--ink)}.z-suggestion:hover{background:var(--mist)}.z-suggestion small{color:var(--muted)}
        .z-header-actions{display:flex;align-items:center;gap:7px}.z-icon-btn{width:42px;height:42px;border:0;background:transparent;color:#39334b;display:grid;place-items:center;border-radius:12px;position:relative}.z-icon-btn:hover{background:var(--mist);color:var(--violet)}.z-cart-bubble{position:absolute;top:3px;right:1px;border-radius:20px;background:var(--violet);color:#fff;min-width:17px;height:17px;padding:0 4px;font-size:10px;display:grid;place-items:center}
        .z-mobile-trigger{display:none}
        .z-hero{position:relative;isolation:isolate;overflow:hidden;background:linear-gradient(108deg,#0C0721 0%,#241044 51%,#3B176E 100%);color:white;min-height:430px}.z-hero:before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#0c0721 0%,rgba(12,7,33,.95) 34%,rgba(24,10,48,.24) 75%,rgba(24,10,48,.1)),url('/__mockup/images/zeptron-hero.jpg') right center/auto 100% no-repeat}.z-hero:after{content:"";position:absolute;z-index:-1;right:-100px;top:-180px;width:480px;height:480px;border:1px solid #b199e82e;border-radius:50%;box-shadow:0 0 0 32px #b199e810,0 0 0 70px #b199e808}
        .z-hero-content{width:min(1192px,calc(100% - 56px));margin:auto;padding:58px 0 55px;position:relative}.z-kicker{font-size:10px;letter-spacing:.18em;text-transform:uppercase;color:#c7b3ee;font-weight:700;display:flex;align-items:center;gap:9px}.z-kicker:before{content:"";width:22px;height:1px;background:#9B60ED}.z-hero h1{font-family:'Space Grotesk',sans-serif;font-size:clamp(40px,5vw,62px);letter-spacing:-.06em;line-height:1.04;max-width:520px;margin:20px 0 15px;font-weight:600}.z-hero h1 em{color:#c4a5ff;font-style:normal}.z-hero p{max-width:405px;font-size:14px;line-height:1.7;color:#d3cde0;margin:0}.z-hero-ctas{display:flex;gap:12px;align-items:center;margin-top:25px}.z-btn{min-height:46px;border:0;border-radius:10px;padding:0 19px;display:inline-flex;align-items:center;justify-content:center;gap:9px;font-size:12px;font-weight:700;transition:transform .2s,background .2s,box-shadow .2s}.z-btn:hover{transform:translateY(-2px)}.z-btn-primary{background:var(--violet);color:white;box-shadow:0 8px 20px #5c10e13d}.z-btn-primary:hover{background:#6a24e9;box-shadow:0 10px 25px #5c10e14d}.z-btn-ghost{border:1px solid #ffffff54;color:#fff;background:#ffffff0b}.z-hero-trust{display:flex;gap:22px;margin-top:27px;color:#dad3e8;font-size:10px}.z-hero-trust span{display:flex;gap:6px;align-items:center}.z-hero-trust svg{color:#c4a5ff}
        .z-cats{background:#fff;border-bottom:1px solid #f0ecf5}.z-cat-row{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:79px}.z-cat{display:flex;align-items:center;gap:8px;border:0;background:transparent;color:#615b70;font-size:11px;font-weight:600;padding:12px 10px;border-radius:10px;white-space:nowrap;transition:all .2s}.z-cat:hover,.z-cat.active{color:var(--violet);background:#f7f3ff}.z-cat-mark{width:27px;height:27px;border-radius:8px;background:#f2edfb;color:#6834bd;display:grid;place-items:center}
        .z-section{padding:58px 0}.z-section-mist{background:var(--mist)}.z-section-head{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:24px;gap:20px}.z-eyebrow{color:var(--violet);font-size:10px;text-transform:uppercase;letter-spacing:.15em;font-weight:700;margin-bottom:9px}.z-section-head h2{font:600 29px/1.1 'Space Grotesk',sans-serif;letter-spacing:-.04em;margin:0;color:var(--ink)}.z-section-head p{font-size:12px;color:var(--muted);margin:8px 0 0}.z-text-link{border:0;background:transparent;color:var(--violet);font-size:12px;font-weight:700;display:flex;align-items:center;gap:7px;padding:10px 0;white-space:nowrap}.z-text-link:hover{gap:11px}
        .z-deal-panel{display:grid;grid-template-columns:290px 1fr;background:#fff;border:1px solid var(--border);border-radius:16px;overflow:hidden;box-shadow:0 10px 32px #30164b0a}.z-deal-side{background:linear-gradient(145deg,#2c1358,#130b2c);color:#fff;padding:25px 24px;position:relative;overflow:hidden}.z-deal-side:after{content:"";position:absolute;right:-90px;bottom:-102px;width:210px;height:210px;border:1px solid #b199e84d;border-radius:50%;box-shadow:0 0 0 25px #b199e815,0 0 0 55px #b199e80b}.z-deal-label{font-size:10px;letter-spacing:.15em;text-transform:uppercase;color:#cab8eb;font-weight:700}.z-deal-side h3{font:600 27px/1.12 'Space Grotesk',sans-serif;letter-spacing:-.04em;margin:14px 0 10px}.z-deal-side p{color:#cec5dc;font-size:11px;line-height:1.6;margin:0;max-width:205px}.z-countdown{display:flex;align-items:center;gap:7px;margin-top:24px;position:relative;z-index:1}.z-clock{display:flex;gap:4px}.z-clock b{background:#ffffff16;border:1px solid #ffffff20;border-radius:5px;padding:7px 6px;font:600 12px 'Space Grotesk',sans-serif;letter-spacing:.06em}.z-countdown small{font-size:9px;color:#d3cbe1}.z-deal-main{padding:18px 20px 20px}.z-tabs{display:flex;gap:8px;border-bottom:1px solid #eee9f4;margin-bottom:13px}.z-tab{background:none;border:0;color:#797286;font-size:11px;font-weight:700;padding:0 10px 12px;position:relative}.z-tab.active{color:var(--violet)}.z-tab.active:after{content:"";position:absolute;height:2px;background:var(--violet);left:9px;right:9px;bottom:-1px;border-radius:3px}.z-deal-products{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.z-deal-mini{display:flex;align-items:center;gap:11px;min-width:0;padding:5px 3px}.z-mini-art{height:67px;width:76px;flex:none;border-radius:10px;overflow:hidden}.z-mini-art .product-art{height:100%;padding:7px}.z-mini-art .art-caption{display:none}.z-mini-art .art-svg{width:100%;height:100%}.z-mini-copy{min-width:0}.z-mini-copy strong{font-size:11px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.z-mini-copy b{font:700 13px 'Space Grotesk',sans-serif;display:block;margin-top:6px}.z-mini-copy del{font:400 10px 'DM Sans',sans-serif;color:#9c96a8;margin-left:4px}
        .z-catalog-tools{display:flex;align-items:center;gap:12px;margin:-4px 0 20px}.z-filter-info{font-size:11px;color:var(--muted);margin-right:auto}.z-filter-button{border:1px solid var(--border);background:#fff;border-radius:9px;height:38px;padding:0 12px;display:flex;align-items:center;gap:7px;font-size:11px;color:#504b5e}.z-sort{border:1px solid var(--border);background:#fff;border-radius:9px;height:38px;padding:0 10px;color:#504b5e;font-size:11px}
        .z-product-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:15px}.z-product-card{border:1px solid var(--border);background:#fff;border-radius:14px;overflow:hidden;transition:transform .24s,box-shadow .24s,border-color .24s;min-width:0}.z-product-card:hover{transform:translateY(-4px);box-shadow:0 14px 30px #28133b12;border-color:#d2c2ed}.z-product-visual{height:186px;position:relative;overflow:hidden}.z-product-art-wrap{height:100%;padding:12px}.product-art{width:100%;height:100%;border-radius:9px;display:grid;place-items:center;position:relative;overflow:hidden}.art-svg{height:100%;width:90%;max-width:240px;filter:drop-shadow(0 8px 8px #2918461c)}.art-caption{position:absolute;left:10px;bottom:8px;color:#7e738f;font:600 7px 'Space Grotesk',sans-serif;letter-spacing:.12em}.z-badge{position:absolute;top:12px;left:12px;background:#fff;border:1px solid #ece6f3;border-radius:6px;padding:5px 7px;color:#514767;font-size:9px;font-weight:700;box-shadow:0 2px 6px #20103608}.z-badge.deal{background:#f1e8ff;border-color:#e5d6fa;color:#5c10e1}.z-heart{position:absolute;top:9px;right:9px;width:34px;height:34px;border:1px solid #e9e4ef;background:#ffffffed;border-radius:50%;display:grid;place-items:center;color:#6c6577;transition:all .2s}.z-heart:hover,.z-heart.saved{color:var(--violet);background:#f3edff;border-color:#d8c5f5}.z-product-info{padding:13px 14px 14px}.z-category-label{color:#8c8497;text-transform:uppercase;letter-spacing:.1em;font-size:8px;font-weight:700}.z-product-title{font:600 13px/1.35 'Space Grotesk',sans-serif;margin:5px 0 7px;min-height:35px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.z-rating{display:flex;align-items:center;gap:4px;font-size:10px;color:#40384e}.z-rating svg{color:#f2a73c;fill:#f2a73c}.z-rating span{color:#948d9d}.z-shipping{display:flex;align-items:center;gap:5px;color:#666075;font-size:9px;margin-top:9px}.z-shipping svg{color:#7a55bd}.z-card-foot{border-top:1px solid #f0edf4;margin-top:11px;padding-top:11px;display:flex;justify-content:space-between;align-items:center;gap:7px}.z-price{font:700 16px 'Space Grotesk',sans-serif;white-space:nowrap}.z-price del{display:block;color:#a19aa9;font:400 9px 'DM Sans',sans-serif;margin-top:2px}.z-add{height:34px;width:36px;border:0;border-radius:9px;background:var(--violet);color:white;display:grid;place-items:center;transition:background .2s,transform .2s;flex:none}.z-add:hover{background:#4010a5;transform:scale(1.04)}.z-empty{grid-column:1/-1;text-align:center;background:#fff;border:1px dashed #d9cde9;border-radius:14px;padding:36px;color:var(--muted)}.z-empty strong{display:block;color:var(--ink);font:600 16px 'Space Grotesk',sans-serif;margin:9px}
        .z-build-banner{border-radius:18px;background:linear-gradient(105deg,#eee7fb,#f7f5fc 63%,#efe8f9);border:1px solid #e5ddf0;position:relative;overflow:hidden;display:grid;grid-template-columns:1.15fr .85fr;align-items:center;padding:30px 40px;min-height:210px}.z-build-banner:after{content:"";position:absolute;width:320px;height:320px;border-radius:50%;border:1px solid #7c4bd01e;right:20%;top:-200px;box-shadow:0 0 0 28px #7c4bd009,0 0 0 67px #7c4bd006}.z-build-text{position:relative;z-index:1}.z-build-text h2{font:600 27px/1.12 'Space Grotesk',sans-serif;letter-spacing:-.04em;margin:0 0 10px;max-width:430px}.z-build-text p{color:var(--muted);font-size:12px;line-height:1.6;max-width:430px;margin:0 0 18px}.z-build-aside{justify-self:end;position:relative;z-index:1;display:flex;align-items:center;gap:15px;max-width:260px;color:#514767;font-size:11px;line-height:1.5}.z-build-icon{width:52px;height:52px;border-radius:16px;background:var(--plum);color:#d6c4fa;display:grid;place-items:center;flex:none}
        .z-footer{background:var(--midnight);color:#fff;padding:42px 0 20px}.z-footer-top{display:grid;grid-template-columns:1.5fr 1fr 1fr 1fr;gap:35px;padding-bottom:31px;border-bottom:1px solid #ffffff1d}.z-footer-brand{max-width:260px}.z-footer-logo{height:48px;width:100px;overflow:hidden;display:block;margin-bottom:12px}.z-footer-logo img{width:100px;height:76px;object-fit:cover;object-position:center 56%;filter:brightness(0) invert(1)}.z-footer-brand p{font-size:11px;line-height:1.7;color:#c5bdd4;margin:0}.z-footer h4{font:600 11px 'Space Grotesk',sans-serif;margin:5px 0 13px;color:#fff}.z-footer-col{display:flex;flex-direction:column;gap:10px}.z-footer-col button{padding:0;text-align:left;border:0;background:transparent;color:#c5bdd4;font-size:10px}.z-footer-col button:hover{color:#c4a5ff}.z-footer-bottom{display:flex;justify-content:space-between;align-items:center;padding-top:17px;font-size:9px;color:#a79eb8}.z-footer-assure{display:flex;gap:18px}.z-footer-assure span{display:flex;align-items:center;gap:5px}
        .z-toast{position:fixed;bottom:22px;left:50%;transform:translate(-50%,20px);opacity:0;pointer-events:none;z-index:80;background:#20103b;color:#fff;border-radius:11px;padding:13px 18px;box-shadow:0 12px 30px #1006233d;font-size:12px;display:flex;align-items:center;gap:9px;transition:opacity .2s,transform .2s}.z-toast.show{opacity:1;transform:translate(-50%,0)}.z-toast svg{color:#c8a8ff}
        .z-overlay{position:fixed;inset:0;background:#0c07218a;z-index:70;display:flex;justify-content:flex-end}.z-drawer{height:100%;width:min(430px,100%);background:#fff;padding:25px;box-shadow:-20px 0 50px #10062325;display:flex;flex-direction:column}.z-drawer-head{display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--border);padding-bottom:18px}.z-drawer-head h2{font:600 22px 'Space Grotesk',sans-serif;margin:0}.z-close{border:0;background:#f4f1f8;border-radius:10px;height:40px;width:40px;display:grid;place-items:center;color:var(--ink)}.z-cart-items{padding:12px 0;overflow:auto;flex:1}.z-cart-row{display:grid;grid-template-columns:62px 1fr auto;gap:12px;align-items:center;padding:13px 0;border-bottom:1px solid #f0edf4}.z-cart-row .z-mini-art{width:62px;height:59px}.z-cart-row strong{font:600 12px/1.3 'Space Grotesk',sans-serif;display:block}.z-cart-row small{color:var(--muted);font-size:10px;display:block;margin-top:4px}.z-quantity{display:flex;align-items:center;gap:7px;margin-top:8px}.z-quantity button{width:27px;height:27px;border:1px solid var(--border);background:#fff;border-radius:7px;display:grid;place-items:center;color:#4d455e}.z-quantity span{font-size:11px;min-width:12px;text-align:center}.z-cart-row b{font:700 12px 'Space Grotesk',sans-serif}.z-cart-empty{margin:auto;text-align:center;color:var(--muted);max-width:260px}.z-cart-empty svg{color:#a487d8}.z-cart-empty h3{font:600 17px 'Space Grotesk',sans-serif;color:var(--ink);margin:14px 0 8px}.z-cart-empty p{font-size:12px;line-height:1.6}.z-cart-total{border-top:1px solid var(--border);padding-top:17px}.z-total-line{display:flex;justify-content:space-between;font-size:13px;font-weight:700;margin-bottom:15px}
        .z-modal-wrap{position:fixed;inset:0;background:#0c07218e;z-index:75;display:grid;place-items:center;padding:18px}.z-modal{background:#fff;width:min(520px,100%);border-radius:17px;box-shadow:0 24px 80px #0c072155;padding:26px}.z-modal-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.z-modal h2{font:600 24px 'Space Grotesk',sans-serif;margin:0 0 7px;letter-spacing:-.03em}.z-modal p{color:var(--muted);font-size:12px;line-height:1.6;margin:0 0 20px}.z-form-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}.z-form-field{display:flex;flex-direction:column;gap:6px}.z-form-field.full{grid-column:1/-1}.z-form-field label{font-size:10px;font-weight:700;color:#4d455e}.z-form-field input,.z-form-field select,.z-form-field textarea{width:100%;border:1px solid var(--border);border-radius:9px;padding:11px 12px;outline:none;font-size:12px;color:var(--ink);background:#fff}.z-form-field textarea{resize:vertical;min-height:80px}.z-form-field input:focus,.z-form-field textarea:focus,.z-form-field select:focus{border-color:#9b60ed;box-shadow:0 0 0 3px #9b60ed19}.z-quote-success{text-align:center;padding:22px 10px}.z-quote-success .z-success-icon{width:55px;height:55px;border-radius:50%;background:#f2ecfb;color:var(--violet);display:grid;place-items:center;margin:0 auto 15px}.z-quote-success h2{margin-bottom:8px}
        @media(max-width:1100px){.z-header-inner{gap:19px}.z-main-nav{gap:13px}.z-main-nav button{font-size:11px}.z-search-wrap{max-width:300px}.z-product-grid{grid-template-columns:repeat(3,minmax(0,1fr))}.z-cat-row{overflow-x:auto;justify-content:flex-start}.z-cat-row::-webkit-scrollbar{display:none}}
        @media(max-width:820px){.z-container,.z-header-inner,.z-hero-content{width:min(100% - 36px,680px)}.z-header{height:68px}.z-header-inner{gap:10px}.z-logo{width:82px;height:50px}.z-logo img{width:86px;height:68px}.z-main-nav{display:none}.z-mobile-trigger{display:grid}.z-search-wrap{max-width:none;margin-left:0}.z-search{height:40px}.z-account{display:none}.z-mobile-nav{position:absolute;left:0;right:0;top:68px;background:#fff;border-bottom:1px solid var(--border);padding:8px 18px 15px;display:grid;grid-template-columns:1fr 1fr;gap:5px;box-shadow:0 12px 18px #1b0e3210}.z-mobile-nav button{text-align:left;border:0;background:#fff;border-radius:8px;padding:12px;font-size:12px;color:#514767}.z-mobile-nav button:hover{background:var(--mist);color:var(--violet)}.z-hero{min-height:390px}.z-hero:before{background:linear-gradient(90deg,#0c0721 0%,rgba(12,7,33,.96) 39%,rgba(24,10,48,.55) 100%),url('/__mockup/images/zeptron-hero.jpg') 60% center/auto 100% no-repeat}.z-hero-content{padding:47px 0}.z-hero h1{max-width:460px}.z-cat-row{min-height:66px}.z-cat{padding:8px 9px}.z-deal-panel{grid-template-columns:230px 1fr}.z-deal-side{padding:22px 19px}.z-deal-side h3{font-size:24px}.z-deal-products{grid-template-columns:1fr 1fr}.z-deal-mini:nth-child(3){display:none}.z-product-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.z-section{padding:46px 0}.z-footer-top{grid-template-columns:1.2fr 1fr 1fr;gap:25px}.z-footer-top>div:last-child{display:none}}
        @media(max-width:560px){.z-topline{height:30px;font-size:9px}.z-container,.z-header-inner,.z-hero-content{width:calc(100% - 32px)}.z-header-inner{gap:7px}.z-logo{width:62px}.z-logo img{width:72px;height:62px}.z-search-wrap{flex:1}.z-search{padding:0 10px;gap:7px}.z-search input{font-size:11px}.z-search input::placeholder{font-size:10px}.z-header-actions{gap:0}.z-icon-btn{width:39px;height:42px}. .z-cart-button{width:39px}.z-hero{min-height:440px}.z-hero:before{background:linear-gradient(90deg,#0c0721 0%,rgba(12,7,33,.91) 55%,rgba(24,10,48,.52) 100%),url('/__mockup/images/zeptron-hero.jpg') 65% center/auto 82% no-repeat}.z-hero-content{padding:45px 0 34px}.z-hero h1{font-size:43px;max-width:340px;margin-top:17px}.z-hero p{font-size:12px;max-width:290px}.z-hero-ctas{margin-top:22px;gap:9px}.z-btn{min-height:44px;padding:0 14px;font-size:11px}.z-hero-trust{gap:10px;flex-wrap:wrap;font-size:9px;margin-top:23px}.z-cat-row{width:100%;padding:0 9px;gap:2px}.z-cat{font-size:10px;padding:8px 9px;gap:6px}.z-cat-mark{width:23px;height:23px}.z-section{padding:38px 0}.z-section-head{align-items:flex-start;margin-bottom:19px}.z-section-head h2{font-size:25px}.z-section-head p{font-size:11px}.z-section-head .z-text-link{font-size:10px;padding-top:21px}.z-deal-panel{grid-template-columns:1fr}.z-deal-side{padding:19px 20px;min-height:0;display:grid;grid-template-columns:1fr auto;align-items:center}.z-deal-side h3{font-size:22px;margin:9px 0 5px}.z-deal-side p{display:none}.z-countdown{margin:0;grid-row:1/3;grid-column:2}.z-deal-main{padding:14px 12px}.z-deal-products{gap:7px}.z-deal-mini{gap:8px}.z-mini-art{width:59px;height:56px}.z-mini-copy strong{font-size:10px}.z-mini-copy b{font-size:12px}.z-catalog-tools{flex-wrap:wrap;margin-bottom:16px;gap:8px}.z-filter-info{width:100%;margin-bottom:1px}.z-filter-button,.z-sort{height:36px}.z-product-grid{gap:10px}.z-product-visual{height:144px}.z-product-art-wrap{padding:8px}.z-badge{top:8px;left:8px;padding:4px 5px;font-size:8px}.z-heart{top:7px;right:7px;width:30px;height:30px}.z-product-info{padding:11px 10px 11px}.z-product-title{font-size:11px;min-height:31px}.z-rating{font-size:9px}.z-shipping{font-size:8px}.z-card-foot{margin-top:9px;padding-top:9px}.z-price{font-size:14px}.z-add{height:33px;width:34px}.z-build-banner{grid-template-columns:1fr;padding:24px 21px;gap:17px}.z-build-text h2{font-size:24px}.z-build-text p{font-size:11px}.z-build-aside{justify-self:start;max-width:100%;font-size:10px}.z-footer{padding:32px 0 18px}.z-footer-top{grid-template-columns:1fr 1fr;gap:22px}.z-footer-brand{grid-column:1/-1}.z-footer-top>div:last-child{display:flex}.z-footer-bottom{align-items:flex-start;gap:10px;flex-direction:column}.z-footer-assure{gap:12px}.z-modal{padding:21px}.z-form-grid{grid-template-columns:1fr}.z-form-field.full{grid-column:auto}}
        @media(prefers-reduced-motion:reduce){.zeptron-store *{scroll-behavior:auto!important;transition:none!important}}
        .zeptron-store .z-hero-ctas .z-btn{white-space:nowrap}
        @media(max-width:560px){.zeptron-store .z-hero-ctas{flex-direction:column;align-items:stretch;max-width:300px}.zeptron-store .z-hero-ctas .z-btn{width:100%}}
        .zeptron-store .z-icon-btn{width:44px;height:44px}.zeptron-store .z-search{height:44px}.zeptron-store .z-cat{min-height:44px}.zeptron-store .z-tab{min-height:44px}.zeptron-store .z-heart{width:44px;height:44px}.zeptron-store .z-add{width:44px;height:44px}.zeptron-store .z-close{width:44px;height:44px}.zeptron-store .z-quantity button{width:44px;height:44px}.zeptron-store .z-filter-button,.zeptron-store .z-sort{height:44px}.zeptron-store .z-modal{max-height:calc(100dvh - 36px);overflow-y:auto}
      `}</style>
      <div className="z-topline"><Truck size={13} /><span>Dispatch from India · Delivery options at checkout</span></div>
      <header className="z-header">
        <div className="z-header-inner">
          <button className="z-icon-btn z-mobile-trigger" aria-label="Open categories" onClick={() => setMobileMenu((open) => !open)}><Menu size={19} /></button>
          <a className="z-logo" href="#top" aria-label="Zeptron home"><img src="/__mockup/images/zeptron-logo.webp" alt="Zeptron" /></a>
          <nav className="z-main-nav" aria-label="Main categories">
            {categories.slice(1, 6).map((category) => <button key={category} className={activeCategory === category ? "active" : ""} onClick={() => chooseCategory(category)}>{category}</button>)}
          </nav>
          <div className="z-search-wrap">
            <label className="z-search"><Search size={16} /><input aria-label="Search products" placeholder="What are we hunting for today?" value={query} onFocus={() => setSearchOpen(true)} onChange={(event) => { setQuery(event.target.value); setSearchOpen(true); }} onKeyDown={(event) => { if (event.key === "Enter") { setSearchOpen(false); document.getElementById("catalogue")?.scrollIntoView({ behavior: "smooth" }); } if (event.key === "Escape") setSearchOpen(false); }} /><button aria-label="Clear search" type="button" onClick={() => { setQuery(""); setSearchOpen(false); }} style={{ border: 0, background: "transparent", color: "#8c8699", padding: 0, display: query ? "grid" : "none" }}><X size={14} /></button></label>
            {searchOpen && suggestions.length > 0 && <div className="z-suggestions" role="listbox">{suggestions.map((product) => <button className="z-suggestion" key={product.id} onClick={() => { setQuery(product.name); setSearchOpen(false); setActiveCategory("All gear"); document.getElementById("catalogue")?.scrollIntoView({ behavior: "smooth" }); }}><span>{product.name}</span><small>{money(product.price)}</small></button>)}</div>}
          </div>
          <div className="z-header-actions">
            <button className="z-icon-btn z-account" aria-label="Account information" onClick={() => setNotice("Your Zeptron account is ready to explore.")}><UserRound size={19} /></button>
            <button className="z-icon-btn z-cart-button" aria-label={`Shopping cart, ${cartCount} items`} onClick={() => setCartOpen(true)}><ShoppingCart size={19} />{cartCount > 0 && <span className="z-cart-bubble">{cartCount}</span>}</button>
          </div>
        </div>
        {mobileMenu && <nav className="z-mobile-nav" aria-label="Mobile categories">{categories.map((category) => <button key={category} onClick={() => chooseCategory(category)}>{category}</button>)}<button onClick={() => { setMobileMenu(false); setNotice("Your Zeptron account is ready to explore."); }}>Account / Sign in</button></nav>}
      </header>
      <main id="top">
        <section className="z-hero">
          <div className="z-hero-content">
            <div className="z-kicker"><Sparkles size={13} /> Built for the curious</div>
            <h1>Make your next<br />idea <em>take flight.</em></h1>
            <p>Parts for the things you dream up, tune, rebuild and send into the sky. Find your next favourite project right here.</p>
            <div className="z-hero-ctas"><button className="z-btn z-btn-primary" onClick={() => chooseCategory("Drones")}>Explore drones <ArrowRight size={15} /></button><button className="z-btn z-btn-ghost" onClick={() => setQuoteOpen(true)}>Build something custom</button></div>
            <div className="z-hero-trust"><span><ShieldCheck size={14} /> Genuine components</span><span><PackageCheck size={14} /> Carefully packed</span><span><Truck size={14} /> India-wide delivery</span></div>
          </div>
        </section>
        <section className="z-cats" aria-label="Shop by category"><div className="z-container z-cat-row">
          {categories.map((category, index) => <button key={category} onClick={() => chooseCategory(category)} className={`z-cat ${activeCategory === category ? "active" : ""}`}><span className="z-cat-mark">{index === 0 ? <SlidersHorizontal size={14} /> : index === 1 ? <ArrowDownRight size={15} /> : index === 2 ? <BatteryCharging size={14} /> : index === 6 ? <Sparkles size={14} /> : <Plus size={15} />}</span>{category}</button>)}
        </div></section>
        <section className="z-section z-section-mist">
          <div className="z-container">
            <div className="z-section-head"><div><div className="z-eyebrow">A good time to tinker</div><h2>Deals worth a closer look</h2><p>Short-run prices on gear our builders keep coming back to.</p></div><button className="z-text-link" onClick={() => { setActiveCategory("Life's Deals"); document.getElementById("catalogue")?.scrollIntoView({ behavior: "smooth" }); }}>See all deals <ArrowRight size={14} /></button></div>
            <div className="z-deal-panel">
              <div className="z-deal-side"><div><div className="z-deal-label">The workshop edit</div><h3>{dealTab === "today" ? "Today, in orbit." : "This week's finds."}</h3><p>Fresh picks for your next build. The clock is on.</p></div><div className="z-countdown"><Clock3 size={14} /><div className="z-clock"><b>{time.slice(0, 2)}</b><b>{time.slice(3, 5)}</b><b>{time.slice(6, 8)}</b></div><small>left</small></div></div>
              <div className="z-deal-main"><div className="z-tabs" role="tablist"><button className={`z-tab ${dealTab === "today" ? "active" : ""}`} onClick={() => setDealTab("today")} role="tab" aria-selected={dealTab === "today"}>Today’s deals</button><button className={`z-tab ${dealTab === "week" ? "active" : ""}`} onClick={() => setDealTab("week")} role="tab" aria-selected={dealTab === "week"}>This week</button></div>
                <div className="z-deal-products">{featuredDeals.map((product) => <div className="z-deal-mini" key={product.id}><div className="z-mini-art"><ProductArt kind={product.kind} tint={product.tint} /></div><div className="z-mini-copy"><strong>{product.name}</strong><b>{money(product.price)} {product.original && <del>{money(product.original)}</del>}</b></div></div>)}</div>
              </div>
            </div>
          </div>
        </section>
        <section className="z-section" id="catalogue">
          <div className="z-container">
            <div className="z-section-head"><div><div className="z-eyebrow">Pick your next project</div><h2>{activeCategory === "All gear" ? "Popular with builders" : activeCategory}</h2><p>Well-loved kit, honest specs and friendly help when you need it.</p></div><button className="z-text-link" onClick={() => { setActiveCategory("All gear"); setQuery(""); }}>View all gear <ArrowRight size={14} /></button></div>
            <div className="z-catalog-tools"><span className="z-filter-info">{filtered.length} carefully picked {filtered.length === 1 ? "item" : "items"}{query && <> matching <strong>“{query}”</strong></>}</span><button className="z-filter-button" onClick={() => { setActiveCategory(activeCategory === "All gear" ? "Life's Deals" : "All gear"); }}> <SlidersHorizontal size={14} /> {activeCategory === "Life's Deals" ? "Deals only" : "Quick filters"} <ChevronDown size={13} /></button><select className="z-sort" aria-label="Sort products" value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="popular">Sort: Popular</option><option value="rating">Top rated</option><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option></select></div>
            <div className="z-product-grid">{filtered.length ? filtered.map((product) => <article className="z-product-card" key={product.id}>
              <div className="z-product-visual"><div className="z-product-art-wrap"><ProductArt kind={product.kind} tint={product.tint} /></div>{product.badge && <span className={`z-badge ${product.original ? "deal" : ""}`}>{product.badge}</span>}<button className={`z-heart ${wishlist.includes(product.id) ? "saved" : ""}`} aria-label={wishlist.includes(product.id) ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`} aria-pressed={wishlist.includes(product.id)} onClick={() => toggleWishlist(product.id)}><Heart size={16} fill={wishlist.includes(product.id) ? "currentColor" : "none"} /></button></div>
              <div className="z-product-info"><div className="z-category-label">{product.category}</div><h3 className="z-product-title">{product.name}</h3><div className="z-rating"><Star size={12} /><strong>{product.rating}</strong><span>({product.reviews} reviews)</span></div><div className="z-shipping"><Truck size={12} />{product.shipping}</div><div className="z-card-foot"><div className="z-price">{money(product.price)}{product.original && <del>{money(product.original)} · save {Math.round((1 - product.price / product.original) * 100)}%</del>}</div><button className="z-add" onClick={() => addToCart(product)} aria-label={`Add ${product.name} to cart`}><Plus size={18} /></button></div></div>
            </article>) : <div className="z-empty"><Search size={22} /><strong>No gear found just yet.</strong>Try another search or browse all of our gear.</div>}</div>
          </div>
        </section>
        <section className="z-section z-section-mist" style={{ paddingTop: 0 }}>
          <div className="z-container"><div className="z-build-banner"><div className="z-build-text"><div className="z-eyebrow">For the bigger builds</div><h2>Building for a team, a fleet, or a very specific idea?</h2><p>Tell our tech team what you’re making. We’ll help source the right parts and put together a clear bulk quote — no guesswork, no pressure.</p><button className="z-btn z-btn-primary" onClick={() => { setQuoteOpen(true); setQuoteSent(false); }}>Talk to our build desk <ArrowRight size={15} /></button></div><div className="z-build-aside"><div className="z-build-icon"><BatteryCharging size={25} /></div><span>Bulk pricing, custom kits and compatibility checks from people who know the hardware.</span></div></div></div>
        </section>
      </main>
      <footer className="z-footer"><div className="z-container"><div className="z-footer-top"><div className="z-footer-brand"><span className="z-footer-logo"><img src="/__mockup/images/zeptron-logo.webp" alt="Zeptron" /></span><p>For the curious hands and big ideas. Quality electronics and technical hobbies, selected by people who build.</p></div><div><h4>Shop the workshop</h4><div className="z-footer-col">{categories.slice(1, 5).map((category) => <button key={category} onClick={() => chooseCategory(category)}>{category}</button>)}</div></div><div><h4>Here to help</h4><div className="z-footer-col"><button onClick={() => setNotice("Our team is happy to help you choose compatible parts.")}>Talk to a specialist</button><button onClick={() => setQuoteOpen(true)}>Bulk & custom quotes</button><button onClick={() => setNotice("Orders are carefully packed and dispatched across India.")}>Shipping information</button></div></div><div><h4>Shop with confidence</h4><div className="z-footer-col"><button onClick={() => setNotice("Every component is checked before it leaves our workshop.")}>Genuine components</button><button onClick={() => setNotice("Need a hand? Our builders are just a message away.")}>Builder support</button><button onClick={() => setNotice("Secure payment options are available at checkout.")}>Secure checkout</button></div></div></div><div className="z-footer-bottom"><span>© 2025 Zeptron Technologies · Built for what’s next.</span><div className="z-footer-assure"><span><ShieldCheck size={12} /> Trusted components</span><span><Truck size={12} /> Ships across India</span></div></div></div></footer>
      <div className={`z-toast ${notice ? "show" : ""}`} role="status" aria-live="polite"><Check size={16} />{notice}</div>
      {cartOpen && <div className="z-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) setCartOpen(false); }}><aside className="z-drawer" aria-label="Shopping cart"><div className="z-drawer-head"><h2>Your cart <span style={{ color: "#827a8d", fontSize: 13, fontWeight: 500 }}>({cartCount})</span></h2><button className="z-close" aria-label="Close cart" onClick={() => setCartOpen(false)}><X size={19} /></button></div>{cartCount ? <><div className="z-cart-items">{products.filter((p) => cart[p.id]).map((product) => <div className="z-cart-row" key={product.id}><div className="z-mini-art"><ProductArt kind={product.kind} tint={product.tint} /></div><div><strong>{product.name}</strong><small>{money(product.price)} each</small><div className="z-quantity"><button aria-label="Decrease quantity" onClick={() => setCart((current) => { const next = { ...current }; if (next[product.id] <= 1) delete next[product.id]; else next[product.id]--; return next; })}><Minus size={13} /></button><span>{cart[product.id]}</span><button aria-label="Increase quantity" onClick={() => setCart((current) => ({ ...current, [product.id]: current[product.id] + 1 }))}><Plus size={13} /></button></div></div><b>{money(product.price * cart[product.id])}</b></div>)}</div><div className="z-cart-total"><div className="z-total-line"><span>Subtotal</span><span>{money(cartTotal)}</span></div><button className="z-btn z-btn-primary" style={{ width: "100%" }} onClick={() => setNotice("Your items are saved. Secure checkout is not part of this preview.")}>Continue to checkout <ArrowRight size={15} /></button><div style={{ textAlign: "center", color: "#797286", fontSize: 10, marginTop: 11 }}><ShieldCheck size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />Secure checkout · Shipping calculated next</div></div></> : <div className="z-cart-empty"><ShoppingBag size={33} /><h3>It's a little lonely in here.</h3><p>Let's find something you'll love. The right parts can make a great idea fly.</p><button className="z-btn z-btn-primary" onClick={() => { setCartOpen(false); document.getElementById("catalogue")?.scrollIntoView({ behavior: "smooth" }); }}>Explore the catalogue <ArrowRight size={14} /></button></div>}</aside></div>}
      {quoteOpen && <div className="z-modal-wrap" onMouseDown={(event) => { if (event.target === event.currentTarget) setQuoteOpen(false); }}>
        <section className="z-modal" role="dialog" aria-modal="true" aria-labelledby="quote-title">
          {quoteSent ? <div className="z-quote-success"><div className="z-success-icon"><Check size={25} /></div><h2 id="quote-title">Your build is in good hands.</h2><p>Thanks for sharing the details. Our technical team will review your request and follow up with a tailored quote.</p><button className="z-btn z-btn-primary" onClick={() => setQuoteOpen(false)}>Back to the workshop</button></div> : <>
            <div className="z-modal-head"><div><div className="z-eyebrow">Bulk & custom builds</div><h2 id="quote-title">Let’s spec it together.</h2></div><button className="z-close" aria-label="Close quote form" onClick={() => setQuoteOpen(false)}><X size={18} /></button></div>
            <p>Share a few details and a Zeptron builder will help with compatibility, quantities and a clear quote.</p>
            <form onSubmit={(event) => { event.preventDefault(); setQuoteSent(true); }}>
              <div className="z-form-grid">
                <div className="z-form-field"><label htmlFor="quote-company">Company name</label><input id="quote-company" required placeholder="Company or organisation" /></div>
                <div className="z-form-field"><label htmlFor="quote-contact">Contact person</label><input id="quote-contact" required placeholder="Full name" /></div>
                <div className="z-form-field"><label htmlFor="quote-phone">Phone number</label><input id="quote-phone" type="tel" required placeholder="+91" /></div>
                <div className="z-form-field"><label htmlFor="quote-email">Email address</label><input id="quote-email" type="email" required placeholder="you@example.com" /></div>
                <div className="z-form-field"><label htmlFor="quote-gstin">GSTIN <span style={{ color: "#8c8699", fontWeight: 400 }}>optional</span></label><input id="quote-gstin" maxLength={15} placeholder="15-character GSTIN" /></div>
                <div className="z-form-field"><label htmlFor="quote-quantity">Required quantity</label><select id="quote-quantity" required defaultValue=""><option value="" disabled>Select a range</option><option>5–20 units</option><option>21–100 units</option><option>100+ units</option><option>Custom build / not sure</option></select></div>
                <div className="z-form-field full"><label htmlFor="quote-timeline">Delivery timeline</label><select id="quote-timeline" required defaultValue=""><option value="" disabled>When do you need it?</option><option>Within 2 weeks</option><option>Within 1 month</option><option>Within 3 months</option><option>Flexible / just exploring</option></select></div>
                <div className="z-form-field full"><label htmlFor="quote-details">Project notes</label><textarea id="quote-details" placeholder="Parts, use case, compatibility questions — anything helpful to know." /></div>
              </div>
              <button className="z-btn z-btn-primary" style={{ width: "100%", marginTop: 17 }} type="submit">Request a build quote <ArrowRight size={15} /></button>
              <p style={{ textAlign: "center", margin: "12px 0 0", fontSize: 10 }}>No commitment. Your project details stay with our team.</p>
            </form>
          </>}
        </section>
      </div>}
    </div>
  );
}
