import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePublishedHero } from "../heroContentModel";
import "./Application.css";
import AuthExperience from "../../../../mockup-sandbox/src/components/mockups/zeptron-complete/AuthExperience";
import { storeTagline, StoreDownloadLinks, StoreSocialLinks } from "../../../../mockup-sandbox/src/components/mockups/zeptron-complete/StorefrontBranding";
import HeroComposition from "../../../../mockup-sandbox/src/components/mockups/zeptron-hero-editor/HeroComposition";
import { readAppliedHomeCategories, subscribeHomeCategories, type HomeCategory } from "../../../../mockup-sandbox/src/components/mockups/zeptron-admin/homeCategoriesModel";
import { CUSTOMER_CATEGORY_BLUEPRINT_NAMES } from "../../../../mockup-sandbox/src/components/mockups/zeptron-admin/customerCategoryNames";
import "../CanvasSync.css";
import {
  Activity, ArrowDown, ArrowRight, ArrowUpRight, BadgeCheck, BatteryCharging,
  Bell, Box, CalendarDays, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert,
  Clock3, Cpu, CreditCard, Download, FileText, Heart, Home, Layers3,
  LifeBuoy, LockKeyhole, LogOut, Mail, MapPin, Maximize2, MessageSquareText, Package,
  Phone, Plus, RefreshCw, RotateCcw, Search, Send, Settings, ShieldCheck,
  ShoppingBag, ShoppingCart, SlidersHorizontal, Smartphone, Sparkles, Star,
  Ticket, Truck, UserRound, Users, Wallet, X, Zap, BarChart3, Minimize2,
} from "lucide-react";

type Role = "Customer" | "Business Buyer" | "Owner/Admin" | "Inventory Manager" | "Order Manager" | "Support";
type ProductInfoTab = "details" | "specifications" | "reviews" | "shipping";
type PageKey =
  | "home" | "catalog" | "categories" | "product" | "search" | "cart" | "checkout" | "success"
  | "orders" | "wishlist" | "account" | "auth" | "assistant" | "support" | "contact" | "quotes"
  | "dashboard" | "adminCatalog" | "inventory" | "adminOrders" | "returns"
  | "customers" | "promotions" | "reports" | "staff" | "compliance" | "settings" | "mobile";

type Product = {
  id: number;
  name: string;
  brand: string;
  category: string;
  subcategory?: string;
  modelNumber?: string;
  mpn?: string;
  publishedAt?: string;
  popularityScore?: number;
  basePrice?: number;
  gstRate?: number;
  description?: string;
  price: number;
  original?: number;
  rating: number;
  reviews: number;
  stock: number;
  threshold: number;
  sku: string;
  type: "drone" | "battery" | "motor" | "charger" | "module" | "toy";
  specs: [string, string][];
  bestSeller?: boolean;
  preOrder?: boolean;
};
type ChatMessage = {
  role: "assistant" | "user";
  text: string;
  productIds?: number[];
};
type AccountAddress = {
  id: number;
  recipient: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postalCode: string;
  type: "Home" | "Office" | "Warehouse" | "Other";
  isDefault: boolean;
};
type StoreOrder = {
  id: string;
  customer: string;
  date: string;
  total: number;
  status: string;
  payment: string;
  item: string;
  track: string;
  paymentAttempts?: { method: string; status: string; reference: string; amount: number; at: string }[];
};
type OrderReviewTarget = {
  orderId: string;
  itemKey: string;
  product: Product | null;
  productName: string;
};
type SubmittedOrderReview = OrderReviewTarget & {
  rating: number;
  comment: string;
};
type OrderSupportTicket = {
  id: string;
  orderId: string;
  customer: string;
  email: string;
  issue: string;
  status: "Open" | "Waiting" | "Resolved";
  time: string;
};
type ReplacementRequest = {
  id: string;
  replacementOrderId: string;
  orderId: string;
  customer: string;
  product: string;
  reason: string;
  description: string;
  mediaFiles: string[];
  status: "Request raised" | "Replacement approved" | "Information needed";
  submittedAt: string;
};
type ReplacementDraft = {
  reason: string;
  description: string;
  mediaFiles: string[];
};
type AccountNotificationChannel = "whatsapp" | "email";

function getInitialAccountNotificationChannel(): AccountNotificationChannel {
  if (typeof window === "undefined") return "whatsapp";
  try {
    const saved = window.localStorage.getItem("zeptron:notification-channel");
    return saved === "email" || saved === "whatsapp" ? saved : "whatsapp";
  } catch {
    return "whatsapp";
  }
}

type DiscoverySource = "search" | "category" | "subcategory" | "popular" | "discover" | "browse";
type ProductSort = "relevance" | "popular" | "newest" | "price-asc" | "price-desc" | "rating";
type NumericFilterState = Record<string, { min: number | null; max: number | null }>;

const categories = ["Drones", "Batteries", "Motors", "Power Modules", "Chargers", "Technical Toys", "Life's Deals"];
const initialProducts: Product[] = [
  { id: 1, name: "AeroForge X5 FPV Racing Drone", brand: "AeroForge", category: "Drones", price: 18990, original: 22990, rating: 4.8, reviews: 128, stock: 6, threshold: 8, sku: "AF-X5-01", type: "drone", description: "A 5-inch FPV racing drone setup with a low-latency camera and 6S-compatible power system for freestyle builds.", specs: [["Frame", "5-inch carbon fibre"], ["Camera", "1200TVL low-latency"], ["Motor KV", "1750KV"], ["Battery", "6S LiPo compatible"]], bestSeller: true },
  { id: 2, name: "VoltEdge 4S 1500mAh LiPo Battery", brand: "VoltEdge", category: "Batteries", price: 2490, original: 2990, rating: 4.7, reviews: 86, stock: 34, threshold: 10, sku: "VE-4S-1500", type: "battery", description: "A 4S 1500mAh LiPo pack for compatible RC and FPV builds, with an XT60 connector and 100C discharge rating.", specs: [["Capacity", "1500mAh"], ["Voltage", "14.8V · 4S"], ["Discharge", "100C"], ["Connector", "XT60"]], bestSeller: true },
  { id: 3, name: "TorqueLab 2207 1750KV Brushless Motor", brand: "TorqueLab", category: "Motors", price: 3290, rating: 4.9, reviews: 64, stock: 19, threshold: 6, sku: "TL-2207-1750", type: "motor", description: "A 2207 1750KV brushless motor designed for responsive power in compatible FPV and custom aircraft builds.", specs: [["Motor KV", "1750KV"], ["Stator", "2207"], ["Shaft", "M5"], ["Weight", "31.4g"]] },
  { id: 4, name: "PulsePro 6S Smart Balance Charger", brand: "PulsePro", category: "Chargers", price: 6490, original: 7490, rating: 4.6, reviews: 53, stock: 8, threshold: 8, sku: "PP-6S-01", type: "charger", description: "A smart balance charger for 1–6S packs, supporting AC 100–240V input and up to 200W charge power.", specs: [["Input", "AC 100–240V"], ["Charge power", "200W"], ["Cell count", "1–6S"], ["Modes", "Balance · Storage"]] },
  { id: 5, name: "Nexus 45A 4-in-1 Power Module", brand: "Nexus", category: "Power Modules", price: 4190, rating: 4.8, reviews: 39, stock: 0, threshold: 5, sku: "NX-45A-4IN1", type: "module", description: "A 4-in-1 power module rated for 45A continuous current, with BLHeli_32 firmware for compatible flight builds.", specs: [["Current", "45A continuous"], ["Firmware", "BLHeli_32"], ["Input", "3–6S LiPo"], ["Mount", "30.5 × 30.5mm"]], preOrder: true },
  { id: 6, name: "SkyScout Mini Camera Drone", brand: "SkyScout", category: "Drones", price: 12990, original: 14990, rating: 4.7, reviews: 91, stock: 21, threshold: 6, sku: "SS-MINI-CAM", type: "drone", description: "A compact camera drone with 4K stabilized video, up to 22 minutes of flight time, and a stated 6km range.", specs: [["Flight time", "22 minutes"], ["Camera", "4K stabilized"], ["Weight", "249g"], ["Range", "6km"]], bestSeller: true },
  { id: 7, name: "Circuit Quest Rover Build Kit", brand: "Circuit Quest", category: "Technical Toys", price: 2890, original: 3490, rating: 4.9, reviews: 76, stock: 17, threshold: 5, sku: "CQ-ROVER-01", type: "toy", description: "A beginner-friendly rover build kit with Bluetooth control and an estimated 45–60 minute assembly time.", specs: [["Skill level", "Beginner friendly"], ["Age", "10+"], ["Controller", "Bluetooth"], ["Build time", "45–60 min"]] },
  { id: 8, name: "VoltEdge 6S 2200mAh LiPo Battery", brand: "VoltEdge", category: "Batteries", price: 3790, rating: 4.8, reviews: 47, stock: 3, threshold: 6, sku: "VE-6S-2200", type: "battery", description: "A 6S 2200mAh LiPo pack with a 75C discharge rating and XT60 connector for compatible aircraft builds.", specs: [["Capacity", "2200mAh"], ["Voltage", "22.2V · 6S"], ["Discharge", "75C"], ["Connector", "XT60"]] },
];
const mockCatalogNameVariants: Record<Product["type"], string[]> = {
  drone: ["X6 Freestyle FPV Drone", "X7 Long-Range FPV Drone", "CineScout 3.5-inch Drone", "Mini 4K Camera Drone", "Ranger Survey Drone", "X8 Pro Racing Drone", "Scout Air 2 Camera Drone", "Swift 5-inch FPV Drone"],
  battery: ["4S 1800mAh LiPo Battery", "6S 1300mAh LiPo Battery", "4S 2200mAh LiPo Battery", "6S 1800mAh LiPo Battery", "3S 3000mAh LiPo Battery", "6S 2600mAh LiPo Battery", "4S 1500mAh LiPo Battery", "6S 2200mAh LiPo Battery"],
  motor: ["2207 1950KV Brushless Motor", "2306 1750KV Brushless Motor", "2306 2450KV Brushless Motor", "2207 1850KV Brushless Motor", "2507 1500KV Brushless Motor", "2205 2300KV Brushless Motor", "2806 1300KV Brushless Motor", "2306 1950KV Brushless Motor"],
  charger: ["8S Dual-Port Smart Charger", "6S Compact Balance Charger", "10S Workshop Charger", "4S Travel Balance Charger", "Dual 6S Smart Charger", "8S Pro Balance Charger", "AC/DC Field Charger", "6S Touchscreen Charger"],
  module: ["60A 4-in-1 Power Module", "55A Flight Stack Module", "35A Compact Power Module", "65A Pro ESC Module", "45A Flight Stack Module", "80A High-Current Module", "55A 4-in-1 Power Module", "45A Compact ESC Module"],
  toy: ["Explorer Rover Build Kit", "Smart Bot Maker Kit", "Trailblazer Rover Kit", "Circuit Lab Starter Kit", "Robo Scout Build Kit", "Sensor Rover Workshop Kit", "Mini Rover Explorer Kit", "Inventor Robotics Kit"],
};
const mockCatalogProducts: Product[] = Array.from({ length: 40 }, (_, index) => {
  const template = initialProducts[index % initialProducts.length];
  const variantNumber = Math.floor(index / initialProducts.length) + 1;
  const variantName = mockCatalogNameVariants[template.type][index % mockCatalogNameVariants[template.type].length];
  const priceFactor = 0.84 + ((index * 17) % 33) / 100;
  const price = Math.max(490, Math.round(template.price * priceFactor / 10) * 10);
  const original = template.original || index % 4 === 0 ? Math.round(price * 1.14) : undefined;
  const skuSuffix = String(index + 1).padStart(3, "0");
  const month = String((index % 12) + 1).padStart(2, "0");
  const day = String((index * 3 % 27) + 1).padStart(2, "0");
  return {
    ...template,
    id: 101 + index,
    name: `${template.brand} ${variantName}${variantNumber > 1 ? ` · Mk ${variantNumber}` : ""}`,
    modelNumber: `${template.sku}-M${skuSuffix}`,
    sku: `${template.sku}-M${skuSuffix}`,
    publishedAt: `2026-${month}-${day}`,
    popularityScore: 35_000 - index * 317,
    price,
    original,
    rating: Number((4.3 + (index % 7) / 10).toFixed(1)),
    reviews: template.reviews + (index + 1) * 11,
    stock: (template.stock + index * 7) % 43,
    threshold: 5 + (index % 8),
    bestSeller: index % 10 === 0,
    preOrder: !!template.preOrder && index % 3 === 0,
  };
});
const customers = [
  { name: "Arjun Mehta", email: "arjun.m@example.in", orders: 8, value: 42870, type: "B2C", initials: "AM" },
  { name: "Priya Kulkarni", email: "priya.k@example.in", orders: 4, value: 26190, type: "B2C", initials: "PK" },
  { name: "Skybound Robotics LLP", email: "ops@skybound.in", orders: 12, value: 294500, type: "B2B", initials: "SR" },
  { name: "TinkerLab Academy", email: "purchasing@tinkerlab.in", orders: 5, value: 186400, type: "B2B", initials: "TA" },
];
const initialOrders: StoreOrder[] = [
  { id: "ZP-240831", customer: "Arjun Mehta", date: "28 Oct 2026", total: 21480, status: "In transit", payment: "Razorpay · UPI", item: "AeroForge X5 FPV Racing Drone", track: "DTDC · D12374820", paymentAttempts: [{ method: "Credit card · Visa •• 4028", status: "Failed", reference: "pay_try_78F2A", amount: 21480, at: "28 Oct 2026 · 10:16 am" }, { method: "UPI · arjun@okaxis", status: "Paid", reference: "pay_8K2Q1P", amount: 21480, at: "28 Oct 2026 · 10:21 am" }] },
  { id: "ZP-240824", customer: "Skybound Robotics LLP", date: "27 Oct 2026", total: 49800, status: "Processing", payment: "Razorpay · Netbanking", item: "6 × VoltEdge 4S 1500mAh Battery", track: "Label pending", paymentAttempts: [{ method: "Netbanking · HDFC", status: "Paid", reference: "pay_6BN2LM", amount: 49800, at: "27 Oct 2026 · 1:42 pm" }] },
  { id: "ZP-240811", customer: "Priya Kulkarni", date: "24 Oct 2026", total: 6490, status: "Delivered", payment: "Razorpay · UPI", item: "PulsePro 6S Smart Balance Charger", track: "DTDC · D12370661", paymentAttempts: [{ method: "UPI · priya@okicici", status: "Paid", reference: "pay_2D8N4C", amount: 6490, at: "24 Oct 2026 · 9:08 am" }] },
];
const initialQuotes = [
  { id: "BQ-1048", company: "Skybound Robotics LLP", contact: "Nikhil Rao", product: "AeroForge X5 FPV Racing Drone", quantity: 24, timeline: "Within 1 month", date: "Today, 10:24 am", status: "Needs review", gstin: "27AARCS1384J1Z8", email: "nikhil@skybound.in", phone: "+91 98450 22148", notes: "Need a fleet-ready build for our field mapping team. Please confirm compatibility with our existing 6S batteries and quote volume pricing.", deliveryLocation: "Indiranagar, Bengaluru · Karnataka" },
  { id: "BQ-1043", company: "TinkerLab Academy", contact: "Meera Iyer", product: "Circuit Quest Rover Build Kit", quantity: 48, timeline: "Within 2 weeks", date: "Yesterday", status: "Quote sent", gstin: "29AACTT1201P1Z4", email: "meera@tinkerlab.in", phone: "+91 98860 14032", notes: "For the November student workshop. Please include spare sensor modules and teacher setup instructions.", deliveryLocation: "Jayanagar, Bengaluru · Karnataka" },
  { id: "BQ-1039", company: "Kiteworks Studio", contact: "Rahul Sen", product: "Custom FPV starter fleet", quantity: 12, timeline: "Flexible", date: "27 Oct 2026", status: "Needs review", gstin: "", email: "rahul@kiteworks.studio", phone: "+91 98111 60219", notes: "We are assembling a compact indoor practice fleet; open to product recommendations and staged delivery.", deliveryLocation: "Koramangala, Bengaluru · Karnataka" },
];

const roleMenu: Record<Role, { label: string; items: { id: PageKey; label: string; icon: typeof Home; badge?: string }[] }[]> = {
  Customer: [
    { label: "Your workshop", items: [{ id: "home", label: "Shop home", icon: Home }, { id: "catalog", label: "Browse gear", icon: Layers3 }, { id: "wishlist", label: "Wishlist", icon: Heart, badge: "2" }] },
    { label: "Your account", items: [{ id: "orders", label: "Orders & tracking", icon: Package }, { id: "account", label: "Profile & addresses", icon: UserRound }, { id: "quotes", label: "Bulk & custom quote", icon: FileText }] },
    { label: "Need a hand?", items: [{ id: "assistant", label: "Product guide", icon: Sparkles }, { id: "compliance", label: "Policies & compliance", icon: ShieldCheck }] },
  ],
  "Business Buyer": [
    { label: "Business workshop", items: [{ id: "home", label: "Shop home", icon: Home }, { id: "catalog", label: "Browse gear", icon: Layers3 }, { id: "wishlist", label: "Wishlist", icon: Heart, badge: "2" }] },
    { label: "Purchasing", items: [{ id: "orders", label: "Orders & tracking", icon: Package }, { id: "account", label: "Profile & addresses", icon: UserRound }, { id: "quotes", label: "Bulk & custom quote", icon: FileText }] },
    { label: "Need a hand?", items: [{ id: "assistant", label: "Product guide", icon: Sparkles }, { id: "compliance", label: "Policies & compliance", icon: ShieldCheck }] },
  ],
  "Owner/Admin": [
    { label: "Overview", items: [{ id: "dashboard", label: "Store overview", icon: Home }] },
    { label: "Store operations", items: [{ id: "adminCatalog", label: "Products & categories", icon: Layers3 }, { id: "inventory", label: "Inventory & alerts", icon: Box, badge: "3" }, { id: "adminOrders", label: "Order queue", icon: Package, badge: "12" }, { id: "returns", label: "Returns & replacements", icon: RotateCcw }, { id: "quotes", label: "B2B quote requests", icon: FileText, badge: "2" }, { id: "customers", label: "Customers & B2B", icon: Users }, { id: "promotions", label: "Deals & coupons", icon: Ticket }] },
    { label: "Insights & team", items: [{ id: "reports", label: "Reports & GST", icon: BarChart3 }, { id: "staff", label: "Staff & roles", icon: Users }, { id: "support", label: "Support tickets", icon: LifeBuoy }] },
    { label: "Platform", items: [{ id: "mobile", label: "Mobile apps", icon: Smartphone }, { id: "compliance", label: "Compliance", icon: ShieldCheck }, { id: "settings", label: "Security & settings", icon: Settings }] },
  ],
  "Inventory Manager": [
    { label: "Workspace", items: [{ id: "dashboard", label: "Inventory overview", icon: Home }, { id: "inventory", label: "Stock & alerts", icon: Box, badge: "3" }, { id: "quotes", label: "Bulk quote requests", icon: FileText, badge: "2" }, { id: "reports", label: "Demand report", icon: BarChart3 }] },
  ],
  "Order Manager": [
    { label: "Workspace", items: [{ id: "dashboard", label: "Order overview", icon: Home }, { id: "adminOrders", label: "Order queue", icon: Package, badge: "12" }, { id: "returns", label: "Returns & replacements", icon: RotateCcw }] },
  ],
  Support: [
    { label: "Workspace", items: [{ id: "support", label: "Ticket queue", icon: LifeBuoy, badge: "4" }, { id: "adminOrders", label: "Read-only order lookup", icon: Package }, { id: "assistant", label: "Chat history", icon: MessageSquareText }] },
  ],
};
const roleOptions: Role[] = ["Customer", "Business Buyer", "Owner/Admin", "Inventory Manager", "Order Manager", "Support"];
const pageNames: Record<PageKey, string> = {
  home: "Shop home", catalog: "Browse gear", categories: "Categories", product: "Product details", search: "Search results", cart: "Your cart", checkout: "Checkout", success: "Order confirmed",
  orders: "Orders & tracking", wishlist: "Wishlist", account: "Profile & addresses", auth: "Sign in / create account", assistant: "Product guide", support: "Support tickets", contact: "Contact Zeptron", quotes: "Bulk & custom quotes",
  dashboard: "Store overview", adminCatalog: "Products & categories", inventory: "Inventory & alerts", adminOrders: "Orders & shipping", returns: "Returns & replacements",
  customers: "Customers & B2B", promotions: "Deals & coupons", reports: "Reports & GST", staff: "Staff & roles", compliance: "Policies & compliance", settings: "Security & settings", mobile: "Mobile apps",
};
const money = (value: number) => `₹${value.toLocaleString("en-IN")}`;
const moneyWithPaise = (value: number) => `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function getProductPriceBreakdown(product: Product) {
  const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
  const hasConfiguredRate = typeof product.gstRate === "number" && Number.isFinite(product.gstRate) && product.gstRate >= 0;
  const gstRate = hasConfiguredRate ? product.gstRate! : 18;
  const hasBasePrice = typeof product.basePrice === "number" && Number.isFinite(product.basePrice) && product.basePrice >= 0;
  const basePrice = hasBasePrice ? product.basePrice! : roundMoney(product.price / (1 + gstRate / 100));
  const customerPrice = hasBasePrice ? roundMoney(basePrice * (1 + gstRate / 100)) : roundMoney(product.price);
  const totalGst = roundMoney(customerPrice - basePrice);
  const cgst = roundMoney(totalGst / 2);
  const sgst = roundMoney(totalGst - cgst);
  return { basePrice, gstRate, totalGst, cgst, sgst, igst: totalGst, customerPrice, hasConfiguredRate };
}
const supportEmail = "support@zeptron.co";
function normalizeProductSearch(value: string) {
  return value.toLowerCase()
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
function getProductCategoryPath(product: Product) {
  const path = product.category.split(/\s*(?:>|\/|›)\s*/).map((part) => part.trim()).filter(Boolean);
  if (product.subcategory && !path.slice(1).includes(product.subcategory)) path.push(product.subcategory);
  return path;
}
function getTopLevelCategory(product: Product) {
  return getProductCategoryPath(product)[0] ?? product.category;
}
function getProductSubcategory(product: Product) {
  const explicitSubcategory = getProductCategoryPath(product).slice(1).join(" / ");
  if (explicitSubcategory) return explicitSubcategory;
  const productText = `${product.name} ${product.specs.flatMap(([label, value]) => [label, value]).join(" ")}`.toLowerCase();
  const topLevelCategory = getTopLevelCategory(product);
  if (topLevelCategory === "Drones") {
    if (productText.includes("survey") || productText.includes("mapping")) return "Survey & Mapping";
    if (productText.includes("freestyle")) return "FPV Freestyle";
    if (productText.includes("camera") || productText.includes("4k") || productText.includes("249g")) return "Camera Drones";
    if (productText.includes("racing") || productText.includes("fpv")) return "FPV Racing";
    return "General-purpose Drones";
  }
  if (topLevelCategory === "Batteries") return productText.includes("li-ion") ? "Li-ion Batteries" : "LiPo Batteries";
  if (topLevelCategory === "Motors") return "Brushless Motors";
  if (topLevelCategory === "Chargers") return "Battery Chargers";
  if (topLevelCategory === "Power Modules") return "Flight Stack Modules";
  if (topLevelCategory === "Technical Toys") return "Rover & Robotics Kits";
  return "";
}
function getProductPopularity(product: Product) {
  return product.popularityScore ?? (product.bestSeller ? 1_000_000 : 0) + product.reviews * 100 + product.rating;
}
function getProductPublicationTime(product: Product) {
  const publishedAt = product.publishedAt ? Date.parse(product.publishedAt) : Number.NaN;
  return Number.isFinite(publishedAt) ? publishedAt : product.id;
}
function getInitialSearchParams() {
  return typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search);
}
function getInitialDiscoverySource(): DiscoverySource {
  const params = getInitialSearchParams();
  const source = params.get("source");
  if (source === "search" || source === "category" || source === "subcategory" || source === "popular" || source === "discover" || source === "browse") return source;
  if (params.get("q")) return "search";
  if (params.get("subcategory")) return "subcategory";
  if (params.get("category")) return "category";
  return "browse";
}
function getDefaultProductSort(source: DiscoverySource): ProductSort {
  if (source === "popular") return "popular";
  if (source === "discover") return "newest";
  return "relevance";
}
function getInitialProductSort(): ProductSort {
  const params = getInitialSearchParams();
  const sort = params.get("sort");
  return sort === "relevance" || sort === "popular" || sort === "newest" || sort === "price-asc" || sort === "price-desc"
    ? sort
    : getDefaultProductSort(getInitialDiscoverySource());
}
function readUrlList(name: string) {
  return getInitialSearchParams().getAll(name).flatMap((value) => value.split(",")).map((value) => value.trim()).filter(Boolean);
}
function splitSubcategoryFilter(value: string) {
  return value.split("|").map((item) => item.trim()).filter(Boolean);
}
function readUrlPrice(name: string) {
  const rawValue = getInitialSearchParams().get(name);
  if (rawValue === null || rawValue.trim() === "") return null;
  const value = Number(rawValue);
  return Number.isFinite(value) ? value : null;
}
function readUrlRecord<T>(name: string, fallback: T): T {
  const value = getInitialSearchParams().get(name);
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
function readUrlSpecFilters() {
  const record = readUrlRecord<Record<string, unknown>>("specs", {});
  return Object.fromEntries(Object.entries(record).filter((entry): entry is [string, string[]] =>
    Array.isArray(entry[1]) && entry[1].every((value) => typeof value === "string")
  ));
}
function readUrlNumericRanges(): NumericFilterState {
  const record = readUrlRecord<Record<string, unknown>>("specRanges", {});
  return Object.fromEntries(Object.entries(record).flatMap(([label, value]) => {
    if (!value || typeof value !== "object") return [];
    const range = value as Record<string, unknown>;
    const min = range.min === null || range.min === undefined ? null : Number(range.min);
    const max = range.max === null || range.max === undefined ? null : Number(range.max);
    return [[label, {
      min: min !== null && Number.isFinite(min) ? min : null,
      max: max !== null && Number.isFinite(max) ? max : null,
    }]];
  }));
}
function parseProductMeasurement(value: string) {
  const match = value.match(/^\s*([\d.]+)\s*(mAh|Ah|KV|kg|g|V|A|W|C|km|minutes?|mm|inch|in|S|MHz|GHz|N|kgf|gf)\b/i);
  return match ? { value: Number(match[1]), unit: match[2] } : null;
}

function ProductVisual({ product, large = false }: { product: Product; large?: boolean }) {
  const photos: Record<Product["type"], string> = { drone: "zeptron-drone-racing.webp", battery: "zeptron-battery-4s.webp", motor: "zeptron-brushless-motor.webp", charger: "zeptron-balance-charger.webp", module: "zeptron-power-module.webp", toy: "zeptron-rover-kit.webp" };
  const photo = product.sku === "SS-MINI-CAM" ? "zeptron-mini-camera-drone.webp" : product.sku === "VE-6S-2200" ? "zeptron-battery-6s.webp" : photos[product.type];
  return <div className={`za-product-visual${large ? " large" : ""}`}><img className="za-store-product-photo" src={`/images/${photo}`} alt={product.name} loading={large ? "eager" : "lazy"} /><span>{product.brand} · {product.sku}</span></div>;
}

const CATEGORY_PAGE_SIZE = 10;
const CATALOG_PAGE_SIZE = 40;
type CategoryChildSeed = { group: string; label: string };
type CategoryBlueprint = {
  name: string;
  visualType: Product["type"];
  description: string;
  children: CategoryChildSeed[];
  specifications: string[];
  units: string;
  filters: string[];
};
const CATEGORY_BLUEPRINTS: CategoryBlueprint[] = [
  {
    name: "Brushless Motors", visualType: "motor", description: "Motors organized by aircraft type and flight priority.",
    children: [
      { group: "Multirotor", label: "Efficiency" }, { group: "Multirotor", label: "Heavy Lift" }, { group: "Multirotor", label: "VTOL" },
      { group: "Fixed-Wing", label: "Efficiency" }, { group: "Fixed-Wing", label: "Heavy Lift" },
      { group: "FPV", label: "Efficiency" }, { group: "FPV", label: "Heavy Lift" },
    ],
    specifications: ["Motor type", "Stator size", "KV rating", "Supported voltage / cell count", "Continuous current", "Max power", "Weight", "Shaft diameter", "Mounting pattern", "Thrust data", "Recommended propeller"],
    units: "KV (rpm/V) · A · W · g · mm · V · S · gf/kgf",
    filters: ["KV", "Motor size", "Cell count", "Mounting", "Weight", "Documented thrust", "Manufacturer"],
  },
  {
    name: "Propellers", visualType: "drone", description: "Propeller options by airframe and intended flight profile.",
    children: [
      { group: "Multirotor", label: "Efficiency" }, { group: "Multirotor", label: "Heavy Lift" }, { group: "Multirotor", label: "VTOL" },
      { group: "Fixed-Wing", label: "Efficiency" }, { group: "Fixed-Wing", label: "Heavy Lift" },
      { group: "FPV", label: "Efficiency" }, { group: "FPV", label: "Heavy Lift" },
    ],
    specifications: ["Diameter", "Pitch", "Blade count", "Material", "Rotation direction", "Hub / shaft size", "Folding / fixed", "Recommended motor", "Thrust test data"],
    units: "inch/mm diameter · inch pitch · mm hub · g",
    filters: ["Diameter", "Pitch", "Blade count", "Material", "CW / CCW", "Folding", "Application"],
  },
  {
    name: "ESC (Electronic Speed Controllers)", visualType: "module", description: "Electronic speed controllers for multirotor, fixed-wing and FPV builds.",
    children: [
      { group: "Multirotor", label: "Efficiency" }, { group: "Multirotor", label: "Heavy Lift" }, { group: "Multirotor", label: "VTOL" },
      { group: "Fixed-Wing", label: "Efficiency" }, { group: "Fixed-Wing", label: "Heavy Lift" },
      { group: "FPV", label: "Efficiency" }, { group: "FPV", label: "Heavy Lift" },
    ],
    specifications: ["Continuous current", "Burst current + duration", "Voltage / cell count", "Firmware", "Control protocol", "BEC output", "Connector", "Dimensions", "Cooling / IP rating"],
    units: "A · V · S · BEC V/A · mm · g",
    filters: ["Current", "Voltage / cell count", "Protocol", "BEC", "Firmware", "Manufacturer"],
  },
  {
    name: "Batteries", visualType: "battery", description: "Battery chemistry and pack choices for different aircraft and missions.",
    children: [
      { group: "LiPo Batteries", label: "Agriculture" }, { group: "LiPo Batteries", label: "Heavy Lift" }, { group: "LiPo Batteries", label: "FPV" },
      { group: "Li-ion Batteries", label: "Semi-solid" }, { group: "Li-ion Batteries", label: "Cylindrical" },
    ],
    specifications: ["Chemistry", "Nominal voltage", "Capacity", "Cell count", "Continuous / burst discharge", "Connector", "Dimensions", "Weight", "Charge rate", "Energy"],
    units: "mAh/Ah · V · S · C · A · Wh · mm · g",
    filters: ["Chemistry", "Voltage / S", "Capacity", "Discharge", "Connector", "Use-case", "Dimensions"],
  },
  {
    name: "Cells", visualType: "battery", description: "Individual battery cells with chemistry, format and lot details.",
    children: [
      { group: "LiPo Cells", label: "Agriculture" }, { group: "LiPo Cells", label: "Heavy Lift" }, { group: "LiPo Cells", label: "FPV" },
      { group: "Li-ion Cells", label: "Semi-solid" }, { group: "Li-ion Cells", label: "Cylindrical" },
    ],
    specifications: ["Chemistry", "Format", "Nominal voltage", "Capacity", "Max charge / discharge current", "Dimensions", "Weight", "Batch / lot"],
    units: "V · mAh/Ah · A · mm · g",
    filters: ["Chemistry", "Cell format", "Capacity", "Discharge current", "Manufacturer"],
  },
  {
    name: "Chargers", visualType: "charger", description: "Charging hardware matched to chemistry, cell count and channel needs.",
    children: [
      { group: "Battery Chargers", label: "Balance charger" }, { group: "Battery Chargers", label: "Smart charger" },
      { group: "Battery Chargers", label: "Multi-channel charger" },
    ],
    specifications: ["Supported chemistry", "Cell count", "Charge current", "Max charge power", "Input voltage", "Balance current", "Channels", "Connector", "Protections"],
    units: "A · W · V · S · mA",
    filters: ["Chemistry", "Cell count", "Charge power", "Channels", "Input", "Manufacturer"],
  },
  {
    name: "Avionics", visualType: "module", description: "Flight-control and positioning electronics for aircraft builds.",
    children: [
      { group: "Flight Control", label: "Autopilot" }, { group: "Flight Control", label: "Flight Controller" },
      { group: "GPS", label: "GNSS receiver" }, { group: "GPS", label: "RTK GNSS" },
    ],
    specifications: ["Controller model", "Firmware compatibility", "IMU count", "Ports", "PWM outputs", "CAN / UART / I2C", "Power input", "Dimensions", "Weight"],
    units: "V · mm · g · port / output count",
    filters: ["Firmware", "Board size", "Outputs", "GPS / RTK compatibility", "Connectivity"],
  },
  {
    name: "Telemetry", visualType: "module", description: "Air-to-ground data links and radio modem components.",
    children: [
      { group: "Telemetry Systems", label: "Air unit" }, { group: "Telemetry Systems", label: "Ground unit" },
      { group: "Telemetry Systems", label: "Radio modem" },
    ],
    specifications: ["Frequency band", "Legal region", "Output power", "Range conditions", "Data rate", "Interface", "Antenna", "Encryption", "Compatibility"],
    units: "MHz/GHz · mW/W · km · kbps/Mbps · dBm",
    filters: ["Frequency", "Interface", "Range class", "Antenna", "Compatibility", "Region"],
  },
  {
    name: "Remote Control", visualType: "toy", description: "Radio transmitters, receivers and antennas for reliable control links.",
    children: [
      { group: "Transmitters & Receivers", label: "Transmitter" }, { group: "Transmitters & Receivers", label: "Receiver" },
      { group: "Transmitters & Receivers", label: "Antenna" },
    ],
    specifications: ["Channels", "Frequency band", "Protocol", "Receiver compatibility", "Output power", "Range conditions", "Battery", "Published latency", "Trainer port"],
    units: "channels · MHz/GHz · mW · ms · mAh · V",
    filters: ["Channels", "Protocol", "Receiver", "Frequency", "Manufacturer"],
  },
  {
    name: "Camera", visualType: "drone", description: "Visible, thermal, multispectral, LiDAR and FPV imaging systems.",
    children: [
      { group: "RGB / Visible Light Cameras", label: "Mapping" }, { group: "RGB / Visible Light Cameras", label: "Inspection" },
      { group: "Thermal / Infrared (IR) Cameras", label: "Thermal imaging" },
      { group: "Multispectral & Hyperspectral Cameras", label: "Multispectral" }, { group: "Multispectral & Hyperspectral Cameras", label: "Hyperspectral" },
      { group: "LiDAR Systems", label: "LiDAR sensor" }, { group: "FPV & Action Cameras", label: "FPV" },
      { group: "FPV & Action Cameras", label: "Action camera" },
    ],
    specifications: ["Sensor type", "Resolution", "Frame rate", "Lens / FOV", "Shutter", "Spectral bands", "Thermal resolution", "Interface", "Storage", "Gimbal compatibility", "Weight"],
    units: "MP · fps · degrees · nm/µm · mm · g · GB",
    filters: ["Type", "Resolution", "Interface", "Payload weight", "Lens / FOV", "Application"],
  },
  {
    name: "Tethering System", visualType: "module", description: "Power and data tether solutions for continuous ground connection.",
    children: [{ group: "Tether Cable", label: "Power tether" }, { group: "Tether Cable", label: "Data tether" }],
    specifications: ["Cable length", "Conductor / data type", "Rated voltage / current", "Power", "Tensile strength", "Connector", "Weight per metre", "Reel compatibility"],
    units: "m · V · A · W/kW · N · g/m",
    filters: ["Length", "Power", "Cable type", "Connector", "Reel"],
  },
  {
    name: "Power Converter", visualType: "module", description: "AC-to-DC conversion for step-up and step-down power requirements.",
    children: [
      { group: "AC to DC — Up Converter", label: "Step-up / boost" },
      { group: "AC to DC — Down Converter", label: "Step-down / buck" },
    ],
    specifications: ["Input / output voltage", "Continuous / peak current", "Power", "Isolation", "Efficiency", "Connector", "Cooling", "Protections", "Dimensions"],
    units: "V · A · W · % · mm · g",
    filters: ["Input / output voltage", "Power", "Isolation", "Mounting"],
  },
  {
    name: "Carry Case", visualType: "toy", description: "Protective storage for aircraft and battery equipment.",
    children: [
      { group: "Drone Carry Case", label: "Hard case" }, { group: "Drone Carry Case", label: "Foam insert" },
      { group: "Battery Carry Case", label: "Safety storage" },
    ],
    specifications: ["External / internal dimensions", "Foam layout", "Material", "Verified IP rating", "Pressure valve", "Wheels", "Payload capacity"],
    units: "mm · L · kg · verified IP rating",
    filters: ["Size", "Foam", "Verified waterproof rating", "Wheels", "Product fit"],
  },
  {
    name: "Composite Materials", visualType: "module", description: "Carbon sheets, tubes and cloth for structural projects.",
    children: [
      { group: "Carbon Fiber", label: "Sheet / plate" }, { group: "Carbon Tube", label: "Round tube" },
      { group: "Carbon Tube", label: "Square tube" }, { group: "Cloth", label: "Carbon fabric" },
    ],
    specifications: ["Material grade", "Weave", "Thickness / diameter", "Length", "Resin", "Tensile / flexural data", "Finish", "Tolerance"],
    units: "mm · m · g/m² · MPa · GPa",
    filters: ["Material", "Thickness / diameter", "Weave", "Length", "Finish"],
  },
  {
    name: "Airframe", visualType: "drone", description: "Airframe formats for FPV and multirotor aircraft.",
    children: [
      { group: "FPV", label: "Freestyle" }, { group: "FPV", label: "Racing" },
      { group: "Multicopter", label: "Quadcopter" }, { group: "Multicopter", label: "Hexacopter" },
      { group: "Multicopter", label: "Octocopter" },
    ],
    specifications: ["Frame type", "Wheelbase", "Material", "Arm / tube diameter", "Documented payload", "Propeller size", "Mounting", "Landing gear", "Weight"],
    units: "mm · inch · g · kg payload",
    filters: ["Frame type", "Wheelbase", "Material", "Payload class", "Prop size"],
  },
  {
    name: "Launcher", visualType: "toy", description: "Launch equipment categorized by mechanism and deployment format.",
    children: [
      { group: "Pneumatic Launchers", label: "Compressed air" }, { group: "Hydraulic Catapults", label: "Hydraulic" },
      { group: "Tube and Rail Launchers", label: "Tube" }, { group: "Tube and Rail Launchers", label: "Rail" },
    ],
    specifications: ["Launch method", "Compatible aircraft mass", "Rail / tube length", "Launch energy / pressure", "Power source", "Portability", "Safety interlocks"],
    units: "kg · mm/m · bar/psi · J",
    filters: ["Type", "Aircraft mass range", "Length", "Deployment type"],
  },
  {
    name: "Tools", visualType: "module", description: "Precision assembly, soldering and power-up safety tools.",
    children: [
      { group: "Precision Screwdrivers & Allen Keys", label: "Precision tools" },
      { group: "Soldering Stations", label: "Soldering" }, { group: "Smoke Stopper", label: "Power-up safety" },
    ],
    specifications: ["Tool type", "Size range", "Bit standard", "Temperature", "Power", "ESD features", "Compatibility", "Accessories"],
    units: "mm · °C · W · V",
    filters: ["Tool type", "Size", "Power", "Use-case", "Kit"],
  },
  {
    name: "Sensors", visualType: "module", description: "Position, pressure, inertial and distance-sensing components.",
    children: [
      { group: "Inertial Measurement Unit (IMU)", label: "Inertial measurement" },
      { group: "Barometer", label: "Altitude / pressure" }, { group: "Optical Flow Sensor", label: "Position / flow" },
      { group: "Ultrasonic / ToF Sensors", label: "Range / distance" },
    ],
    specifications: ["Sensor type", "Range", "Accuracy", "Update rate", "Field of view", "Interface", "Operating voltage", "Environmental rating", "Weight", "Calibration"],
    units: "m · mm/cm · Hz · degrees · V · g · verified IP rating",
    filters: ["Type", "Range", "Interface", "Accuracy", "Firmware compatibility"],
  },
];
const orderedCategoryBlueprints = CUSTOMER_CATEGORY_BLUEPRINT_NAMES
  .map((name) => CATEGORY_BLUEPRINTS.find((blueprint) => blueprint.name === name))
  .filter((blueprint): blueprint is CategoryBlueprint => !!blueprint);
function getCategoryImage(type: Product["type"]) {
  switch (type) {
    case "drone": return "/images/zeptron-categories-drone.png";
    case "battery": return "/images/zeptron-categories-battery.png";
    case "motor": return "/images/zeptron-categories-motor.png";
    case "charger": return "/images/zeptron-categories-charger.png";
    case "module": return "/images/zeptron-categories-module.png";
    case "toy": return "/images/zeptron-categories-toy.png";
  }
}
function getCategoryDescription(type: Product["type"]) {
  switch (type) {
    case "drone": return "Multirotors, fixed-wing and more.";
    case "battery": return "Power for every flight and build.";
    case "motor": return "Brushless and brushed motors.";
    case "charger": return "Charging gear for reliable turnarounds.";
    case "module": return "Control and power for a cleaner build.";
    case "toy": return "Hands-on builds for curious makers.";
  }
}

function Status({ children }: { children: string }) {
  const kind = /delivered|paid|available|active|resolved|quote sent|shipped/i.test(children) ? "success" : /low|pending|review|processing|requested|in transit|reserved/i.test(children) ? "warning" : /out of stock|failed|rejected|inactive/i.test(children) ? "danger" : "violet";
  return <span className={`za-pill za-pill-${kind}`}><span aria-hidden="true">●</span>{children}</span>;
}

function Heading({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return <div className="za-page-heading"><div><div className="za-breadcrumb"><span>Zeptron</span><ChevronRight size={12} /><span>{title}</span></div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{actions && <div className="za-heading-actions">{actions}</div>}</div>;
}

function PageButton({ children, onClick, primary = false, soft = false, danger = false, icon }: { children: React.ReactNode; onClick?: () => void; primary?: boolean; soft?: boolean; danger?: boolean; icon?: React.ReactNode }) {
  return <button type={onClick ? "button" : "submit"} className={`za-btn${primary ? " za-btn-primary" : ""}${soft ? " za-btn-soft" : ""}${danger ? " za-btn-danger" : ""}`} onClick={onClick}>{icon}{children}</button>;
}

export function Application() {
  const applicationRootRef = useRef<HTMLDivElement>(null);
  const categoryNavRef = useRef<HTMLElement | null>(null);
  const [role, setRole] = useState<Role>(() => {
    const requestedRole = getInitialSearchParams().get("role");
    return requestedRole === "Owner/Admin" || requestedRole === "Inventory Manager" || requestedRole === "Order Manager" || requestedRole === "Support" || requestedRole === "Business Buyer" ? requestedRole : "Customer";
  });
  const hero = usePublishedHero();
  const [page, setPage] = useState<PageKey>(() => {
    const requestedPage = getInitialSearchParams().get("page");
    if (requestedPage === "catalog") return "search";
    return requestedPage && Object.prototype.hasOwnProperty.call(pageNames, requestedPage) ? requestedPage as PageKey : "home";
  });
  const [products, setProducts] = useState<Product[]>([...initialProducts, ...mockCatalogProducts]);
  const productsRef = useRef(products);
  productsRef.current = products;
  const [selectedProduct, setSelectedProduct] = useState<Product>(() => {
    const productId = Number(getInitialSearchParams().get("productId"));
    return initialProducts.find((product) => product.id === productId) ?? initialProducts[0];
  });
  const [selectedGalleryImage, setSelectedGalleryImage] = useState(0);
  const [zoomPoint, setZoomPoint] = useState({ x: 50, y: 50 });
  const [productQuantity, setProductQuantity] = useState(1);
  const [productInfoTab, setProductInfoTab] = useState<ProductInfoTab>("details");
  const [galleryFullscreen, setGalleryFullscreen] = useState(false);
  const [activeReviewId, setActiveReviewId] = useState<string | null>(null);
  const [reviewPhotoIndex, setReviewPhotoIndex] = useState<number | null>(null);
  const [floatingAssistantOpen, setFloatingAssistantOpen] = useState(false);
  const [floatingAssistantExpanded, setFloatingAssistantExpanded] = useState(false);
  const [orderReviewTarget, setOrderReviewTarget] = useState<OrderReviewTarget | null>(null);
  const [submittedOrderReviews, setSubmittedOrderReviews] = useState<SubmittedOrderReview[]>([]);
  const [pincodeEditing, setPincodeEditing] = useState(false);
  const [cart, setCart] = useState<Record<number, number>>({ 2: 1 });
  const [wishlist, setWishlist] = useState<number[]>([3, 6]);
  const [discoverySource, setDiscoverySource] = useState<DiscoverySource>(getInitialDiscoverySource);
  const [category, setCategory] = useState(() => getInitialSearchParams().get("category") ?? "All gear");
  const [subcategory, setSubcategory] = useState(() => getInitialSearchParams().getAll("subcategory").join("|"));
  const selectedSubcategories = useMemo(() => splitSubcategoryFilter(subcategory), [subcategory]);
  const [query, setQuery] = useState(() => getInitialSearchParams().get("q") ?? "");
  const [sortBy, setSortBy] = useState<ProductSort>(getInitialProductSort);
  const [catalogPageNumber, setCatalogPageNumber] = useState(() => {
    const initialPage = Number(getInitialSearchParams().get("catalogPage"));
    return Number.isInteger(initialPage) && initialPage > 0 ? initialPage : 1;
  });
  const [selectedBrands, setSelectedBrands] = useState<string[]>(() => readUrlList("brand"));
  const [selectedAvailability, setSelectedAvailability] = useState<string[]>(() => readUrlList("availability"));
  const [priceMinimum, setPriceMinimum] = useState<number | null>(() => readUrlPrice("minPrice"));
  const [priceMaximum, setPriceMaximum] = useState<number | null>(() => readUrlPrice("maxPrice"));
  const [selectedSpecFilters, setSelectedSpecFilters] = useState<Record<string, string[]>>(readUrlSpecFilters);
  const [selectedNumericSpecRanges, setSelectedNumericSpecRanges] = useState<NumericFilterState>(readUrlNumericRanges);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [openFilterGroups, setOpenFilterGroups] = useState<Record<string, boolean>>({ category: true, brand: true, price: true, availability: true });
  const [activeNavCategory, setActiveNavCategory] = useState<string | null>(null);
  const [navMenuLeft, setNavMenuLeft] = useState(12);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const [accountProfile, setAccountProfile] = useState({ firstName: "Arjun", lastName: "Mehta", email: "arjun.m@example.in", mobile: "+91 98765 43210", alternateContact: "" });
  const [accountProfileDraft, setAccountProfileDraft] = useState(accountProfile);
  const [accountProfileEditing, setAccountProfileEditing] = useState(false);
  const [accountAvatarData, setAccountAvatarData] = useState<string | null>(null);
  const [accountSidebarOpen, setAccountSidebarOpen] = useState(false);
  const [accountAddresses, setAccountAddresses] = useState<AccountAddress[]>([
    { id: 1, recipient: "Arjun Mehta", phone: "+91 98765 43210", line1: "34/2, Indiranagar 2nd Stage", line2: "", city: "Bengaluru", state: "Karnataka", postalCode: "560038", type: "Home", isDefault: true },
    { id: 2, recipient: "Arjun Mehta", phone: "+91 98765 43210", line1: "12, 2nd Cross, HSR Layout", line2: "Sector 2", city: "Bengaluru", state: "Karnataka", postalCode: "560102", type: "Office", isDefault: false },
    { id: 3, recipient: "Arjun Mehta", phone: "+91 98765 43210", line1: "789 Business Hub", line2: "", city: "Bengaluru", state: "Karnataka", postalCode: "560068", type: "Warehouse", isDefault: false },
  ]);
  const [checkoutShippingAddressId, setCheckoutShippingAddressId] = useState(() => accountAddresses.find((address) => address.isDefault)?.id ?? accountAddresses[0]?.id ?? 0);
  const [checkoutBillingAddressId, setCheckoutBillingAddressId] = useState(() => accountAddresses.find((address) => address.isDefault)?.id ?? accountAddresses[0]?.id ?? 0);
  const [checkoutBillingSameAsShipping, setCheckoutBillingSameAsShipping] = useState(true);
  const [checkoutNewAddressFor, setCheckoutNewAddressFor] = useState<"shipping" | "billing" | null>(null);
  const [checkoutAddressDraft, setCheckoutAddressDraft] = useState<AccountAddress>({ id: 0, recipient: "Arjun Mehta", phone: "+91 98765 43210", line1: "", line2: "", city: "", state: "", postalCode: "", type: "Home", isDefault: false });
  const [accountAddressDraft, setAccountAddressDraft] = useState<AccountAddress>({ id: 0, recipient: "", phone: "", line1: "", line2: "", city: "", state: "", postalCode: "", type: "Home", isDefault: false });
  const [accountAddressEditingId, setAccountAddressEditingId] = useState<number | null>(null);
  const [accountAddressDeleteConfirmId, setAccountAddressDeleteConfirmId] = useState<number | null>(null);
  const [accountNotificationChannel, setAccountNotificationChannel] = useState<AccountNotificationChannel>(getInitialAccountNotificationChannel);
  const accountAddressTrackRef = useRef<HTMLDivElement | null>(null);
  const [accountPasswordOpen, setAccountPasswordOpen] = useState(false);
  const [accountPasswordDraft, setAccountPasswordDraft] = useState({ current: "", next: "", confirm: "" });
  const [categoryNavScroll, setCategoryNavScroll] = useState({ left: false, right: false });
  const [categoryListingPage, setCategoryListingPage] = useState(1);
  const [categoryCarouselStates, setCategoryCarouselStates] = useState<Record<string, { left: boolean; right: boolean }>>({});
  const categoryContentRef = useRef<HTMLDivElement | null>(null);
  const pendingCategoryScroll = useRef(false);
  const [couponCode, setCouponCode] = useState("");
  const [couponApplied, setCouponApplied] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState(0);
  const [payment, setPayment] = useState("UPI");
  const [pinCode, setPinCode] = useState("");
  const [pincodeChecked, setPincodeChecked] = useState(false);
  const [mockPaymentProcessing, setMockPaymentProcessing] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<{
    reference: string;
    total: number;
    method: string;
    email: string;
    shippingAddress: AccountAddress;
    billingAddress: AccountAddress;
  } | null>(null);
  const [toast, setToast] = useState("");
  const [showModal, setShowModal] = useState("");
  const [orders, setOrders] = useState(initialOrders);
  const [orderSupportTickets, setOrderSupportTickets] = useState<OrderSupportTicket[]>([]);
  const [replacementRequests, setReplacementRequests] = useState<ReplacementRequest[]>([]);
  const [quotes, setQuotes] = useState(initialQuotes);
  const [orderStatusTab, setOrderStatusTab] = useState("All orders");
  const [adminOrderDetailOpen, setAdminOrderDetailOpen] = useState(() => getInitialSearchParams().has("orderId"));
  const [selectedCustomerProfile, setSelectedCustomerProfile] = useState<string | null>(() => getInitialSearchParams().get("customerName"));
  const [selectedQuoteId, setSelectedQuoteId] = useState<string | null>(() => getInitialSearchParams().get("requestId"));
  const [quoteRequestTab, setQuoteRequestTab] = useState<"New requests" | "Fulfilled">("New requests");
  const [inventory, setInventory] = useState(initialProducts);
  const [activeCategoryFilter, setActiveCategoryFilter] = useState("All gear");
  const [customerFilter, setCustomerFilter] = useState("All customers");
  const [showChatInput, setShowChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    { role: "assistant", text: "Hi, I’m Zep — your product guide. Ask me about gear for your next build." },
    { role: "user", text: "Which motor suits a 5-inch FPV build?" },
    { role: "assistant", text: "A 1750KV motor is a good starting point for a 5-inch 6S build. Open this product to see its specs and price.", productIds: [3] },
  ]);
  const chatMessagesRef = useRef<HTMLDivElement | null>(null);
  const [activeTicket, setActiveTicket] = useState("TKT-2081");
  const [ticketResolved, setTicketResolved] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup" | "otp" | "forgot">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authComplete, setAuthComplete] = useState(false);
  const [quoteSubmitted, setQuoteSubmitted] = useState(false);
  const [activePolicy, setActivePolicy] = useState("DGCA");
  const [reportRange, setReportRange] = useState("This month");
  const [staff, setStaff] = useState([
    { name: "Kavya Nair", email: "kavya@zeptron.co", roles: ["Owner/Admin"], active: true, initials: "KN" },
    { name: "Dev Shah", email: "dev@zeptron.co", roles: ["Inventory Manager", "Order Manager"], active: true, initials: "DS" },
    { name: "Ananya Bose", email: "ananya@zeptron.co", roles: ["Support"], active: true, initials: "AB" },
  ]);
  const [notificationSettings, setNotificationSettings] = useState({ email: true, push: true, restock: true });
  const [selectedOrder, setSelectedOrder] = useState(() => initialOrders.find((order) => order.id === getInitialSearchParams().get("orderId")) ?? initialOrders[0]);
  const [customerOrderDetailOpen, setCustomerOrderDetailOpen] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: "auto" }));
    return () => window.cancelAnimationFrame(frame);
  }, [page]);
  useEffect(() => {
    if (!floatingAssistantExpanded) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFloatingAssistantExpanded(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [floatingAssistantExpanded]);
  useEffect(() => {
    const messages = chatMessagesRef.current;
    if (messages) messages.scrollTo({ top: messages.scrollHeight, behavior: "smooth" });
  }, [chatMessages, floatingAssistantOpen, floatingAssistantExpanded, page]);
  const catalogContextKey = JSON.stringify([
    page, discoverySource, category, subcategory, query, sortBy, selectedBrands, selectedAvailability,
    priceMinimum, priceMaximum, selectedSpecFilters, selectedNumericSpecRanges,
  ]);
  const previousCatalogContextKey = useRef(catalogContextKey);

  const navigationCategories = useMemo(() => {
    const categoryMap = new Map<string, Set<string>>();
    products.forEach((product) => {
      const path = getProductCategoryPath(product);
      const topLevel = path[0];
      if (!topLevel) return;
      if (!categoryMap.has(topLevel)) categoryMap.set(topLevel, new Set());
      const subcategoryName = path.slice(1).join(" / ");
      if (subcategoryName) categoryMap.get(topLevel)!.add(subcategoryName);
    });
    const blueprintNames = new Set(orderedCategoryBlueprints.map((blueprint) => blueprint.name));
    const dynamicCategories = [...categoryMap.entries()]
      .filter(([name]) => name !== "Motors" && !blueprintNames.has(name))
      .sort(([first], [second]) => {
        const firstOrder = categories.indexOf(first);
        const secondOrder = categories.indexOf(second);
        if (firstOrder < 0 && secondOrder < 0) return first.localeCompare(second);
        if (firstOrder < 0) return 1;
        if (secondOrder < 0) return -1;
        return firstOrder - secondOrder;
      })
      .map(([name, children]) => ({ name, subcategories: [...children].sort((a, b) => a.localeCompare(b)) }));
    return [
      ...orderedCategoryBlueprints.map((blueprint) => ({
        name: blueprint.name,
        subcategories: blueprint.children.map((child) => `${child.group} / ${child.label}`),
      })),
      ...dynamicCategories,
    ];
  }, [products]);
  const navigationCategoryNames = navigationCategories.map((item) => item.name);
  const navigationItems = useMemo(() => {
    const items = navigationCategories.map((item) => ({ ...item, categoryName: item.name }));
    if (products.some((product) => product.original) && !items.some((item) => item.name === "Deals" || item.categoryName === "Life's Deals")) {
      items.push({ name: "Deals", categoryName: "Life's Deals", subcategories: [] });
    }
    return items;
  }, [navigationCategories, products]);
  const categorySections = useMemo(() => {
    const blueprintNames = new Set(orderedCategoryBlueprints.map((blueprint) => blueprint.name));
    const blueprintSections = orderedCategoryBlueprints.map((blueprint) => {
      const sectionProducts = products.filter((product) => {
        const topLevel = getTopLevelCategory(product);
        return topLevel === blueprint.name || (blueprint.name === "Brushless Motors" && topLevel === "Motors");
      });
      const items = blueprint.children.map((child) => ({
        key: `${child.group}-${child.label}`,
        group: child.group,
        label: child.label,
        subcategory: `${child.group} / ${child.label}`,
        product: sectionProducts.find((product) => getProductSubcategory(product) === `${child.group} / ${child.label}`),
      }));
      const observedChildren = [...new Set(sectionProducts.map(getProductSubcategory).filter(Boolean))]
        .filter((path) => !items.some((item) => item.subcategory === path))
        .map((path) => ({
          key: `catalogue-${path}`,
          group: "Catalogue",
          label: path,
          subcategory: path,
          product: sectionProducts.find((product) => getProductSubcategory(product) === path),
        }));
      return {
        ...blueprint,
        type: blueprint.visualType,
        products: sectionProducts,
        items: [...items, ...observedChildren],
      };
    });
    const dynamicNames = [...new Set(products.map(getTopLevelCategory))]
      .filter((name) => name !== "Motors" && !blueprintNames.has(name))
      .sort((first, second) => {
        const firstOrder = categories.indexOf(first);
        const secondOrder = categories.indexOf(second);
        if (firstOrder < 0 && secondOrder < 0) return first.localeCompare(second);
        if (firstOrder < 0) return 1;
        if (secondOrder < 0) return -1;
        return firstOrder - secondOrder;
      });
    const dynamicSections = dynamicNames.map((name) => {
      const sectionProducts = products.filter((product) => getTopLevelCategory(product) === name);
      const type = sectionProducts[0]?.type ?? "module";
      return {
        name,
        type,
        visualType: type,
        description: getCategoryDescription(type),
        products: sectionProducts,
        specifications: [...new Set(sectionProducts.flatMap((product) => product.specs.map(([label]) => label)))],
        units: "",
        filters: [],
        items: sectionProducts.map((product) => ({
          key: `product-${product.id}`,
          group: "Available product",
          label: product.name,
          product,
          subcategory: "",
        })),
      };
    });
    return [...blueprintSections, ...dynamicSections];
  }, [products]);
  const categoryPageCount = Math.max(1, Math.ceil(categorySections.length / CATEGORY_PAGE_SIZE));
  const visibleCategorySections = categorySections.slice(
    (categoryListingPage - 1) * CATEGORY_PAGE_SIZE,
    categoryListingPage * CATEGORY_PAGE_SIZE,
  );
  const homeCategoryNames = [...new Set([...navigationCategoryNames, ...(products.some((product) => product.original) ? ["Life's Deals"] : [])])];
  const [appliedHomeCategories, setAppliedHomeCategories] = useState<HomeCategory[]>(() => readAppliedHomeCategories(homeCategoryNames).map(item => ({...item,image:item.image.replace(/^\/__mockup(?=\/)/,"")})));
  useEffect(() => {
    const refresh = () => setAppliedHomeCategories(readAppliedHomeCategories(homeCategoryNames).map(item => ({...item,image:item.image.replace(/^\/__mockup(?=\/)/,"")})));
    return subscribeHomeCategories(refresh);
  }, [homeCategoryNames.join("|")]);
  const popularProducts = useMemo(() => {
    const rankedProducts = products.filter((product) => product.bestSeller || product.popularityScore !== undefined);
    return [...(rankedProducts.length ? rankedProducts : products)]
      .sort((a, b) => getProductPopularity(b) - getProductPopularity(a) || b.reviews - a.reviews || b.id - a.id);
  }, [products]);

  useEffect(() => {
    try {
      window.localStorage.setItem("zeptron:notification-channel", accountNotificationChannel);
    } catch {
      // Keep the in-memory selection working when browser storage is unavailable.
    }
  }, [accountNotificationChannel]);

  useEffect(() => {
    if (page !== "orders") setCustomerOrderDetailOpen(false);
  }, [page]);

  useEffect(() => {
    const nav = categoryNavRef.current;
    if (!nav) return;
    const updateScrollState = () => {
      const left = nav.scrollLeft > 2;
      const right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2;
      setCategoryNavScroll((current) => current.left === left && current.right === right ? current : { left, right });
    };
    updateScrollState();
    nav.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateScrollState);
    resizeObserver?.observe(nav);
    if (nav.parentElement) resizeObserver?.observe(nav.parentElement);
    return () => {
      nav.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      resizeObserver?.disconnect();
    };
  }, [navigationItems, page, role]);

  useEffect(() => {
    setCategoryListingPage((current) => Math.min(current, categoryPageCount));
  }, [categoryPageCount]);
  useEffect(() => {
    if (!pendingCategoryScroll.current) return;
    pendingCategoryScroll.current = false;
    categoryContentRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [categoryListingPage]);
  useEffect(() => {
    const tracks = [...document.querySelectorAll<HTMLElement>(".za-category-carousel")];
    const updateTrackStates = () => {
      const nextState = Object.fromEntries(tracks.map((track) => [track.id, {
        left: track.scrollLeft > 2,
        right: track.scrollLeft + track.clientWidth < track.scrollWidth - 2,
      }]));
      setCategoryCarouselStates((current) => {
        const keys = Object.keys(nextState);
        if (keys.length === Object.keys(current).length && keys.every((key) => current[key]?.left === nextState[key].left && current[key]?.right === nextState[key].right)) return current;
        return nextState;
      });
    };
    updateTrackStates();
    tracks.forEach((track) => track.addEventListener("scroll", updateTrackStates, { passive: true }));
    window.addEventListener("resize", updateTrackStates);
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateTrackStates);
    tracks.forEach((track) => resizeObserver?.observe(track));
    return () => {
      tracks.forEach((track) => track.removeEventListener("scroll", updateTrackStates));
      window.removeEventListener("resize", updateTrackStates);
      resizeObserver?.disconnect();
    };
  }, [categoryListingPage, categorySections, page]);

  useEffect(() => {
    if (page !== "search" && page !== "catalog") return;
    const params = getInitialSearchParams();
    params.set("page", "search");
    params.set("source", discoverySource);
    if (query.trim()) params.set("q", query.trim());
    else params.delete("q");
    if (category !== "All gear") params.set("category", category);
    else params.delete("category");
    params.delete("subcategory");
    selectedSubcategories.forEach((item) => params.append("subcategory", item));
    params.set("sort", sortBy);
    params.set("catalogPage", String(catalogPageNumber));
    params.delete("limit");
    params.delete("brand");
    selectedBrands.forEach((brand) => params.append("brand", brand));
    params.delete("availability");
    selectedAvailability.forEach((availability) => params.append("availability", availability));
    if (priceMinimum !== null) params.set("minPrice", String(priceMinimum));
    else params.delete("minPrice");
    if (priceMaximum !== null) params.set("maxPrice", String(priceMaximum));
    else params.delete("maxPrice");
    if (Object.keys(selectedSpecFilters).length) params.set("specs", JSON.stringify(selectedSpecFilters));
    else params.delete("specs");
    if (Object.keys(selectedNumericSpecRanges).length) params.set("specRanges", JSON.stringify(selectedNumericSpecRanges));
    else params.delete("specRanges");
    const search = params.toString();
    const nextUrl = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, "", nextUrl);
    }
  }, [catalogPageNumber, category, discoverySource, page, priceMaximum, priceMinimum, query, selectedAvailability, selectedBrands, selectedNumericSpecRanges, selectedSpecFilters, selectedSubcategories, sortBy]);

  useEffect(() => {
    const restoreFromUrl = () => {
      const params = getInitialSearchParams();
      const requestedPage = params.get("page") ?? "home";
      const nextPage = requestedPage === "catalog" ? "search" : Object.prototype.hasOwnProperty.call(pageNames, requestedPage) ? requestedPage as PageKey : "home";
      setPage(nextPage);
      if (nextPage === "search") {
        setDiscoverySource(getInitialDiscoverySource());
        setCategory(params.get("category") ?? "All gear");
        setSubcategory(params.getAll("subcategory").join("|"));
        setQuery(params.get("q") ?? "");
        setSortBy(getInitialProductSort());
        const requestedCatalogPage = Number(params.get("catalogPage"));
        setCatalogPageNumber(Number.isInteger(requestedCatalogPage) && requestedCatalogPage > 0 ? requestedCatalogPage : 1);
        setSelectedBrands(readUrlList("brand"));
        setSelectedAvailability(readUrlList("availability"));
        setPriceMinimum(readUrlPrice("minPrice"));
        setPriceMaximum(readUrlPrice("maxPrice"));
        setSelectedSpecFilters(readUrlSpecFilters());
        setSelectedNumericSpecRanges(readUrlNumericRanges());
      } else if (nextPage === "product") {
        const productId = Number(params.get("productId"));
        const nextProduct = productsRef.current.find((product) => product.id === productId);
        if (nextProduct) setSelectedProduct(nextProduct);
      }
    };
    window.addEventListener("popstate", restoreFromUrl);
    return () => window.removeEventListener("popstate", restoreFromUrl);
  }, []);

  useLayoutEffect(() => {
    const root = applicationRootRef.current;
    if (!root) return;
    if (page !== "search" || !(role === "Customer" || role === "Business Buyer")) {
      root.style.removeProperty("--za-search-announcement-height");
      root.style.removeProperty("--za-search-header-height");
      root.style.removeProperty("--za-search-nav-height");
      root.style.removeProperty("--za-search-sticky-top");
      root.style.removeProperty("--za-search-workspace-height");
      return;
    }

    const measure = () => {
      const getElement = (selector: string) => root.querySelector<HTMLElement>(selector);
      const getHeight = (element: HTMLElement | null) => element?.getBoundingClientRect().height ?? 0;
      const announcement = getElement(".za-store-utility");
      const header = getElement(".za-topbar");
      const categoryNav = getElement(".za-store-category-nav");
      const announcementHeight = getHeight(announcement);
      const headerHeight = getHeight(header);
      const navHeight = getHeight(categoryNav);
      const chromeHeight = announcementHeight + headerHeight + navHeight;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const stickyTop = chromeHeight + 8;
      const workspaceHeight = Math.max(1, Math.floor(viewportHeight - stickyTop));

      root.style.setProperty("--za-search-announcement-height", `${announcementHeight}px`);
      root.style.setProperty("--za-search-header-height", `${headerHeight}px`);
      root.style.setProperty("--za-search-nav-height", `${navHeight}px`);
      root.style.setProperty("--za-search-sticky-top", `${stickyTop}px`);
      root.style.setProperty("--za-search-workspace-height", `${workspaceHeight}px`);
    };

    measure();
    const observedElements = [".za-store-utility", ".za-topbar", ".za-store-category-nav", ".za-search-breadcrumb", ".za-search-heading-row"]
      .map((selector) => root.querySelector<HTMLElement>(selector))
      .filter((element): element is HTMLElement => !!element);
    const observer = new ResizeObserver(measure);
    observedElements.forEach((element) => observer.observe(element));
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, [category, page, priceMaximum, priceMinimum, products.length, query, role, selectedAvailability, selectedBrands, selectedNumericSpecRanges, selectedSpecFilters]);

  const cartCount = Object.values(cart).reduce((sum, count) => sum + count, 0);
  const cartItems = products.filter((product) => cart[product.id]);
  const subtotal = cartItems.reduce((sum, product) => sum + product.price * cart[product.id], 0);
  const shipping = subtotal >= 2499 ? 0 : 120;
  const discount = couponApplied ? Math.round(subtotal * 0.1) : 0;
  const tax = Math.round((subtotal - discount) * 0.18);
  const total = subtotal + shipping + tax - discount;

  const filteredProducts = useMemo(() => {
    let items = products.filter((product) => {
      const matchesCategory = category === "All gear" || (category === "Life's Deals" ? !!product.original : getTopLevelCategory(product) === category);
      const matchesSearch = `${product.name} ${product.brand} ${product.category} ${product.sku} ${product.specs.map((spec) => spec.join(" ")).join(" ")}`.toLowerCase().includes(query.toLowerCase().trim());
      const matchesAdminCategory = activeCategoryFilter === "All gear" || getTopLevelCategory(product) === activeCategoryFilter;
      return matchesCategory && matchesSearch && matchesAdminCategory;
    });
    if (sortBy === "price-asc") items = [...items].sort((a, b) => a.price - b.price);
    if (sortBy === "price-desc") items = [...items].sort((a, b) => b.price - a.price);
    if (sortBy === "rating") items = [...items].sort((a, b) => b.rating - a.rating);
    return items;
  }, [activeCategoryFilter, category, products, query, sortBy]);

  const sourceProducts = useMemo(() => {
    if (discoverySource === "popular") return popularProducts;
    if (discoverySource !== "search") return products;
    const terms = normalizeProductSearch(query).split(/\s+/).filter(Boolean);
    return products.filter((product) => {
      const searchableText = normalizeProductSearch([
        product.name, product.modelNumber, product.mpn, product.sku, product.brand,
        product.category, product.type, ...product.specs.flatMap(([label, value]) => [label, value]),
      ].filter(Boolean).join(" "));
      return terms.every((term) => searchableText.includes(term));
    });
  }, [discoverySource, popularProducts, products, query]);

  const categoryProducts = useMemo(() => products.filter((product) =>
    sourceProducts.includes(product)
      && (category === "All gear" || (category === "Life's Deals" ? !!product.original : getTopLevelCategory(product) === category))
      && (!selectedSubcategories.length || selectedSubcategories.includes(getProductSubcategory(product)))
  ), [category, products, selectedSubcategories, sourceProducts]);

  const catalogProducts = useMemo(() => {
    const searchTerms = discoverySource === "search" ? normalizeProductSearch(query).split(/\s+/).filter(Boolean) : [];
    let items = categoryProducts.filter((product) => {
      const searchableText = normalizeProductSearch([
        product.name, product.modelNumber, product.mpn, product.sku, product.brand, product.category, product.type,
        ...product.specs.flatMap(([label, value]) => [label, value]),
      ].filter(Boolean).join(" "));
      const matchesSearch = searchTerms.every((term) => searchableText.includes(term));
      const matchesBrand = !selectedBrands.length || selectedBrands.includes(product.brand);
      const availability = product.stock > 0 ? "In stock" : product.preOrder ? "Pre-order" : "Out of stock";
      const matchesAvailability = !selectedAvailability.length || selectedAvailability.includes(availability);
      const matchesPrice = (priceMinimum === null || product.price >= priceMinimum) && (priceMaximum === null || product.price <= priceMaximum);
      const matchesSpecs = Object.entries(selectedSpecFilters).every(([label, values]) =>
        !values.length || values.some((value) => product.specs.some(([productLabel, productValue]) => productLabel === label && productValue === value))
      );
      const matchesNumericSpecs = Object.entries(selectedNumericSpecRanges).every(([label, range]) => {
        if (range.min === null && range.max === null) return true;
        const value = product.specs.find(([productLabel]) => productLabel === label)?.[1];
        const measurement = value ? parseProductMeasurement(value) : null;
        return !!measurement && (range.min === null || measurement.value >= range.min) && (range.max === null || measurement.value <= range.max);
      });
      return matchesSearch && matchesBrand && matchesAvailability && matchesPrice && matchesSpecs && matchesNumericSpecs;
    });
    if (sortBy === "relevance") {
      const normalizedQuery = discoverySource === "search" ? normalizeProductSearch(query) : "";
      const queryTerms = normalizedQuery.split(/\s+/).filter(Boolean);
      const relevance = (product: Product) => {
        if (!normalizedQuery) return 0;
        const sku = normalizeProductSearch(product.sku);
        const model = normalizeProductSearch(`${product.modelNumber ?? ""} ${product.mpn ?? ""}`);
        const name = normalizeProductSearch(product.name);
        const brandAndCategory = normalizeProductSearch(`${product.brand} ${product.category} ${product.type}`);
        const technicalSpecs = normalizeProductSearch(product.specs.flatMap(([label, value]) => [label, value]).join(" "));
        return (sku === normalizedQuery || model === normalizedQuery ? 1000 : `${sku} ${model}`.includes(normalizedQuery) ? 750 : 0)
          + (name === normalizedQuery ? 600 : name.includes(normalizedQuery) ? 450 : 0)
          + (brandAndCategory.includes(normalizedQuery) ? 220 : 0)
          + (technicalSpecs.includes(normalizedQuery) ? 120 : 0)
          + queryTerms.filter((term) => `${sku} ${model} ${name} ${brandAndCategory} ${technicalSpecs}`.includes(term)).length * 10;
      };
      items = [...items].sort((a, b) => relevance(b) - relevance(a) || Number(!!b.bestSeller) - Number(!!a.bestSeller) || b.rating - a.rating);
    }
    if (sortBy === "newest") items = [...items].sort((a, b) => getProductPublicationTime(b) - getProductPublicationTime(a));
    if (sortBy === "price-asc") items = [...items].sort((a, b) => a.price - b.price);
    if (sortBy === "price-desc") items = [...items].sort((a, b) => b.price - a.price);
    if (sortBy === "popular") items = [...items].sort((a, b) => getProductPopularity(b) - getProductPopularity(a) || b.reviews - a.reviews || b.rating - a.rating);
    return items;
  }, [categoryProducts, discoverySource, priceMaximum, priceMinimum, query, selectedAvailability, selectedBrands, selectedNumericSpecRanges, selectedSpecFilters, sortBy]);

  const catalogPageCount = Math.max(1, Math.ceil(catalogProducts.length / CATALOG_PAGE_SIZE));
  const safeCatalogPageNumber = Math.min(catalogPageNumber, catalogPageCount);
  const catalogPageProducts = useMemo(() => catalogProducts.slice(
    (safeCatalogPageNumber - 1) * CATALOG_PAGE_SIZE,
    safeCatalogPageNumber * CATALOG_PAGE_SIZE,
  ), [catalogProducts, safeCatalogPageNumber]);
  useEffect(() => {
    if (previousCatalogContextKey.current === catalogContextKey) return;
    previousCatalogContextKey.current = catalogContextKey;
    setCatalogPageNumber(1);
  }, [catalogContextKey]);
  useEffect(() => {
    if (catalogPageNumber > catalogPageCount) setCatalogPageNumber(catalogPageCount);
  }, [catalogPageCount, catalogPageNumber]);

  const catalogPriceBounds = useMemo(() => ({
    min: Math.min(...(categoryProducts.length ? categoryProducts : products).map((product) => product.price)),
    max: Math.max(...(categoryProducts.length ? categoryProducts : products).map((product) => product.price)),
  }), [categoryProducts, products]);

  const roleLinks = roleMenu[role];
  const isCustomer = role === "Customer" || role === "Business Buyer";
  const primaryHeading = pageNames[page];
  const sections = roleLinks.map((group) => ({ ...group, items: group.items.filter((item) => !(role === "Support" && item.id === "assistant" && page === "assistant")) }));

  function toastMessage(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(""), 2800);
  }
  function raiseOrderSupportTicket(order: StoreOrder) {
    const ticketId = `TKT-${String(Date.now()).slice(-6)}`;
    const ticket: OrderSupportTicket = {
      id: ticketId,
      orderId: order.id,
      customer: order.customer,
      email: customers.find((customer) => customer.name === order.customer)?.email ?? "arjun.m@example.in",
      issue: `Order support · ${order.id}`,
      status: "Open",
      time: "Just now",
    };
    setOrderSupportTickets((current) => [ticket, ...current]);
    setActiveTicket(ticketId);
    toastMessage(`Ticket ${ticketId} raised. Our team will call shortly · ${supportEmail}`);
  }
  function createReplacementRequest(order: StoreOrder, draft: ReplacementDraft) {
    const reference = String(Date.now()).slice(-6);
    const request: ReplacementRequest = {
      id: `RR-${reference}`,
      replacementOrderId: `ZP-R-${reference}`,
      orderId: order.id,
      customer: order.customer,
      product: order.item,
      reason: draft.reason,
      description: draft.description,
      mediaFiles: draft.mediaFiles,
      status: "Request raised",
      submittedAt: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
    };
    setReplacementRequests((current) => [request, ...current]);
    setShowModal("");
    toastMessage(`Replacement request ${request.id} raised. Its tracking is now available.`);
  }
  function selectCatalogCategory(nextCategory: string) {
    setCategory(nextCategory);
    setSubcategory("");
    setSelectedSpecFilters({});
    setSelectedNumericSpecRanges({});
    if (discoverySource === "subcategory") setDiscoverySource("category");
  }
  function selectCatalogSubcategory(nextSubcategory: string) {
    setSubcategory((current) => {
      const currentValues = splitSubcategoryFilter(current);
      return currentValues.includes(nextSubcategory)
        ? currentValues.filter((item) => item !== nextSubcategory).join("|")
        : [...currentValues, nextSubcategory].join("|");
    });
    setSelectedSpecFilters({});
    setSelectedNumericSpecRanges({});
  }
  function toggleSelectedValue(setter: React.Dispatch<React.SetStateAction<string[]>>, value: string) {
    setter((current) => current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value]);
  }
  function clearCatalogFilters() {
    setSelectedBrands([]);
    setSelectedAvailability([]);
    setPriceMinimum(null);
    setPriceMaximum(null);
    setSelectedSpecFilters({});
    setSelectedNumericSpecRanges({});
    if (discoverySource === "category") {
      setSubcategory("");
    } else if (discoverySource !== "subcategory") {
      setCategory("All gear");
      setSubcategory("");
    }
  }
  function scrollToPageTop() {
    window.requestAnimationFrame(() => window.scrollTo({ top: 0, left: 0, behavior: "auto" }));
  }
  function setWorkspace(nextRole: Role) {
    setRole(nextRole);
    setPage(nextRole === "Customer" || nextRole === "Business Buyer" ? "home" : nextRole === "Support" ? "support" : "dashboard");
  }
  function addToCart(product: Product, quantity = 1) {
    setCart((current) => ({ ...current, [product.id]: (current[product.id] || 0) + quantity }));
    toastMessage("Boom! Added to your cart.");
  }
  function toggleWishlist(productId: number) {
    const saved = wishlist.includes(productId);
    setWishlist((current) => saved ? current.filter((id) => id !== productId) : [...current, productId]);
    toastMessage(saved ? "Removed from your wishlist." : "Saved to your wishlist.");
  }
  function openProduct(product: Product) {
    setSelectedProduct(product);
    setSelectedGalleryImage(0);
    setProductQuantity(1);
    setProductInfoTab("details");
    setPincodeChecked(false);
    setPincodeEditing(false);
    setPage("product");
    const params = new URLSearchParams(window.location.search);
    params.set("page", "product");
    params.set("productId", String(product.id));
    window.history.pushState(window.history.state, "", `${window.location.pathname}?${params.toString()}${window.location.hash}`);
    scrollToPageTop();
  }
  function navigateToExplore(context: { source: DiscoverySource; query?: string; category?: string; subcategory?: string }) {
    const nextQuery = context.query?.trim() ?? "";
    const nextCategory = context.category ?? "All gear";
    const nextSubcategory = context.subcategory ?? "";
    const nextSort = getDefaultProductSort(context.source);
    clearCatalogFilters();
    setPage("search");
    setDiscoverySource(context.source);
    setCategory(nextCategory);
    setSubcategory(nextSubcategory);
    setQuery(nextQuery);
    setSortBy(nextSort);
    setCatalogPageNumber(1);
    setFilterDrawerOpen(false);
    setActiveNavCategory(null);

    const params = new URLSearchParams(window.location.search);
    params.set("page", "search");
    params.set("source", context.source);
    if (nextQuery) params.set("q", nextQuery);
    else params.delete("q");
    if (nextCategory !== "All gear") params.set("category", nextCategory);
    else params.delete("category");
    params.delete("subcategory");
    if (nextSubcategory) params.append("subcategory", nextSubcategory);
    params.set("sort", nextSort);
    params.set("catalogPage", "1");
    ["limit", "brand", "availability", "minPrice", "maxPrice", "specs", "specRanges", "productId"].forEach((key) => params.delete(key));
    window.history.pushState(window.history.state, "", `${window.location.pathname}?${params.toString()}${window.location.hash}`);
    scrollToPageTop();
  }
  function navigateToCategory(categoryName: string, childCategory = "") {
    navigateToExplore({
      source: childCategory ? "subcategory" : "category",
      category: categoryName === "Brushless Motors" ? "Motors" : categoryName,
      subcategory: childCategory,
    });
  }
  function routeTo(nextPage: PageKey) {
    if (nextPage === "search") {
      navigateToExplore({ source: "search", query });
      return;
    }
    if (nextPage === "catalog") {
      navigateToExplore({ source: "browse" });
      return;
    }
    setPage(nextPage);
    if (nextPage === "checkout") {
      setCheckoutStep(0);
      setCheckoutBillingSameAsShipping(true);
      setPincodeChecked(false);
      setMockPaymentProcessing(false);
    }
    const params = new URLSearchParams(window.location.search);
    params.set("page", nextPage);
    params.delete("productId");
    window.history.pushState(window.history.state, "", `${window.location.pathname}?${params.toString()}${window.location.hash}`);
    scrollToPageTop();
  }
  function getOrderItems(order: StoreOrder) {
    return order.item.split(/,\s*(?=\d+\s*[×x]\s*)/).map((line, index) => {
      const match = line.match(/^(\d+)\s*[×x]\s*(.+)$/i);
      const requestedName = match?.[2]?.trim() ?? line.trim();
      const simplifyName = (name: string) => name.toLowerCase().replace(/\b(lipo|battery|pack)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
      const simplifiedRequestedName = simplifyName(requestedName);
      const product = products.find((item) => item.name.toLowerCase() === requestedName.toLowerCase())
        ?? products.find((item) => simplifyName(item.name) === simplifiedRequestedName)
        ?? products.find((item) => requestedName.toLowerCase().includes(item.name.toLowerCase()) || item.name.toLowerCase().includes(requestedName.toLowerCase()));
      return {
        key: `${order.id}-${index}`,
        quantity: Number(match?.[1] ?? 1),
        name: product?.name ?? requestedName,
        product: product ?? null,
      };
    });
  }
  function navigateFromAccountMenu(nextPage: PageKey, targetId?: string) {
    setAccountMenuOpen(false);
    if (nextPage === "auth") {
      setAuthMode("login");
      setAuthComplete(false);
      routeTo("auth");
      toastMessage("You’ve signed out of this preview.");
      return;
    }
    routeTo(nextPage);
    if (targetId) {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }));
    }
  }
  function adjustCart(productId: number, delta: number) {
    setCart((current) => {
      const next = { ...current };
      const quantity = (next[productId] || 0) + delta;
      const product = products.find((item) => item.id === productId);
      if (quantity <= 0) delete next[productId];
      else if (product && quantity > product.stock && product.stock > 0) {
        next[productId] = product.stock;
        toastMessage(`Only ${product.stock} left in stock.`);
      } else next[productId] = quantity;
      return next;
    });
  }
  function exportCsv(fileName: string, rows: string[][]) {
    const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
    toastMessage("Your CSV export is ready.");
  }
  function mockChatResponse(text: string): ChatMessage {
    const query = text.toLowerCase();
    const requestedTypes: Product["type"][] = [];
    if (/\b(motor|brushless|kv)\b/.test(query)) requestedTypes.push("motor");
    if (/\b(battery|lipo|mah|4s|6s)\b/.test(query)) requestedTypes.push("battery");
    if (/\b(charger|charging)\b/.test(query)) requestedTypes.push("charger");
    if (/\b(esc|power module|flight stack|module)\b/.test(query)) requestedTypes.push("module");
    if (/\b(drone|fpv|quad)\b/.test(query)) requestedTypes.push("drone");

    let recommendations = requestedTypes.flatMap((type) => {
      let matchingProducts = products.filter((product) => product.type === type);
      if (type === "battery" && /\b6s\b/.test(query)) {
        matchingProducts = matchingProducts.filter((product) => product.specs.some(([, value]) => /\b6s\b/i.test(value)));
      } else if (type === "battery" && /\b4s\b/.test(query)) {
        matchingProducts = matchingProducts.filter((product) => product.specs.some(([, value]) => /\b4s\b/i.test(value)));
      }
      return matchingProducts
        .sort((a, b) => b.rating - a.rating || b.stock - a.stock)
        .slice(0, 1);
    });

    if (!recommendations.length) {
      const ignoredTerms = new Set(["the", "and", "for", "with", "what", "which", "show", "find", "need", "want", "recommend", "please", "about", "from", "your", "this", "that", "product", "products"]);
      const matchedTerms = query.match(/[a-z0-9]+/g) as string[] | null;
      const searchTerms = (matchedTerms ?? []).filter((term: string) => (term.length >= 3 || /^\d+s$/.test(term)) && !ignoredTerms.has(term));
      recommendations = products
        .map((product) => {
          const details = [product.name, product.brand, product.category, product.sku, ...product.specs.flat()].join(" ").toLowerCase();
          return { product, score: searchTerms.reduce((score, term) => score + Number(details.includes(term)), 0) };
        })
        .filter((result) => result.score > 0)
        .sort((a, b) => b.score - a.score || b.product.rating - a.product.rating)
        .slice(0, 2)
        .map((result) => result.product);
    }

    const exactMatchesFound = recommendations.length > 0;
    if (!exactMatchesFound) {
      recommendations = products
        .filter((product) => product.bestSeller)
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 2);
    }

    return {
      role: "assistant",
      text: exactMatchesFound
        ? "Here are the closest matches in the Zeptron catalogue. Open a product card to view its specs, price, and availability."
        : "I couldn’t find an exact match, but these popular products may help. Open a card to explore the details.",
      productIds: recommendations.map((product) => product.id),
    };
  }
  function renderChatMessage(message: ChatMessage, index: number, surface: "floating" | "page") {
    const messageProducts = (message.productIds ?? [])
      .map((id) => products.find((product) => product.id === id))
      .filter((product): product is Product => Boolean(product));
    const messageClass = surface === "floating" ? "za-chat-bubble" : "za-message";
    return <div key={`${surface}-${index}`} className={`${messageClass} ${message.role}`}>
      <span className="za-chat-message-copy">{message.text}</span>
      {messageProducts.map((product) => <button type="button" className="za-chat-product-link" key={product.id} aria-label={`Open ${product.name} product details`} onClick={() => {
        setFloatingAssistantOpen(false);
        setFloatingAssistantExpanded(false);
        openProduct(product);
      }}>
        <span className="za-chat-product-mark"><Package size={14} /></span>
        <span className="za-chat-product-copy"><strong>{product.name}</strong><small>{money(product.price)} · {product.stock > 0 ? "In stock" : product.preOrder ? "Pre-order" : "Out of stock"}</small></span>
        <ArrowUpRight size={14} />
      </button>)}
    </div>;
  }
  function sendChat(message?: string) {
    const text = (message ?? showChatInput).trim();
    if (!text) return;
    setChatMessages((current) => [...current, { role: "user", text }, mockChatResponse(text)]);
    setShowChatInput("");
  }
  function finishCheckout() {
    routeTo("success");
    setCart({});
  }
  function addProduct(product: Product) {
    const isUpdate = products.some((item) => item.id === product.id);
    const id = isUpdate ? product.id : Math.max(0, ...products.map((item) => item.id)) + 1;
    const updatedProduct = { ...product, id };
    setProducts((current) => isUpdate
      ? current.map((item) => item.id === id ? updatedProduct : item)
      : [...current, updatedProduct]);
    setSelectedProduct((current) => current.id === id ? updatedProduct : current);
    setShowModal("");
    toastMessage(isUpdate ? "Product updated in the catalogue." : "Product added to the catalogue.");
  }

  const allNavItems = roleLinks.flatMap((group) => group.items);
  const visiblePageLinks = allNavItems.map((item) => item.id);
  const pageHeader = (title = primaryHeading, subtitle?: string, actions?: React.ReactNode) => <Heading title={title} subtitle={subtitle} actions={actions} />;
  const productCard = (product: Product, badgeOverride?: string, showCatalogueDetails = false) => (
    <article className="za-product-card" key={product.id}>
      <button className="za-product-click" onClick={() => openProduct(product)} aria-label={`View ${product.name}`}><ProductVisual product={product} /><span className="za-card-badge">{badgeOverride ?? (product.bestSeller ? "Best Seller" : product.preOrder ? "Pre-order" : product.original ? "Deal" : "Field favourite")}</span></button>
      <div className="za-product-copy"><small>{product.category} · {product.brand}</small><h3>{product.name}</h3><div className="za-rating"><Star size={12} /><strong>{product.rating}</strong><span>({product.reviews})</span></div>{showCatalogueDetails && <div className="za-catalog-card-details"><small className="za-catalog-sku">Model / SKU: {product.sku}</small><div className="za-catalog-card-specs">{product.specs.slice(0, 3).map(([label, value]) => <span key={label}><b>{label}:</b> {value}</span>)}</div><div className="za-catalog-stock"><Status>{product.stock > 0 ? "In stock" : product.preOrder ? "Pre-order" : "Out of stock"}</Status><small>{product.stock > 0 ? `${product.stock} available` : product.preOrder ? "Available to pre-order" : "Currently unavailable"}</small></div></div>}<div className="za-product-foot"><div><strong>{money(product.price)}</strong>{product.original && <small>Was {money(product.original)} · {Math.round((1 - product.price / product.original) * 100)}% off</small>}</div><button className="za-mini-button" onClick={() => addToCart(product)} aria-label={`Add ${product.name} to cart`}><Plus size={14} /> Add</button></div></div>
      <button className={`za-heart${wishlist.includes(product.id) ? " saved" : ""}`} onClick={() => toggleWishlist(product.id)} aria-label={`${wishlist.includes(product.id) ? "Remove" : "Add"} ${product.name} ${wishlist.includes(product.id) ? "from" : "to"} wishlist`}><Heart size={15} fill={wishlist.includes(product.id) ? "currentColor" : "none"} /></button>
    </article>
  );

  function storeHome() {
    const featuredDeal = products.find((product) => product.original) ?? products[0];
    const weeklyDeals = products.filter((product) => product.original).slice(0, 4);
    return <>
      <HeroComposition className="za-templated-hero" content={hero} sectionTemplate={hero.sectionTemplate} imageUrl={hero.image.startsWith("data:") ? hero.image : hero.image.replace(/^\/__mockup(?=\/)/,"")}
        cta={<PageButton primary onClick={() => navigateToExplore({ source: "browse", category: hero.destination === "All products" ? undefined : hero.destination === "Deals" ? "Life's Deals" : hero.destination })} icon={<ArrowRight size={14} />}>{hero.cta}</PageButton>}
        note={hero.cards.length === 1 ? <><Sparkles size={15} /><span>Built for your next idea</span></> : undefined}>
        {hero.cards.length > 1 ? <div className="za-hero-controls" aria-label="Hero slideshow controls">
          <button onClick={() => hero.select((hero.index - 1 + hero.cards.length) % hero.cards.length)} aria-label="Previous hero card">‹</button>
          <span>{hero.index + 1} / {hero.cards.length}</span>
          <button onClick={() => hero.select((hero.index + 1) % hero.cards.length)} aria-label="Next hero card">›</button>
          <button onClick={() => hero.setPaused(!hero.paused)} aria-label={hero.paused ? "Play hero slideshow" : "Pause hero slideshow"}>{hero.paused ? "Play" : "Pause"}</button>
        </div> : null}
      </HeroComposition>

      <nav className="za-home-categories" aria-label="Shop by category">
        {[{ id: "all-gear", name: "All gear", label: "All gear", visible: true, image: "" }, ...appliedHomeCategories.filter(item => item.visible)].map((item) => <button key={item.id} className={`za-home-category${category === item.name ? " active" : ""}`} onClick={() => item.name === "All gear" ? navigateToExplore({ source: "browse" }) : navigateToCategory(item.name)}>
          <span className="za-home-category-icon">{item.image ? <img className="za-home-category-art" src={item.image} alt="" /> : <Layers3 size={24} />}</span><strong>{item.label || item.name}</strong>
        </button>)}
        <button className="za-home-category za-home-category-all" onClick={() => routeTo("categories")}><span className="za-home-category-icon"><ArrowRight size={23} /></span><strong>View all</strong></button>
      </nav>

      <section className="za-banner za-home-quote"><div className="za-banner-icon"><Layers3 size={19} /></div><div style={{ flex: 1 }}><strong>Building for a fleet or a very specific idea?</strong><p>Get bulk pricing, compatibility checks, and a clear quote from our build desk.</p></div><PageButton primary onClick={() => routeTo("quotes")}>Talk to the build desk <ArrowRight size={13} /></PageButton></section>

      <section className="za-home-section">
        <div className="za-home-section-head"><div><div className="za-eyebrow">A good time to tinker</div><h2>Today’s Deal</h2></div><button className="za-link-button" onClick={() => navigateToCategory("Life's Deals")}>View all <ArrowRight size={13} /></button></div>
        <article className="za-today-deal">
          <div className="za-today-deal-copy"><span className="za-deal-kicker"><Zap size={13} /> Limited-time deal</span><div className="za-home-timer"><Clock3 size={14} /><b>05</b>:<b>42</b>:<b>19</b><small>left</small></div><h3>{featuredDeal.name}</h3><p>Reliable gear for your next build. While this offer lasts.</p><div className="za-today-price"><del>{money(featuredDeal.original ?? featuredDeal.price)}</del><strong>{money(featuredDeal.price)}</strong></div><PageButton primary onClick={() => openProduct(featuredDeal)}>Shop today’s deal <ArrowRight size={13} /></PageButton></div>
          <button className="za-today-deal-art" aria-label={`View ${featuredDeal.name}`} onClick={() => openProduct(featuredDeal)}><ProductVisual product={featuredDeal} large /><span className="za-discount-badge">{Math.round((1 - featuredDeal.price / (featuredDeal.original ?? featuredDeal.price)) * 100)}% off</span></button>
        </article>
      </section>

      <section className="za-home-section">
        <div className="za-home-section-head"><div><div className="za-eyebrow">Fresh picks for your next build</div><h2>This Week’s Deals</h2></div><button className="za-link-button" onClick={() => navigateToCategory("Life's Deals")}>View all <ArrowRight size={13} /></button></div>
        <div className="za-week-deal-grid">{weeklyDeals.map((product) => <article className="za-week-deal-card" key={product.id}>
          <button className="za-week-deal-image" onClick={() => openProduct(product)} aria-label={`View ${product.name}`}><ProductVisual product={product} /><span className="za-discount-badge">{Math.round((1 - product.price / (product.original ?? product.price)) * 100)}% off</span></button>
          <div className="za-week-deal-copy"><h3>{product.name}</h3><div><strong>{money(product.price)}</strong><del>{money(product.original ?? product.price)}</del><button className="za-week-cart" onClick={() => addToCart(product)} aria-label={`Add ${product.name} to cart`}><ShoppingCart size={14} /></button></div></div>
        </article>)}</div>
      </section>

      <section className="za-home-section">
        <div className="za-home-section-head"><div><div className="za-eyebrow">Trusted by curious builders</div><h2>Popular Products</h2><p>Customer favorites for workbenches, workshops and weekends.</p></div><div className="za-home-section-tools"><button className="za-link-button" onClick={() => navigateToExplore({ source: "popular" })}>View all <ArrowRight size={13} /></button><div className="za-home-carousel-actions"><button aria-label="Scroll products left" onClick={() => document.getElementById("za-popular-products")?.scrollBy({ left: -280, behavior: "smooth" })}><ChevronLeft size={16} /></button><button aria-label="Scroll products right" onClick={() => document.getElementById("za-popular-products")?.scrollBy({ left: 280, behavior: "smooth" })}><ChevronRight size={16} /></button></div></div></div>
        <div className="za-product-grid za-popular-products" id="za-popular-products">{popularProducts.slice(0, 8).map((product) => productCard(product, product.bestSeller ? "Best Seller" : undefined))}</div>
      </section>

      <section className="za-home-section">
        <div className="za-home-section-head"><div><div className="za-eyebrow">Keep exploring</div><h2>Discover More Products</h2></div><div className="za-home-section-tools"><button className="za-link-button" onClick={() => navigateToExplore({ source: "discover" })}>View all <ArrowRight size={13} /></button><div className="za-home-carousel-actions"><button aria-label="Scroll discovery products left" onClick={() => document.getElementById("za-discover-products")?.scrollBy({ left: -260, behavior: "smooth" })}><ChevronLeft size={16} /></button><button aria-label="Scroll discovery products right" onClick={() => document.getElementById("za-discover-products")?.scrollBy({ left: 260, behavior: "smooth" })}><ChevronRight size={16} /></button></div></div></div>
        <div className="za-discover-products" id="za-discover-products">{products.map((product) => <button className="za-discover-card" key={product.id} onClick={() => openProduct(product)}><ProductVisual product={product} /><strong>{product.name}</strong><span>{money(product.price)}</span></button>)}</div>
      </section>

      <section className="za-home-benefits" aria-label="Shopping benefits">
        <div><span><Truck size={19} /></span><strong>Fast Dispatch</strong><small>Tracked delivery options at checkout</small></div>
        <div><span><ShieldCheck size={19} /></span><strong>Secure Payments</strong><small>Safe checkout, every time</small></div>
        <div><span><LifeBuoy size={19} /></span><strong>Expert Support</strong><small>Help when you need it</small></div>
        <div><span><RotateCcw size={19} /></span><strong>Easy Replacements</strong><small>Helpful, clear support</small></div>
      </section>
    </>;
  }

  function categoriesOverviewPage() {
    const changePage = (nextPage: number) => {
      if (nextPage < 1 || nextPage > categoryPageCount || nextPage === categoryListingPage) return;
      pendingCategoryScroll.current = true;
      setCategoryListingPage(nextPage);
    };
    return <>
      <nav className="za-search-breadcrumb" aria-label="Breadcrumb"><button type="button" onClick={() => routeTo("home")}>Home</button><ChevronRight size={12} /><span>Categories</span></nav>
      <header className="za-category-overview-heading">
        <div className="za-eyebrow">Shop the right part, faster</div>
        <h1>Explore Categories</h1>
        <p>Browse by product family, platform and use-case.</p>
      </header>
      <div className="za-category-content" ref={categoryContentRef}>
        {categorySections.length ? <div className="za-category-section-list">
          {visibleCategorySections.map((section, index) => {
            const trackId = `za-category-track-${categoryListingPage}-${index}`;
            const sectionNumber = (categoryListingPage - 1) * CATEGORY_PAGE_SIZE + index + 1;
            return <section className="za-category-section" key={section.name} aria-labelledby={`za-category-title-${sectionNumber}`}>
              <div className="za-category-feature">
                <div className="za-category-feature-art">
                  <img src={getCategoryImage(section.type)} alt={`${section.name} product selection`} loading="eager" />
                  <span>{String(sectionNumber).padStart(2, "0")}</span>
                </div>
                <div className="za-category-feature-copy">
                  <span className="za-category-feature-kicker">Category {String(sectionNumber).padStart(2, "0")}</span>
                  <h2 id={`za-category-title-${sectionNumber}`}>{section.name}</h2>
                  <p>{section.description}</p>
                  <span className="za-category-feature-meta">{section.items.length} {section.items.some((item) => item.subcategory) ? "subcategories" : "sample picks"} · {section.products.length ? `${section.products.length} catalogue samples` : "taxonomy preview"}</span>
                  <button className="za-category-view-products" onClick={() => navigateToCategory(section.name)}>View All Products <ArrowRight size={13} /></button>
                </div>
              </div>
              <div className={`za-category-carousel-wrap${categoryCarouselStates[trackId]?.left || categoryCarouselStates[trackId]?.right ? " has-scroll" : ""}`}>
                <div className="za-category-carousel-heading"><strong>{section.items.some((item) => item.subcategory) ? "Subcategories & use-cases" : "Available products"}</strong><span>Scroll to explore</span></div>
                {categoryCarouselStates[trackId]?.left && <button type="button" className="za-category-carousel-arrow left" aria-label={`Scroll ${section.name} subcategories left`} onClick={() => document.getElementById(trackId)?.scrollBy({ left: -260, behavior: "smooth" })}><ChevronLeft size={15} /></button>}
                <div className={`za-category-carousel${section.items.length <= 2 ? ` za-category-carousel-sparse-${section.items.length}` : ""}`} id={trackId} aria-label={`${section.name} subcategories and products`}>
                  {section.items.map((item) => <button type="button" className="za-category-carousel-card" key={item.key} onClick={() => item.subcategory ? navigateToCategory(section.name, item.subcategory) : item.product && openProduct(item.product)}>
                    {item.subcategory
                      ? <span className="za-category-carousel-image is-subcategory"><Layers3 size={17} /></span>
                      : <span className="za-category-carousel-image"><img src={getCategoryImage(item.product?.type ?? section.type)} alt="" loading="lazy" /></span>}
                    <span className="za-category-carousel-group">{item.group}</span>
                    <span className="za-category-carousel-label">{item.label}</span>
                  </button>)}
                </div>
                {categoryCarouselStates[trackId]?.right && <button type="button" className="za-category-carousel-arrow right" aria-label={`Scroll ${section.name} subcategories right`} onClick={() => document.getElementById(trackId)?.scrollBy({ left: 260, behavior: "smooth" })}><ChevronRight size={15} /></button>}
              </div>
            </section>;
          })}
        </div> : <div className="za-category-empty"><Layers3 size={22} /><strong>No categories to show yet</strong><span>Categories will appear here when products are added to the catalogue.</span><PageButton primary onClick={() => routeTo("home")}>Return to shop</PageButton></div>}
        {categoryPageCount > 1 && <nav className="za-category-pagination" aria-label="Category pages">
          <button type="button" className="za-category-page-direction" disabled={categoryListingPage === 1} onClick={() => changePage(categoryListingPage - 1)}><ChevronLeft size={14} />Previous</button>
          <div className="za-category-page-numbers">
            {Array.from({ length: categoryPageCount }, (_, index) => index + 1).map((pageNumber) => <button type="button" key={pageNumber} aria-label={`Page ${pageNumber}`} aria-current={categoryListingPage === pageNumber ? "page" : undefined} className={categoryListingPage === pageNumber ? "active" : ""} onClick={() => changePage(pageNumber)}>{pageNumber}</button>)}
          </div>
          <button type="button" className="za-category-page-direction" disabled={categoryListingPage === categoryPageCount} onClick={() => changePage(categoryListingPage + 1)}>Next<ChevronRight size={14} /></button>
          <span className="za-category-page-status" aria-live="polite">Page {categoryListingPage} of {categoryPageCount}</span>
        </nav>}
      </div>
    </>;
  }

  function catalogPage() {
    const availableCategories = [...new Set(sourceProducts.map(getTopLevelCategory))].sort();
    const categoryChoices = ["All gear", ...availableCategories, ...(sourceProducts.some((product) => product.original) ? ["Life's Deals"] : [])];
    const subcategoryChoices = [...new Set(sourceProducts
      .filter((product) => category !== "All gear" && category !== "Life's Deals" && getTopLevelCategory(product) === category)
      .map(getProductSubcategory)
      .filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const brandOptions = [...new Set(categoryProducts.map((product) => product.brand))]
      .sort((a, b) => a.localeCompare(b))
      .map((brand) => ({ brand, count: categoryProducts.filter((product) => product.brand === brand).length }));
    const availabilityOptions = ["In stock", "Out of stock", "Pre-order"].map((label) => ({
      label,
      count: categoryProducts.filter((product) => product.stock > 0 ? label === "In stock" : product.preOrder ? label === "Pre-order" : label === "Out of stock").length,
    })).filter((option) => option.count > 0);
    const specValueMaps = new Map<string, Map<string, number>>();
    categoryProducts.forEach((product) => {
      product.specs.forEach(([label, value]) => {
        if (!specValueMaps.has(label)) specValueMaps.set(label, new Map());
        const values = specValueMaps.get(label)!;
        values.set(value, (values.get(value) ?? 0) + 1);
      });
    });
    const specFilters = [...specValueMaps.entries()].map(([label, counts]) => {
      const options = [...counts.entries()].map(([value, count]) => ({ value, count }));
      const measurements = options.map((option) => parseProductMeasurement(option.value));
      const numericMeasurements = measurements.filter((measurement): measurement is NonNullable<typeof measurement> => !!measurement);
      const firstMeasurement = numericMeasurements[0];
      const numeric = !!firstMeasurement && numericMeasurements.length === options.length && options.length > 1
        && numericMeasurements.every((measurement) => measurement.unit.toLowerCase() === firstMeasurement.unit.toLowerCase());
      return {
        label,
        options,
        numeric,
        unit: numeric ? firstMeasurement.unit : "",
        min: numeric ? Math.min(...numericMeasurements.map((measurement) => measurement.value)) : 0,
        max: numeric ? Math.max(...numericMeasurements.map((measurement) => measurement.value)) : 0,
      };
    }).sort((a, b) => a.label.localeCompare(b.label));
    const activeFilterCount = selectedBrands.length + selectedAvailability.length
      + Number(priceMinimum !== null) + Number(priceMaximum !== null)
      + Object.values(selectedSpecFilters).reduce((count, values) => count + values.length, 0)
      + Object.values(selectedNumericSpecRanges).filter((range) => range.min !== null || range.max !== null).length
      + Number(category !== "All gear") + selectedSubcategories.length;
    const clearableFilterCount = selectedBrands.length + selectedAvailability.length
      + Number(priceMinimum !== null) + Number(priceMaximum !== null)
      + Object.values(selectedSpecFilters).reduce((count, values) => count + values.length, 0)
      + Object.values(selectedNumericSpecRanges).filter((range) => range.min !== null || range.max !== null).length
      + Number(category !== "All gear" && discoverySource !== "category" && discoverySource !== "subcategory")
      + (discoverySource !== "subcategory" ? selectedSubcategories.length : 0);

    function updateNumericSpecRange(label: string, edge: "min" | "max", value: number | null) {
      setSelectedNumericSpecRanges((current) => ({
        ...current,
        [label]: { min: current[label]?.min ?? null, max: current[label]?.max ?? null, [edge]: value },
      }));
    }
    function renderAccordion(instance: string, key: string, title: string, content: React.ReactNode) {
      const isOpen = openFilterGroups[key] ?? false;
      return <section className="za-filter-group" key={`${instance}-${key}`}>
        <button type="button" className="za-filter-group-toggle" aria-expanded={isOpen} aria-controls={`${instance}-facet-${key}`} onClick={() => setOpenFilterGroups((current) => ({ ...current, [key]: !isOpen }))}>
          <span>{title}</span><ChevronDown size={14} className={isOpen ? "open" : ""} />
        </button>
        {isOpen && <div className="za-filter-group-content" id={`${instance}-facet-${key}`}>{content}</div>}
      </section>;
    }
    function renderFilterPanel(instance: string) {
      return <div className="za-filter-panel">
        <div className="za-filter-panel-head"><div><span>FILTER PRODUCTS</span><small>{activeFilterCount ? `${activeFilterCount} selected` : "Refine your results"}</small></div><button type="button" onClick={clearCatalogFilters}>Clear All</button></div>
        <div className="za-filter-groups-scroll">
        {renderAccordion(instance, "category", "Category", <div className="za-filter-options za-category-filter-options">{categoryChoices.map((option) => <div className="za-category-filter-item" key={option}>
          <button type="button" className={`za-category-option${category === option ? " selected" : ""}`} aria-pressed={category === option} onClick={() => selectCatalogCategory(option)}><span>{option}</span><small>{option === "All gear" ? sourceProducts.length : option === "Life's Deals" ? sourceProducts.filter((product) => product.original).length : sourceProducts.filter((product) => getTopLevelCategory(product) === option).length}</small></button>
          {category === option && subcategoryChoices.length > 0 && <div className="za-category-subcategory-list" aria-label={`${option} subcategories`}>
            <span className="za-category-subcategory-label">Subcategories</span>
            {subcategoryChoices.map((subOption) => <label className="za-subcategory-filter-option" key={subOption}>
              <input type="checkbox" checked={selectedSubcategories.includes(subOption)} onChange={() => selectCatalogSubcategory(subOption)} />
              <span>{subOption}</span>
              <small>{sourceProducts.filter((product) => getTopLevelCategory(product) === category && getProductSubcategory(product) === subOption).length}</small>
            </label>)}
          </div>}
        </div>)}</div>)}
        {brandOptions.length > 0 && renderAccordion(instance, "brand", "Brand / Manufacturer", <div className="za-brand-filter">
          <div className="za-filter-options">{brandOptions.map(({ brand, count }) => <label className="za-filter-option" key={brand}><input type="checkbox" checked={selectedBrands.includes(brand)} onChange={() => toggleSelectedValue(setSelectedBrands, brand)} /><span>{brand}</span><small>{count}</small></label>)}</div>
        </div>)}
        {categoryProducts.length > 0 && renderAccordion(instance, "price", "Price Range", <div className="za-price-filter">
          <div className="za-price-inputs"><label><span>Min price</span><div><b>₹</b><input type="number" min={catalogPriceBounds.min} max={priceMaximum ?? catalogPriceBounds.max} step={100} value={priceMinimum ?? ""} placeholder={`${catalogPriceBounds.min}`} onChange={(event) => setPriceMinimum(event.target.value === "" ? null : Math.min(Number(event.target.value), priceMaximum ?? catalogPriceBounds.max))} /></div></label><label><span>Max price</span><div><b>₹</b><input type="number" min={priceMinimum ?? catalogPriceBounds.min} max={catalogPriceBounds.max} step={100} value={priceMaximum ?? ""} placeholder={`${catalogPriceBounds.max}`} onChange={(event) => setPriceMaximum(event.target.value === "" ? null : Math.max(Number(event.target.value), priceMinimum ?? catalogPriceBounds.min))} /></div></label></div>
          <label className="za-price-range"><span>From {money(priceMinimum ?? catalogPriceBounds.min)}</span><input type="range" min={catalogPriceBounds.min} max={catalogPriceBounds.max} step={100} value={Math.min(priceMinimum ?? catalogPriceBounds.min, priceMaximum ?? catalogPriceBounds.max)} aria-label="Minimum price range" onChange={(event) => setPriceMinimum(Math.min(Number(event.target.value), priceMaximum ?? catalogPriceBounds.max))} /></label>
          <label className="za-price-range"><span>Up to {money(priceMaximum ?? catalogPriceBounds.max)}</span><input type="range" min={catalogPriceBounds.min} max={catalogPriceBounds.max} step={100} value={Math.max(priceMaximum ?? catalogPriceBounds.max, priceMinimum ?? catalogPriceBounds.min)} aria-label="Maximum price range" onChange={(event) => setPriceMaximum(Math.max(Number(event.target.value), priceMinimum ?? catalogPriceBounds.min))} /></label>
        </div>)}
        {availabilityOptions.length > 0 && renderAccordion(instance, "availability", "Availability", <div className="za-filter-options">{availabilityOptions.map(({ label, count }) => <label className="za-filter-option" key={label}><input type="checkbox" checked={selectedAvailability.includes(label)} onChange={() => toggleSelectedValue(setSelectedAvailability, label)} /><span>{label}</span><small>{count}</small></label>)}</div>)}
        {specFilters.map((filter) => renderAccordion(instance, `spec-${filter.label}`, filter.label, filter.numeric
          ? <div className="za-spec-range-filter">
            <div className="za-spec-range-summary"><span>{filter.label}</span><small>{filter.unit}</small></div>
            <div className="za-price-inputs"><label><span>Min {filter.unit}</span><div><input type="number" min={filter.min} max={selectedNumericSpecRanges[filter.label]?.max ?? filter.max} step="any" value={selectedNumericSpecRanges[filter.label]?.min ?? ""} placeholder={`${filter.min}`} onChange={(event) => updateNumericSpecRange(filter.label, "min", event.target.value === "" ? null : Math.min(Number(event.target.value), selectedNumericSpecRanges[filter.label]?.max ?? filter.max))} /></div></label><label><span>Max {filter.unit}</span><div><input type="number" min={selectedNumericSpecRanges[filter.label]?.min ?? filter.min} max={filter.max} step="any" value={selectedNumericSpecRanges[filter.label]?.max ?? ""} placeholder={`${filter.max}`} onChange={(event) => updateNumericSpecRange(filter.label, "max", event.target.value === "" ? null : Math.max(Number(event.target.value), selectedNumericSpecRanges[filter.label]?.min ?? filter.min))} /></div></label></div>
            <label className="za-price-range"><span>At least {selectedNumericSpecRanges[filter.label]?.min ?? filter.min} {filter.unit}</span><input type="range" min={filter.min} max={filter.max} step="any" value={Math.min(selectedNumericSpecRanges[filter.label]?.min ?? filter.min, selectedNumericSpecRanges[filter.label]?.max ?? filter.max)} aria-label={`Minimum ${filter.label}`} onChange={(event) => updateNumericSpecRange(filter.label, "min", Math.min(Number(event.target.value), selectedNumericSpecRanges[filter.label]?.max ?? filter.max))} /></label>
            <label className="za-price-range"><span>Up to {selectedNumericSpecRanges[filter.label]?.max ?? filter.max} {filter.unit}</span><input type="range" min={filter.min} max={filter.max} step="any" value={Math.max(selectedNumericSpecRanges[filter.label]?.max ?? filter.max, selectedNumericSpecRanges[filter.label]?.min ?? filter.min)} aria-label={`Maximum ${filter.label}`} onChange={(event) => updateNumericSpecRange(filter.label, "max", Math.max(Number(event.target.value), selectedNumericSpecRanges[filter.label]?.min ?? filter.min))} /></label>
          </div>
          : <div className="za-filter-options">{filter.options.map(({ value, count }) => <label className="za-filter-option" key={value}><input type="checkbox" checked={(selectedSpecFilters[filter.label] ?? []).includes(value)} onChange={() => setSelectedSpecFilters((current) => { const values = current[filter.label] ?? []; return { ...current, [filter.label]: values.includes(value) ? values.filter((item) => item !== value) : [...values, value] }; })} /><span>{value}</span><small>{count}</small></label>)}</div>
        ))}
        <p className="za-filter-data-note">Only filters supported by this category’s product data are shown.</p>
        </div>
      </div>;
    }

    const totalSelected = activeFilterCount + Number(discoverySource === "search" && !!query.trim());
    const pageTitle = discoverySource === "search"
      ? "Search Results"
      : discoverySource === "popular"
        ? "Popular Products"
        : discoverySource === "discover"
          ? "Discover More Products"
          : selectedSubcategories.length === 1
            ? selectedSubcategories[0]
            : selectedSubcategories.length > 1
              ? `${selectedSubcategories.length} subcategories`
              : category !== "All gear" ? category : "All Products";
    const breadcrumbSegments = discoverySource === "search"
      ? ["Search Results", ...(category !== "All gear" ? [category] : []), ...selectedSubcategories]
      : discoverySource === "popular"
        ? ["Popular Products"]
        : discoverySource === "discover"
          ? ["Discover More Products"]
          : selectedSubcategories.length
            ? [category, ...selectedSubcategories]
            : category === "All gear" ? ["All Products"] : [category];
    const visibleProducts = catalogPageProducts;
    const firstVisibleProduct = catalogProducts.length ? (safeCatalogPageNumber - 1) * CATALOG_PAGE_SIZE + 1 : 0;
    const lastVisibleProduct = Math.min(safeCatalogPageNumber * CATALOG_PAGE_SIZE, catalogProducts.length);
    function changeCatalogPage(nextPage: number) {
      if (nextPage < 1 || nextPage > catalogPageCount || nextPage === safeCatalogPageNumber) return;
      setCatalogPageNumber(nextPage);
      window.requestAnimationFrame(() => document.querySelector(".za-search-breadcrumb")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
    return <>
      <nav className="za-search-breadcrumb" aria-label="Breadcrumb">
        <button type="button" onClick={() => routeTo("home")}>Home</button>
        {breadcrumbSegments.map((segment, index) => <Fragment key={`${segment}-${index}`}><ChevronRight size={12} /><span>{segment}</span></Fragment>)}
      </nav>
      <div className="za-search-heading-row">
        <div className="za-search-page-heading"><h1>{pageTitle}</h1><p>{catalogProducts.length} {catalogProducts.length === 1 ? "product" : "products"} found</p></div>
        <div className="za-search-sort-row">
          <button type="button" className="za-open-filters" onClick={() => setFilterDrawerOpen(true)}><SlidersHorizontal size={14} /> Filters{activeFilterCount > 0 && <span>{activeFilterCount}</span>}</button>
          <label className="za-sort-control"><span>Sort by</span><select className="za-sort" aria-label="Sort products" value={sortBy} onChange={(event) => setSortBy(event.target.value as ProductSort)}><option value="relevance">Relevance</option><option value="popular">Popularity – High to Low</option><option value="newest">Newest First</option><option value="price-asc">Price – Low to High</option><option value="price-desc">Price – High to Low</option></select></label>
        </div>
      </div>
      <div className="za-catalog-layout">
        <aside className="za-filter-sidebar">{renderFilterPanel("desktop")}</aside>
        <section className="za-catalog-results" aria-label="Product search results">
          {totalSelected > 0 && <div className="za-active-filter-chips" aria-label="Active filters">
            {category !== "All gear" && <button type="button" onClick={() => { selectCatalogCategory("All gear"); if (discoverySource === "category" || discoverySource === "subcategory") setDiscoverySource("browse"); }}>{category}<X size={12} /></button>}
            {selectedSubcategories.map((item) => <button type="button" key={item} onClick={() => { selectCatalogSubcategory(item); if (discoverySource === "subcategory") setDiscoverySource("category"); }}>{item}<X size={12} /></button>)}
            {discoverySource === "search" && query.trim() && <button type="button" onClick={() => setQuery("")}>Search: {query}<X size={12} /></button>}
            {selectedBrands.map((brand) => <button type="button" key={brand} onClick={() => setSelectedBrands((current) => current.filter((item) => item !== brand))}>{brand}<X size={12} /></button>)}
            {selectedAvailability.map((availability) => <button type="button" key={availability} onClick={() => setSelectedAvailability((current) => current.filter((item) => item !== availability))}>{availability}<X size={12} /></button>)}
            {priceMinimum !== null && <button type="button" onClick={() => setPriceMinimum(null)}>From {money(priceMinimum)}<X size={12} /></button>}
            {priceMaximum !== null && <button type="button" onClick={() => setPriceMaximum(null)}>Up to {money(priceMaximum)}<X size={12} /></button>}
            {Object.entries(selectedSpecFilters).flatMap(([label, values]) => values.map((value) => <button type="button" key={`${label}-${value}`} onClick={() => setSelectedSpecFilters((current) => ({ ...current, [label]: (current[label] ?? []).filter((item) => item !== value) }))}>{label}: {value}<X size={12} /></button>))}
            {Object.entries(selectedNumericSpecRanges).map(([label, range]) => (range.min !== null || range.max !== null) && <button type="button" key={label} onClick={() => setSelectedNumericSpecRanges((current) => ({ ...current, [label]: { min: null, max: null } }))}>{label}: {range.min ?? "Any"}–{range.max ?? "Any"}<X size={12} /></button>)}
            {clearableFilterCount > 0 && <button type="button" className="za-clear-all-inline" onClick={clearCatalogFilters}>Clear All</button>}
          </div>}
          <div className="za-product-grid za-catalog-product-grid">{visibleProducts.length ? visibleProducts.map((product) => productCard(product, undefined, true)) : <div className="za-empty za-catalog-empty"><Search size={24} /><strong>No products match these filters.</strong>Try clearing one or more filters, or search by a model, brand, or specification.<PageButton onClick={() => { clearCatalogFilters(); setQuery(""); selectCatalogCategory("All gear"); setDiscoverySource("browse"); }}>Clear filters and search</PageButton></div>}</div>
          <div className="za-table-note"><ShieldCheck size={14} /> Product specs, stock status, and prices are shown from the available catalogue data.</div>
          {!!catalogProducts.length && <nav className="za-search-pagination" aria-label="Search result pages">
            <div className="za-search-pagination-count"><strong>{firstVisibleProduct}–{lastVisibleProduct}</strong><span>of {catalogProducts.length} products</span></div>
            <div className="za-search-pagination-controls">
              <button type="button" aria-label="Previous results page" disabled={safeCatalogPageNumber === 1} onClick={() => changeCatalogPage(safeCatalogPageNumber - 1)}><ChevronLeft size={14} /><span>Previous</span></button>
              <div className="za-search-page-numbers">{Array.from({ length: catalogPageCount }, (_, index) => index + 1).map((pageNumber) => <button type="button" key={pageNumber} aria-label={`Page ${pageNumber}`} aria-current={safeCatalogPageNumber === pageNumber ? "page" : undefined} className={safeCatalogPageNumber === pageNumber ? "active" : ""} onClick={() => changeCatalogPage(pageNumber)}>{pageNumber}</button>)}</div>
              <button type="button" aria-label="Next results page" disabled={safeCatalogPageNumber === catalogPageCount} onClick={() => changeCatalogPage(safeCatalogPageNumber + 1)}><span>Next</span><ChevronRight size={14} /></button>
            </div>
          </nav>}
        </section>
      </div>
      {filterDrawerOpen && <div className="za-filter-drawer-backdrop" role="presentation" onClick={() => setFilterDrawerOpen(false)}>
        <aside className="za-filter-drawer" role="dialog" aria-modal="true" aria-label="Product filters" onClick={(event) => event.stopPropagation()}>
          <div className="za-filter-drawer-head"><strong>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</strong><button type="button" aria-label="Close filters" onClick={() => setFilterDrawerOpen(false)}><X size={18} /></button></div>
          {renderFilterPanel("mobile")}
          <div className="za-filter-drawer-actions"><button type="button" onClick={clearCatalogFilters}>Clear All</button><PageButton primary onClick={() => setFilterDrawerOpen(false)}>Show {catalogProducts.length} results</PageButton></div>
        </aside>
      </div>}
    </>;
  }

  function productPage() {
    const galleryPositions = ["67% center", "58% 46%", "74% 48%", "62% 56%"];
    const otherProducts = products.filter((item) => item.id !== selectedProduct.id);
    const relatedProducts = [
      ...otherProducts.filter((item) => item.category === selectedProduct.category || item.type === selectedProduct.type),
      ...otherProducts.filter((item) => item.category !== selectedProduct.category && item.type !== selectedProduct.type),
    ].slice(0, 4);
    const relatedProductIds = new Set(relatedProducts.map((item) => item.id));
    const suggestedProducts = [...otherProducts].filter((item) => !relatedProductIds.has(item.id)).sort((a, b) => Number(!!b.bestSeller) - Number(!!a.bestSeller) || b.rating - a.rating).slice(0, 5);
    const priceBreakdown = getProductPriceBreakdown(selectedProduct);
    const cartProduct = { ...selectedProduct, price: priceBreakdown.customerPrice };
    const discountPercent = selectedProduct.original ? Math.round((1 - priceBreakdown.customerPrice / selectedProduct.original) * 100) : 0;
    const customerReviews = [
      {
        id: "review-arjun-mehta",
        author: "Arjun Mehta",
        initials: "AM",
        title: "A clean build and flies exactly as expected.",
        body: `The setup notes were clear and the ${selectedProduct.name} integrated neatly into my build. The team helped me check compatibility before I ordered, and everything arrived carefully packed.`,
        rating: 5,
        date: "18 Oct 2026",
        verified: true,
        photos: selectedProduct.type === "drone" ? [
          { src: "/images/zeptron-complete-review-workbench.jpg", alt: "FPV drone set up on a hobby workbench" },
          { src: "/images/zeptron-complete-review-field.jpg", alt: "FPV drone ready for a field session" },
          { src: "/images/zeptron-complete-review-detail.jpg", alt: "Close-up of the FPV drone camera and frame" },
        ] : [],
      },
      {
        id: "review-sana-kulkarni",
        author: "Sana Kulkarni",
        initials: "SK",
        title: "Solid choice for a first serious build.",
        body: "The product information was specific enough to compare parts properly. Performance has been reliable through several weekend sessions.",
        rating: 4.7,
        date: "04 Oct 2026",
        verified: true,
        photos: [],
      },
      {
        id: "review-nikhil-rao",
        author: "Nikhil Rao",
        initials: "NR",
        title: "Helpful support and thoughtful packing.",
        body: "I asked a compatibility question before buying and got a clear answer. The product matched the listing and was ready to use after a quick setup.",
        rating: 4.8,
        date: "26 Sep 2026",
        verified: true,
        photos: [],
      },
      {
        id: "review-mira-iyer",
        author: "Mira Iyer",
        initials: "MI",
        title: "Exactly what I needed for the workshop.",
        body: "Good build quality and a useful spec sheet. I would have liked a longer cable, but the product itself has worked consistently.",
        rating: 4.6,
        date: "12 Sep 2026",
        verified: true,
        photos: [],
      },
      {
        id: "review-isha-bose",
        author: "Isha Bose",
        initials: "IB",
        title: "Well documented and easy to pair.",
        body: "The listed measurements made it easy to confirm fit before ordering. Delivery updates were clear from dispatch through arrival.",
        rating: 4.9,
        date: "30 Aug 2026",
        verified: true,
        photos: [],
      },
    ];
    const activeReview = customerReviews.find((review) => review.id === activeReviewId) ?? null;
    const specificationRows = [
      ...selectedProduct.specs,
      ["Model / SKU", selectedProduct.sku],
      ["Brand", selectedProduct.brand],
      ["Category", selectedProduct.category],
      ["Availability", selectedProduct.stock > 0 ? `${selectedProduct.stock} in stock` : "Pre-order"],
    ];
    const productTabs: { id: ProductInfoTab; label: string }[] = [
      { id: "details", label: "Product Details" },
      { id: "specifications", label: "Specifications" },
      { id: "reviews", label: "Ratings & Reviews" },
      { id: "shipping", label: "Shipping & Returns" },
    ];
    const productApplications = selectedProduct.type === "drone"
      ? ["FPV flight and freestyle builds", "Practice and field sessions", "Custom aircraft projects"]
      : selectedProduct.type === "battery"
        ? ["Compatible RC and drone builds", "Bench testing and field use", "Replacement or spare power"]
        : ["Workshop builds and upgrades", "Compatible hobby electronics", "Replacement and maintenance"];

    function renderProductInfoContent() {
      if (productInfoTab === "specifications") return <div className="za-product-specification-table">{specificationRows.map(([label, value]) => <div className="za-product-specification-row" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>;
      if (productInfoTab === "reviews") return <div className="za-product-reviews-panel">
        <div className="za-review-score"><strong>{selectedProduct.rating.toFixed(1)}</strong><div><span className="za-review-stars">★★★★★</span><small>{selectedProduct.reviews} customer reviews</small></div></div>
        <div className="za-rating-distribution">{[5, 4, 3, 2, 1].map((rating, index) => <div key={rating}><span>{rating} stars</span><i><b style={{ width: `${[76, 17, 5, 1, 1][index]}%` }} /></i><small>{[76, 17, 5, 1, 1][index]}%</small></div>)}</div>
        <div className="za-review-list">
          {customerReviews.map((review) => <article className="za-review-card" key={review.id}>
            <button type="button" className="za-review-main" onClick={() => { setReviewPhotoIndex(null); setActiveReviewId(review.id); }} aria-label={`Read ${review.author}'s review`}>
              <span className="za-review-author-row"><span className="za-review-avatar">{review.initials}</span><span className="za-review-author-copy"><strong>{review.author}</strong><small>{review.verified ? "Verified purchase" : "Customer review"} · {review.date}</small></span><span className="za-review-rating"><Star size={12} fill="currentColor" /> {review.rating.toFixed(1)}</span></span>
              <strong className="za-review-title">{review.title}</strong>
              <span className="za-review-excerpt">{review.body}</span>
              <span className="za-review-open">Read full review <ArrowRight size={12} /></span>
            </button>
            {!!review.photos.length && <div className="za-review-photo-strip" aria-label={`${review.photos.length} customer photos`}>
              {review.photos.map((photo, index) => <button type="button" key={photo.src} aria-label={`View customer photo ${index + 1}`} onClick={() => { setActiveReviewId(review.id); setReviewPhotoIndex(index); }}><img src={photo.src} alt={photo.alt} /></button>)}
            </div>}
          </article>)}
          <PageButton onClick={() => toastMessage("Reviews are available to verified purchasers.")}>Write a review <Plus size={13} /></PageButton>
        </div>
      </div>;
      if (productInfoTab === "shipping") return <div className="za-product-shipping-grid"><article><Truck size={20} /><h3>Delivery</h3><p>Standard DTDC shipping across serviceable Indian pincodes. Delivery timing is confirmed after checking your location.</p></article><article><RotateCcw size={20} /><h3>Replacement support</h3><p>If an item arrives damaged or has a covered issue, contact support for guidance on the replacement process.</p></article><article><ShieldCheck size={20} /><h3>Warranty & care</h3><p>Manufacturer coverage and care guidance vary by product. Check the package documentation or contact our support team.</p></article></div>;
      return <div className="za-product-overview">
          <div><div className="za-eyebrow">Made for your workbench</div><h3>Product overview</h3><p data-testid="text-product-overview-description">{selectedProduct.description || `${selectedProduct.name} is built for reliable performance. Review the specifications before pairing it with other components, and contact our build desk if you need compatibility advice.`}</p><h4>Product applications</h4><ul>{productApplications.map((application) => <li key={application}>{application}</li>)}</ul><h4>What’s included</h4><p>Core product, setup guidance and manufacturer documentation. Exact in-box accessories may vary by product batch.</p><h4>Before your first build</h4><p>Check connector type, available mounting space and power requirements against the rest of your setup. Keep the product documentation nearby during assembly.</p></div>
        <aside><div className="za-eyebrow">Key features</div><div className="za-product-feature-list">{selectedProduct.specs.slice(0, 4).map(([label, value]) => <div key={label}><Check size={14} /><span><small>{label}</small><strong>{value}</strong></span></div>)}</div>{selectedProduct.type === "drone" && <div className="za-notice" style={{ marginTop: 15 }}><ShieldCheck size={15} /><span>Check current DGCA guidance, airspace restrictions and local permissions before flying.</span></div>}</aside>
      </div>;
    }

    return <>
      <nav className="za-product-breadcrumb" aria-label="Breadcrumb"><button onClick={() => routeTo("home")}>Home</button><ChevronRight size={13} /><button onClick={() => navigateToCategory(getTopLevelCategory(selectedProduct), getProductSubcategory(selectedProduct))}>{getTopLevelCategory(selectedProduct)}</button><ChevronRight size={13} /><span>{selectedProduct.name}</span></nav>
      <div className="za-product-detail-grid">
        <section className="za-product-gallery">
          <div className="za-product-gallery-layout">
            <div className="za-gallery-thumbs" aria-label="Product image gallery">{galleryPositions.map((position, imageIndex) => <button key={imageIndex} className={selectedGalleryImage === imageIndex ? "selected" : ""} aria-label={`Show product image ${imageIndex + 1}`} onClick={() => setSelectedGalleryImage(imageIndex)}>{selectedProduct.type === "drone" ? <img className="za-gallery-thumb-image" src="/images/zeptron-hero.jpg" alt="" style={{ objectPosition: position }} /> : <ProductVisual product={selectedProduct} />}</button>)}</div>
            <div className="za-product-large" tabIndex={0} aria-label={`Product image for ${selectedProduct.name}`} onMouseMove={(event) => { const bounds = event.currentTarget.getBoundingClientRect(); setZoomPoint({ x: Math.max(0, Math.min(100, ((event.clientX - bounds.left) / bounds.width) * 100)), y: Math.max(0, Math.min(100, ((event.clientY - bounds.top) / bounds.height) * 100)) }); }}>
              {selectedProduct.type === "drone" ? <img className="za-detail-product-photo" src="/images/zeptron-hero.jpg" alt={selectedProduct.name} style={{ objectPosition: galleryPositions[selectedGalleryImage] }} /> : <ProductVisual product={selectedProduct} large />}
              <button className="za-gallery-wishlist" aria-label={wishlist.includes(selectedProduct.id) ? "Remove from wishlist" : "Add to wishlist"} onClick={() => toggleWishlist(selectedProduct.id)}><Heart size={17} fill={wishlist.includes(selectedProduct.id) ? "currentColor" : "none"} /></button>
              <button className="za-gallery-expand" aria-label="View image full screen" onClick={() => setGalleryFullscreen(true)}><Maximize2 size={16} /></button>
              <div className="za-image-zoom-popup" aria-hidden="true"><div className="za-image-zoom-content" style={{ left: `${50 - zoomPoint.x * 2}%`, top: `${50 - zoomPoint.y * 2}%` }}>{selectedProduct.type === "drone" ? <img className="za-detail-product-photo" src="/images/zeptron-hero.jpg" alt="" style={{ objectPosition: galleryPositions[selectedGalleryImage] }} /> : <ProductVisual product={selectedProduct} large />}</div></div>
            </div>
          </div>
        </section>
        <section className="za-product-detail-copy">
          <div className="za-product-badges"><Status>{selectedProduct.stock === 0 ? "Pre-order" : selectedProduct.stock <= selectedProduct.threshold ? "Low stock" : "In stock"}</Status>{selectedProduct.bestSeller && <span className="za-product-badge">Best Seller</span>}{selectedProduct.preOrder && <span className="za-product-badge">Pre-order</span>}{discountPercent > 0 && <span className="za-product-badge za-product-badge-discount">{discountPercent}% off</span>}</div>
          <div className="za-eyebrow">{selectedProduct.category} · {selectedProduct.brand}</div><h1>{selectedProduct.name}</h1>
          <div className="za-rating-line"><Star size={14} /><strong>{selectedProduct.rating}</strong><span>({selectedProduct.reviews} verified reviews)</span><button onClick={() => { setProductInfoTab("reviews"); document.getElementById("product-information")?.scrollIntoView({ behavior: "smooth" }); }}>Write a review</button></div>
          <p className="za-product-intro" data-testid="text-product-description">{selectedProduct.description || "Product description is being updated. Please review the specifications below."}</p>
          <div className="za-detail-price"><strong data-testid="text-product-price-including-gst">{money(priceBreakdown.customerPrice)}</strong>{selectedProduct.original && <><del>{money(selectedProduct.original)}</del><span className="za-detail-discount">Save {money(selectedProduct.original - priceBreakdown.customerPrice)} ({discountPercent}%)</span></>}</div>
          <p className="za-gst-note">Customer price includes GST · GST invoice available</p>
          <div className="za-customer-tax-breakdown" data-testid="section-customer-gst-breakdown">
            <div><span>Base price</span><strong data-testid="text-customer-base-price">{moneyWithPaise(priceBreakdown.basePrice)}</strong></div>
            <div><span>GST total · {priceBreakdown.gstRate}%{priceBreakdown.hasConfiguredRate?"":" · demo rate"}</span><strong data-testid="text-customer-gst-total">{moneyWithPaise(priceBreakdown.totalGst)}</strong></div>
            <div className="za-customer-tax-heading">Intra-state supply</div>
            <div><span>CGST · {priceBreakdown.gstRate/2}%</span><strong data-testid="text-customer-cgst">{moneyWithPaise(priceBreakdown.cgst)}</strong></div>
            <div><span>SGST · {priceBreakdown.gstRate/2}%</span><strong data-testid="text-customer-sgst">{moneyWithPaise(priceBreakdown.sgst)}</strong></div>
            <div className="za-customer-tax-heading">Inter-state alternative</div>
            <div><span>IGST · {priceBreakdown.gstRate}%</span><strong data-testid="text-customer-igst">{moneyWithPaise(priceBreakdown.igst)}</strong></div>
            <p>CGST and SGST apply to intra-state supply; IGST is the alternative for inter-state orders. Confirm the GST rate from the verified product classification.</p>
          </div>
          <div className="za-product-highlight-row"><span><ShieldCheck size={15} /><small>Manufacturer warranty</small></span><span><BadgeCheck size={15} /><small>Compliance guidance</small></span><span><LifeBuoy size={15} /><small>Expert support</small></span></div>
          <div className="za-availability-copy">{selectedProduct.stock > 0 ? `${selectedProduct.stock} in stock · dispatches in 24 hours` : "Pre-order available · estimated availability 18 Nov 2026"}</div>
          <div className="za-product-purchase-row">
            <div className="za-quantity-row"><button className="za-qty-btn" aria-label="Decrease quantity" disabled={productQuantity <= 1} onClick={() => setProductQuantity((value) => Math.max(1, value - 1))}>−</button><span>{productQuantity}</span><button className="za-qty-btn" aria-label="Increase quantity" disabled={selectedProduct.stock > 0 && productQuantity >= selectedProduct.stock} onClick={() => setProductQuantity((value) => selectedProduct.stock > 0 ? Math.min(selectedProduct.stock, value + 1) : value + 1)}>+</button></div>
            <div className="za-detail-actions"><PageButton primary onClick={() => addToCart(cartProduct, productQuantity)} icon={<ShoppingCart size={15} />}>Add to Cart</PageButton><PageButton onClick={() => { addToCart(cartProduct, productQuantity); routeTo("checkout"); }}>Buy Now</PageButton></div>
          </div>
          <div className="za-product-secondary-actions"><button onClick={() => toggleWishlist(selectedProduct.id)}><Heart size={14} fill={wishlist.includes(selectedProduct.id) ? "currentColor" : "none"} />{wishlist.includes(selectedProduct.id) ? "Saved to Wishlist" : "Add to Wishlist"}</button><button onClick={() => routeTo("quotes")}><FileText size={14} />Bulk Order Quote</button></div>
          <div className="za-pincode-box">
            <div className="za-delivery-heading"><span><Truck size={15} /><strong>Delivery information</strong></span><button onClick={() => { setPincodeEditing((editing) => !editing); setPincodeChecked(false); }}>{pincodeEditing ? "Cancel" : "Change"}</button></div>
            {pincodeEditing ? <label><input value={pinCode} onChange={(event) => { setPinCode(event.target.value.replace(/\D/g, "").slice(0, 6)); setPincodeChecked(false); }} placeholder="Enter delivery pincode" inputMode="numeric" /><button className="za-mini-button" onClick={() => { setPincodeChecked(true); if (pinCode.length === 6) setPincodeEditing(false); toastMessage(pinCode.length === 6 ? "Great news — delivery is available." : "Enter a valid 6-digit pincode."); }}>Check</button></label> : <div className="za-delivery-location"><MapPin size={13} /><span>Arjun Mehta · Bengaluru, Karnataka <strong>{pinCode || "560038"}</strong></span></div>}
            <div className="za-delivery-estimate"><strong>Estimated delivery</strong><span>{pincodeChecked && pinCode.length !== 6 ? "Check your pincode for an estimate" : "3–6 business days · DTDC standard"}</span></div>
          </div>
        </section>
      </div>
      <section className="za-product-service-strip" aria-label="Shopping benefits"><div><Truck size={20} /><span><strong>Fast Dispatch</strong><small>Tracked delivery options at checkout</small></span></div><div><ShieldCheck size={20} /><span><strong>Secure Payments</strong><small>Safe checkout every time</small></span></div><div><RotateCcw size={20} /><span><strong>Easy Returns</strong><small>Helpful replacement support</small></span></div><div><LifeBuoy size={20} /><span><strong>Expert Support</strong><small>Build advice when you need it</small></span></div></section>
      <section className="za-product-information" id="product-information">
        <div className="za-product-info-heading"><div><div className="za-eyebrow">Everything you need to know</div><h2>Product information</h2></div></div>
        <div className="za-product-info-tabs" role="tablist" aria-label="Product information">{productTabs.map((tab) => <button key={tab.id} role="tab" aria-selected={productInfoTab === tab.id} className={productInfoTab === tab.id ? "active" : ""} onClick={() => setProductInfoTab(tab.id)}>{tab.label}</button>)}</div>
        <div className="za-product-info-content" role="tabpanel">{renderProductInfoContent()}</div>
      </section>
      <section className="za-product-suggestions za-recommendations"><div className="za-product-section-heading"><div><div className="za-eyebrow">Picked for your next build</div><h2>You May Also Like</h2><p>Popular gear that builders often explore next.</p></div><button className="za-link-button" onClick={() => navigateToExplore({ source: "popular" })}>View All <ArrowRight size={13} /></button></div><div className={`za-product-grid za-recommendation-grid za-product-count-${suggestedProducts.length}`}>{suggestedProducts.map((product) => productCard(product))}</div></section>
      <section className="za-product-suggestions za-related-products"><div className="za-product-section-heading"><div><div className="za-eyebrow">Parts that pair well</div><h2>Related Products</h2><p>Compatible categories and useful additions for this product.</p></div><button className="za-link-button" onClick={() => navigateToCategory(getTopLevelCategory(selectedProduct), getProductSubcategory(selectedProduct))}>View All <ArrowRight size={13} /></button></div><div className={`za-product-grid za-related-grid za-product-count-${relatedProducts.length}`}>{relatedProducts.map((product) => productCard(product))}</div></section>
      {galleryFullscreen && <div className="za-gallery-lightbox" role="dialog" aria-modal="true" aria-label={`${selectedProduct.name} image viewer`} onClick={() => setGalleryFullscreen(false)} onKeyDown={(event) => { if (event.key === "Escape") setGalleryFullscreen(false); }}>
        <button className="za-gallery-lightbox-close" aria-label="Close image viewer" onClick={() => setGalleryFullscreen(false)}><X size={21} /></button><button className="za-gallery-lightbox-prev" aria-label="Previous product image" onClick={(event) => { event.stopPropagation(); setSelectedGalleryImage((index) => (index + galleryPositions.length - 1) % galleryPositions.length); }}><ChevronLeft size={22} /></button>
        {selectedProduct.type === "drone" ? <img className="za-gallery-lightbox-image" src="/images/zeptron-hero.jpg" alt={selectedProduct.name} style={{ objectPosition: galleryPositions[selectedGalleryImage] }} onClick={(event) => event.stopPropagation()} /> : <div className="za-gallery-lightbox-visual" onClick={(event) => event.stopPropagation()}><ProductVisual product={selectedProduct} large /></div>}
        <button className="za-gallery-lightbox-next" aria-label="Next product image" onClick={(event) => { event.stopPropagation(); setSelectedGalleryImage((index) => (index + 1) % galleryPositions.length); }}><ChevronRight size={22} /></button>
      </div>}
      {activeReview && <div className="za-review-modal-backdrop" role="presentation" onClick={() => setActiveReviewId(null)} onKeyDown={(event) => { if (event.key === "Escape") setActiveReviewId(null); }}>
        <section className="za-review-modal" role="dialog" aria-modal="true" aria-labelledby="za-review-modal-title" onClick={(event) => event.stopPropagation()}>
          <header className="za-review-modal-header"><div className="za-review-modal-author"><span className="za-review-avatar">{activeReview.initials}</span><span><strong>{activeReview.author}</strong><small>{activeReview.verified ? "Verified purchase" : "Customer review"} · {activeReview.date}</small></span></div><button type="button" className="za-review-modal-close" aria-label="Close review" onClick={() => setActiveReviewId(null)}><X size={19} /></button></header>
          <div className="za-review-modal-rating"><span className="za-review-stars">★★★★★</span><strong>{activeReview.rating.toFixed(1)} / 5</strong></div>
          <h2 id="za-review-modal-title">{activeReview.title}</h2>
          <p className="za-review-modal-body">{activeReview.body}</p>
          {!!activeReview.photos.length && <div className="za-review-modal-photos"><strong>Customer photos</strong><div>{activeReview.photos.map((photo, index) => <button type="button" key={photo.src} aria-label={`Open customer photo ${index + 1}`} onClick={() => setReviewPhotoIndex(index)}><img src={photo.src} alt={photo.alt} /></button>)}</div></div>}
        </section>
      </div>}
      {activeReview && reviewPhotoIndex !== null && activeReview.photos[reviewPhotoIndex] && <div className="za-review-photo-viewer" role="dialog" aria-modal="true" aria-label="Customer review photo viewer" onClick={() => setReviewPhotoIndex(null)} onKeyDown={(event) => {
        if (event.key === "Escape") setReviewPhotoIndex(null);
        if (event.key === "ArrowLeft") setReviewPhotoIndex((index) => index === null ? 0 : (index + activeReview.photos.length - 1) % activeReview.photos.length);
        if (event.key === "ArrowRight") setReviewPhotoIndex((index) => index === null ? 0 : (index + 1) % activeReview.photos.length);
      }}>
        <div className="za-review-photo-viewer-top"><span>{activeReview.author} · Customer photo</span><button type="button" aria-label="Close photo viewer" onClick={() => setReviewPhotoIndex(null)}><X size={20} /></button></div>
        <button type="button" className="za-review-photo-prev" aria-label="Previous customer photo" onClick={(event) => { event.stopPropagation(); setReviewPhotoIndex((index) => index === null ? 0 : (index + activeReview.photos.length - 1) % activeReview.photos.length); }}><ChevronLeft size={24} /></button>
        <img className="za-review-photo-full" src={activeReview.photos[reviewPhotoIndex].src} alt={activeReview.photos[reviewPhotoIndex].alt} onClick={(event) => event.stopPropagation()} />
        <button type="button" className="za-review-photo-next" aria-label="Next customer photo" onClick={(event) => { event.stopPropagation(); setReviewPhotoIndex((index) => index === null ? 0 : (index + 1) % activeReview.photos.length); }}><ChevronRight size={24} /></button>
        <div className="za-review-photo-viewer-bottom"><span>{activeReview.photos[reviewPhotoIndex].alt}</span><small>{reviewPhotoIndex + 1} / {activeReview.photos.length}</small></div>
      </div>}
    </>;
  }

  function cartPage() {
    return <>
      {pageHeader("Your cart", `${cartCount} ${cartCount === 1 ? "item" : "items"} ready for your workbench`, <PageButton onClick={() => routeTo("catalog")}>Continue shopping <ArrowRight size={13} /></PageButton>)}
      {cartItems.length ? <div className="za-cart-layout"><section className="za-card"><div className="za-card-head"><h2>Selected gear</h2><small>Stock is reserved at order placement</small></div>{cartItems.map((product) => <div className="za-cart-line" key={product.id}><button className="za-cart-visual" onClick={() => openProduct(product)}><ProductVisual product={product} /></button><div className="za-cart-line-copy"><button className="za-link-button" onClick={() => openProduct(product)}><strong>{product.name}</strong></button><small>{product.sku} · {product.stock > 0 ? `${product.stock} available` : "Pre-order"}</small><div className="za-quantity-controls"><button aria-label="Decrease quantity" onClick={() => adjustCart(product.id, -1)}>−</button><span>{cart[product.id]}</span><button aria-label="Increase quantity" onClick={() => adjustCart(product.id, 1)}>+</button><button className="za-remove" onClick={() => adjustCart(product.id, -cart[product.id])}>Remove</button></div></div><strong className="za-line-price">{money(product.price * cart[product.id])}</strong></div>)}</section><aside className="za-order-summary"><h3>Order summary</h3><div className="za-total-row"><span>Subtotal</span><span>{money(subtotal)}</span></div><div className="za-total-row"><span>Shipping · DTDC standard</span><span>{shipping ? money(shipping) : "Free"}</span></div><div className="za-total-row"><span>GST estimate</span><span>{money(tax)}</span></div>{couponApplied && <div className="za-total-row"><span>BUILD10 discount</span><span>−{money(discount)}</span></div>}<div className="za-coupon-box"><Ticket size={15} /><input value={couponCode} onChange={(event) => setCouponCode(event.target.value)} placeholder="Coupon code" /><button onClick={() => { if (couponCode.trim().toUpperCase() === "BUILD10") { setCouponApplied(true); toastMessage("Coupon applied. 10% off your gear."); } else toastMessage("That code doesn't look valid. Try BUILD10."); }}>Apply</button></div><div className="za-total-row"><span>Total inc. GST</span><strong>{money(total)}</strong></div><PageButton primary onClick={() => routeTo("checkout")}>Proceed to checkout <ArrowRight size={14} /></PageButton><p className="za-secure-note"><LockKeyhole size={12} /> Secure payment · card details handled by Razorpay</p></aside></div> : <div className="za-empty"><ShoppingBag size={26} /><strong>It's a little lonely in here.</strong>Let's find something you'll love.<div style={{ marginTop: 15 }}><PageButton primary onClick={() => routeTo("catalog")}>Explore the workshop <ArrowRight size={14} /></PageButton></div></div>}
    </>;
  }

  function checkoutPage() {
    const selectedShippingAddress = accountAddresses.find((address) => address.id === checkoutShippingAddressId) ?? null;
    const selectedBillingAddress = checkoutBillingSameAsShipping
      ? selectedShippingAddress
      : accountAddresses.find((address) => address.id === checkoutBillingAddressId) ?? null;
    function beginCheckoutAddress(target: "shipping" | "billing") {
      setCheckoutAddressDraft({
        id: 0,
        recipient: `${accountProfile.firstName} ${accountProfile.lastName}`,
        phone: accountProfile.mobile,
        line1: "",
        line2: "",
        city: "",
        state: "",
        postalCode: "",
        type: "Home",
        isDefault: false,
      });
      setCheckoutNewAddressFor(target);
    }
    function saveCheckoutAddress(event: React.FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const newId = Date.now();
      const savedAddress = { ...checkoutAddressDraft, id: newId, isDefault: accountAddresses.length === 0 };
      setAccountAddresses((current) => [...current, savedAddress]);
      if (checkoutNewAddressFor === "shipping") {
        setCheckoutShippingAddressId(newId);
        setPincodeChecked(false);
      } else if (checkoutNewAddressFor === "billing") {
        setCheckoutBillingAddressId(newId);
      }
      setCheckoutNewAddressFor(null);
      toastMessage("Address added to your saved addresses.");
    }
    function renderCheckoutAddressForm() {
      return <form className="za-checkout-new-address-form" onSubmit={saveCheckoutAddress}>
        <div className="za-checkout-new-address-head"><strong>Add a new address</strong><button type="button" aria-label="Close new address form" onClick={() => setCheckoutNewAddressFor(null)}><X size={14} /></button></div>
        <div className="za-checkout-new-address-grid">
          <label className="za-field"><span>Recipient</span><input required value={checkoutAddressDraft.recipient} onChange={(event) => setCheckoutAddressDraft((current) => ({ ...current, recipient: event.target.value }))} /></label>
          <label className="za-field"><span>Phone number</span><input required type="tel" value={checkoutAddressDraft.phone} onChange={(event) => setCheckoutAddressDraft((current) => ({ ...current, phone: event.target.value }))} /></label>
          <label className="za-field full"><span>Address line 1</span><input required value={checkoutAddressDraft.line1} onChange={(event) => setCheckoutAddressDraft((current) => ({ ...current, line1: event.target.value }))} placeholder="Flat, building, street" /></label>
          <label className="za-field full"><span>Address line 2 <small>(optional)</small></span><input value={checkoutAddressDraft.line2} onChange={(event) => setCheckoutAddressDraft((current) => ({ ...current, line2: event.target.value }))} placeholder="Area or landmark" /></label>
          <label className="za-field"><span>City</span><input required value={checkoutAddressDraft.city} onChange={(event) => setCheckoutAddressDraft((current) => ({ ...current, city: event.target.value }))} /></label>
          <label className="za-field"><span>State</span><input required value={checkoutAddressDraft.state} onChange={(event) => setCheckoutAddressDraft((current) => ({ ...current, state: event.target.value }))} /></label>
          <label className="za-field"><span>PIN code</span><input required inputMode="numeric" maxLength={6} value={checkoutAddressDraft.postalCode} onChange={(event) => setCheckoutAddressDraft((current) => ({ ...current, postalCode: event.target.value.replace(/\D/g, "").slice(0, 6) }))} /></label>
          <label className="za-field"><span>Address type</span><select value={checkoutAddressDraft.type} onChange={(event) => setCheckoutAddressDraft((current) => ({ ...current, type: event.target.value as AccountAddress["type"] }))}><option>Home</option><option>Office</option><option>Warehouse</option><option>Other</option></select></label>
          <div className="za-checkout-new-address-actions"><PageButton primary>Save address</PageButton><PageButton onClick={() => setCheckoutNewAddressFor(null)}>Cancel</PageButton></div>
        </div>
      </form>;
    }
    function renderAddressOptions(kind: "shipping" | "billing") {
      const selectedId = kind === "shipping" ? checkoutShippingAddressId : checkoutBillingAddressId;
      const setSelectedId = kind === "shipping" ? setCheckoutShippingAddressId : setCheckoutBillingAddressId;
      return <>
        <div className="za-checkout-address-options" role="radiogroup" aria-label={`${kind === "shipping" ? "Shipping" : "Billing"} address`}>
          {accountAddresses.map((address) => <label className={`za-checkout-address-option${selectedId === address.id ? " selected" : ""}`} key={`${kind}-${address.id}`}>
            <input type="radio" name={`checkout-${kind}-address`} value={address.id} checked={selectedId === address.id} onChange={() => { setSelectedId(address.id); if (kind === "shipping") setPincodeChecked(false); }} />
            <span className="za-checkout-address-check"><Check size={12} /></span>
            <span className="za-checkout-address-copy">
              <span className="za-checkout-address-label"><strong>{address.type}</strong>{address.isDefault && <em>Default</em>}</span>
              <strong>{address.recipient}</strong>
              <span>{address.line1}{address.line2 ? `, ${address.line2}` : ""}</span>
              <span>{address.city}, {address.state} {address.postalCode}</span>
              <small>{address.phone}</small>
            </span>
          </label>)}
        </div>
        {accountAddresses.length === 0 && <div className="za-checkout-address-empty"><MapPin size={17} /><span>No saved addresses yet. Add one to continue.</span></div>}
        {checkoutNewAddressFor === kind && renderCheckoutAddressForm()}
      </>;
    }
    function placeMockPayment() {
      if (mockPaymentProcessing) return;
      if (!selectedShippingAddress || !selectedBillingAddress) {
        setCheckoutStep(0);
        toastMessage("Choose a shipping and billing address before placing your order.");
        return;
      }
      setMockPaymentProcessing(true);
      window.setTimeout(() => {
        const reference = `ZP-${String(Date.now()).slice(-6)}`;
        const orderTotal = total;
        const shippingAddress = selectedShippingAddress;
        const billingAddress = selectedBillingAddress;
        const email = accountProfile.email;
        setPlacedOrder({ reference, total: orderTotal, method: `Razorpay Test · ${payment}`, email, shippingAddress, billingAddress });
        setOrders((current) => [{
          id: reference,
          customer: `${accountProfile.firstName} ${accountProfile.lastName}`,
          date: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
          total: orderTotal,
          status: "Processing",
          payment: `Razorpay Test · ${payment}`,
          item: cartItems.map((product) => `${cart[product.id]} × ${product.name}`).join(", "),
          track: "Label pending",
        }, ...current]);
        setMockPaymentProcessing(false);
        finishCheckout();
      }, 850);
    }
    return <>
      {pageHeader("Secure checkout", "Choose saved delivery details, then pay securely with our test provider.")}
      <div className="za-stepper"><span className={`za-step${checkoutStep === 0 ? " active" : ""}`}><b>1</b> Delivery</span><span className="za-progress-line" /><span className={`za-step${checkoutStep === 1 ? " active" : ""}`}><b>2</b> Payment</span><span className="za-progress-line" /><span className={`za-step${checkoutStep === 2 ? " active" : ""}`}><b>3</b> Review</span></div>
      <div className="za-checkout-grid"><section className="za-card"><div className="za-card-head"><h2>{checkoutStep === 0 ? "Delivery address" : checkoutStep === 1 ? "Payment method" : "Review your order"}</h2><small>Step {checkoutStep + 1} of 3</small></div><div className="za-card-body">
        {checkoutStep === 0 && <form className="za-form-grid za-checkout-delivery-form" onSubmit={(event) => { event.preventDefault(); if (!selectedShippingAddress || !selectedBillingAddress) { toastMessage("Choose a shipping and billing address to continue."); return; } setCheckoutStep(1); }}>
          <section className="za-checkout-address-section full">
            <div className="za-checkout-address-heading"><span><strong>Shipping address</strong><small>Select a saved address for delivery</small></span><button type="button" className="za-checkout-add-address" onClick={() => beginCheckoutAddress("shipping")}><Plus size={13} /> Add new address</button></div>
            {renderAddressOptions("shipping")}
          </section>
          <label className="za-checkout-same-billing full"><input type="checkbox" checked={checkoutBillingSameAsShipping} onChange={(event) => setCheckoutBillingSameAsShipping(event.target.checked)} /><span><strong>Use shipping address for billing</strong><small>Billing details will match your selected delivery address.</small></span></label>
          {!checkoutBillingSameAsShipping && <section className="za-checkout-address-section full">
            <div className="za-checkout-address-heading"><span><strong>Billing address</strong><small>Choose from saved addresses or add a new one</small></span><button type="button" className="za-checkout-add-address" onClick={() => beginCheckoutAddress("billing")}><Plus size={13} /> Add new address</button></div>
            {renderAddressOptions("billing")}
          </section>}
          <div className="za-field full"><label>GSTIN <span className="za-subtle">(optional, for business invoice)</span></label><input maxLength={15} placeholder="15-character GST identification number" /><small className="za-subtle">Providing a GSTIN tags this purchase for B2B invoicing.</small></div>
          <div className="za-field full"><button type="button" className="za-mini-button" onClick={() => { setPincodeChecked(true); toastMessage(selectedShippingAddress?.postalCode ? "Serviceable with DTDC standard delivery." : "Choose a saved shipping address first."); }}><MapPin size={13} /> Check delivery availability</button>{pincodeChecked && <small>{selectedShippingAddress?.postalCode ? `DTDC standard delivery · ${selectedShippingAddress.postalCode} · estimated 3–6 business days` : "Choose a shipping address first."}</small>}</div>
          <div className="za-field full"><PageButton primary>Continue to payment <ArrowRight size={14} /></PageButton></div>
        </form>}
        {checkoutStep === 1 && <div>
          <div className="za-notice za-checkout-mock-notice"><ShieldCheck size={16} /><span>Payments are simulated with the Zeptron mock provider. No real charge will be made.</span></div>
          <div className="za-checkout-provider"><span className="za-checkout-provider-icon"><Wallet size={19} /></span><span><strong>Razorpay Test Checkout</strong><small>Secure mock payment · test mode</small></span><Status>Test mode</Status></div>
          <div className="za-payment-grid">{["UPI", "Credit / debit card", "Netbanking"].map((method) => <label className={`za-payment-option${payment === method ? " selected" : ""}`} key={method}><input type="radio" name="payment" checked={payment === method} onChange={() => setPayment(method)} /><span>{method === "UPI" ? <Wallet size={18} /> : method.includes("card") ? <CreditCard size={18} /> : <LandmarkIcon />}</span><span><strong>{method}</strong><small>Available through the mock provider</small></span>{payment === method && <Check size={15} style={{ marginLeft: "auto", color: "#5c10e1" }} />}</label>)}</div>
          <div className="za-checkout-actions"><PageButton onClick={() => setCheckoutStep(0)} icon={<ArrowRight size={14} style={{ transform: "rotate(180deg)" }} />}>Back to addresses</PageButton><PageButton primary onClick={() => setCheckoutStep(2)}>Review order <ArrowRight size={14} /></PageButton></div>
        </div>}
        {checkoutStep === 2 && <div>
          <div className="za-checkout-review-addresses">
            <article><small>Shipping to</small><strong>{selectedShippingAddress?.recipient}</strong><span>{selectedShippingAddress?.line1}{selectedShippingAddress?.line2 ? `, ${selectedShippingAddress.line2}` : ""}</span><span>{selectedShippingAddress?.city}, {selectedShippingAddress?.state} {selectedShippingAddress?.postalCode}</span></article>
            {!checkoutBillingSameAsShipping && <article><small>Billing address</small><strong>{selectedBillingAddress?.recipient}</strong><span>{selectedBillingAddress?.line1}{selectedBillingAddress?.line2 ? `, ${selectedBillingAddress.line2}` : ""}</span><span>{selectedBillingAddress?.city}, {selectedBillingAddress?.state} {selectedBillingAddress?.postalCode}</span></article>}
          </div>
          <div className="za-checkout-review-payment"><Wallet size={15} /><span>Paying with <strong>{payment}</strong> via Razorpay Test Checkout</span></div>
          <p className="za-subtle za-checkout-delivery-note">DTDC standard delivery · estimated 3–6 business days · tracking link sent by email.</p>
          {cartItems.map((product) => <div className="za-review-order-line" key={product.id}><span>{cart[product.id]} × {product.name}</span><strong>{money(product.price * cart[product.id])}</strong></div>)}
          <div className="za-checkout-actions"><PageButton onClick={() => setCheckoutStep(1)}>Change payment</PageButton><button type="button" className="za-btn za-btn-primary" disabled={mockPaymentProcessing} onClick={placeMockPayment}><LockKeyhole size={13} />{mockPaymentProcessing ? "Processing payment…" : `Pay & place order · ${money(total)}`}</button></div>
        </div>}
      </div></section><aside className="za-order-summary"><h3>Order summary</h3>{cartItems.map((product) => <div className="za-summary-item" key={product.id}><span>{cart[product.id]} × {product.name}</span><strong>{money(product.price * cart[product.id])}</strong></div>)}<div className="za-total-row"><span>Shipping · DTDC</span><span>{shipping ? money(shipping) : "Free"}</span></div><div className="za-total-row"><span>GST</span><span>{money(tax)}</span></div><div className="za-total-row"><span>Discount</span><span>{discount ? `−${money(discount)}` : "—"}</span></div><div className="za-total-row"><strong>Total</strong><strong>{money(total)}</strong></div><p className="za-secure-note"><ShieldCheck size={13} /> Encrypted and PCI-aligned payment</p></aside></div>
    </>;
  }

  function customerOrders() {
    const defaultAddress = accountAddresses.find((address) => address.isDefault) ?? accountAddresses[0];
    const isRecentlyPlaced = !!placedOrder && placedOrder.reference === selectedOrder.id;
    const shippingAddress = isRecentlyPlaced ? placedOrder.shippingAddress : defaultAddress;
    const billingAddress = isRecentlyPlaced ? placedOrder.billingAddress : defaultAddress;
    const orderSupportTicket = orderSupportTickets.find((ticket) => ticket.orderId === selectedOrder.id);
    const replacementRequest = replacementRequests.find((request) => request.orderId === selectedOrder.id);
    const orderItems = getOrderItems(selectedOrder);
    const orderQuantity = orderItems.reduce((quantity, item) => quantity + item.quantity, 0);
    const normalizedOrderStatus = selectedOrder.status.toLowerCase();
    const isDeliveredOrder = normalizedOrderStatus.includes("delivered");
    const trackingProgress = normalizedOrderStatus.includes("delivered") ? 3 : normalizedOrderStatus.includes("transit") ? 2 : normalizedOrderStatus.includes("processing") ? 1 : 0;
    const replacementApproved = replacementRequest?.status === "Replacement approved";
    const trackingSteps = [
      { title: "Order confirmed", detail: selectedOrder.date, done: true },
      { title: "Packed at Zeptron", detail: trackingProgress >= 1 ? "Prepared by the workshop team" : "Preparation begins shortly", done: trackingProgress >= 1 },
      { title: "Picked up by carrier", detail: selectedOrder.track === "Label pending" ? "Tracking number pending" : selectedOrder.track, done: trackingProgress >= 2 },
      { title: normalizedOrderStatus.includes("delivered") ? "Delivered" : "In transit", detail: normalizedOrderStatus.includes("delivered") ? "Delivered successfully" : "Estimated delivery · 3–6 business days", done: trackingProgress >= 3 },
    ];
    const paymentState = selectedOrder.payment.toLowerCase().includes("razorpay")
      ? "Paid"
      : selectedOrder.payment.toLowerCase().includes("cash on delivery")
        ? "Due on delivery"
        : "Payment pending";

    return <>
      {pageHeader(customerOrderDetailOpen ? `Order ${selectedOrder.id}` : "Orders & tracking", customerOrderDetailOpen ? `Placed ${selectedOrder.date} · View items, payment, delivery, and support.` : "Your recent orders. Select an order to see its details.", customerOrderDetailOpen ? <PageButton onClick={() => { setCustomerOrderDetailOpen(false); scrollToPageTop(); }} icon={<ChevronLeft size={14} />}>All orders</PageButton> : undefined)}
      {!customerOrderDetailOpen ? <section className="za-card za-customer-order-list">
        <div className="za-card-head"><div><h2>Your orders</h2><small>{orders.length} {orders.length === 1 ? "order" : "orders"} · Select any order for details</small></div></div>
        {orders.length ? <div className="za-order-list" role="list">
          {orders.map((order) => {
            const lineItems = getOrderItems(order);
            const product = lineItems[0]?.product;
            const quantity = lineItems.reduce((total, item) => total + item.quantity, 0);
            return <button type="button" className="za-order-list-row" role="listitem" key={order.id} aria-label={`View order ${order.id}`} onClick={() => { setSelectedOrder(order); setCustomerOrderDetailOpen(true); scrollToPageTop(); }}>
              <span className="za-order-list-reference"><small>ORDER</small><strong>{order.id}</strong><span>{order.date}</span></span>
              <span className="za-order-list-item">
                <span className="za-order-list-thumb">{product ? <ProductVisual product={product} /> : <Package size={20} />}</span>
                <span className="za-order-list-copy"><strong>{lineItems.length > 1 ? `${lineItems.length} products` : lineItems[0]?.name ?? order.item}</strong><small>{quantity} {quantity === 1 ? "item" : "items"} · {order.item}</small></span>
              </span>
              <span className="za-order-list-total"><small>ORDER TOTAL</small><strong>{money(order.total)}</strong></span>
              <span className="za-order-list-status"><Status>{order.status}</Status></span>
              <ArrowRight className="za-order-list-chevron" size={16} />
            </button>;
          })}
        </div> : <div className="za-order-list-empty"><Package size={25} /><strong>No orders yet</strong><span>Your Zeptron orders will appear here after checkout.</span><PageButton primary onClick={() => routeTo("catalog")}>Explore products <ArrowRight size={13} /></PageButton></div>}
      </section> : <div className="za-order-detail-layout">
        <div className="za-order-detail-primary">
          <section className="za-card">
            <div className="za-card-head"><div><h2>Items in this order</h2><small>{orderItems.length} {orderItems.length === 1 ? "product" : "products"} · {orderQuantity} {orderQuantity === 1 ? "item" : "items"}</small></div><Status>{selectedOrder.status}</Status></div>
            <div className="za-card-body za-order-detail-items">
              {orderItems.map((item) => {
                const submittedReview = submittedOrderReviews.find((review) => review.orderId === selectedOrder.id && review.itemKey === item.key);
                return <div className="za-order-detail-product" key={item.key}>
                  <span className="za-order-detail-thumb">{item.product ? <ProductVisual product={item.product} /> : <Package size={28} />}</span>
                  <span className="za-order-detail-product-copy">
                    <strong>{item.name}</strong>
                    <small>{item.product ? `${item.product.sku} · ${item.product.category}` : "Zeptron product"}</small>
                    <span>Quantity · {item.quantity}</span>
                    {isDeliveredOrder && (submittedReview
                      ? <span className="za-order-review-submitted" role="status"><Star size={12} fill="currentColor" /> Review submitted · {submittedReview.rating}/5</span>
                      : <button type="button" className="za-order-review-link" onClick={() => { setOrderReviewTarget({ orderId: selectedOrder.id, itemKey: item.key, product: item.product, productName: item.name }); setShowModal("write-review"); }}><Star size={13} /> Rate &amp; review this product</button>)}
                  </span>
                  <strong className="za-order-detail-product-price">{item.product ? money(item.product.price * item.quantity) : orderItems.length === 1 ? money(selectedOrder.total) : "—"}</strong>
                </div>;
              })}
              <div className="za-order-detail-total"><span>Order total</span><strong>{money(selectedOrder.total)}</strong></div>
            </div>
          </section>

          <section className="za-card">
            <div className="za-card-head"><div><h2>Track order</h2><small>Current status · {selectedOrder.status}</small></div><Truck size={17} /></div>
            <div className="za-card-body">
              <div className="za-order-track-id"><Truck size={16} /><span><strong>{selectedOrder.track === "Label pending" ? "Tracking will appear at dispatch" : selectedOrder.track}</strong><small>{selectedOrder.track === "Label pending" ? "Carrier details are not available yet" : "Carrier reference"}</small></span></div>
              <div className="za-order-detail-timeline">{trackingSteps.map((step) => <div className={`za-order-event${step.done ? " done" : ""}`} key={step.title}><span className="za-order-dot">{step.done ? <Check size={9} /> : <Truck size={9} />}</span><div><strong>{step.title}</strong><small>{step.detail}</small></div></div>)}</div>
            </div>
          </section>
          {replacementRequest && <section className="za-card za-replacement-track-card">
            <div className="za-card-head">
              <div><h2>Replacement order tracking</h2><small>{replacementRequest.replacementOrderId} · from order {replacementRequest.orderId}</small></div>
              <Status>{replacementRequest.status}</Status>
            </div>
            <div className="za-card-body">
              <div className="za-order-track-id"><RotateCcw size={16} /><span><strong>{replacementRequest.replacementOrderId}</strong><small>Replacement shipment reference · request {replacementRequest.id}</small></span></div>
              <div className="za-order-detail-timeline">
                {[
                  { title: "Request raised", detail: `${replacementRequest.id} · ${replacementRequest.submittedAt}`, done: true },
                  { title: "Approval", detail: replacementApproved ? "Approved by the Zeptron team" : replacementRequest.status === "Information needed" ? "More information requested" : "Waiting for team review", done: replacementApproved },
                  { title: "Order confirmed", detail: replacementApproved ? "Replacement is queued for packing" : "Starts after approval", done: false },
                  { title: "Packed at Zeptron", detail: "Updates after approval", done: false },
                  { title: "Picked up by carrier", detail: "Tracking shared at dispatch", done: false },
                  { title: "In transit", detail: "On the way to your address", done: false },
                  { title: "Delivered", detail: "Delivery confirmation", done: false },
                ].map((step) => <div className={`za-order-event${step.done ? " done" : ""}`} key={step.title}><span className="za-order-dot">{step.done ? <Check size={9} /> : <Truck size={9} />}</span><div><strong>{step.title}</strong><small>{step.detail}</small></div></div>)}
              </div>
              {replacementRequest.mediaFiles.length > 0 && <div className="za-replacement-evidence"><small>Submitted evidence</small><span>{replacementRequest.mediaFiles.join(" · ")}</span></div>}
            </div>
          </section>}
        </div>

        <aside className="za-order-detail-aside">
          <section className="za-card">
            <div className="za-card-head"><h2>Payment</h2><Status>{paymentState}</Status></div>
            <div className="za-card-body za-order-payment-details">
              <div><small>Payment method</small><strong>{selectedOrder.payment}</strong></div>
              <div><small>Order reference</small><strong>{selectedOrder.id}</strong></div>
              <div className="za-order-payment-total"><span>Total paid</span><strong>{money(selectedOrder.total)}</strong></div>
            </div>
          </section>

          <section className="za-card">
            <div className="za-card-head"><h2>Addresses</h2></div>
            <div className="za-card-body za-order-address-details">
              <div><small><Truck size={12} /> Delivery address</small>{shippingAddress ? <><strong>{shippingAddress.recipient}</strong><span>{shippingAddress.line1}{shippingAddress.line2 ? `, ${shippingAddress.line2}` : ""}</span><span>{shippingAddress.city}, {shippingAddress.state} {shippingAddress.postalCode}</span><span>{shippingAddress.phone}</span></> : <span>No delivery address recorded.</span>}</div>
              <div><small><CreditCard size={12} /> Billing / payment address</small>{billingAddress ? <><strong>{billingAddress.recipient}</strong><span>{billingAddress.line1}{billingAddress.line2 ? `, ${billingAddress.line2}` : ""}</span><span>{billingAddress.city}, {billingAddress.state} {billingAddress.postalCode}</span></> : <span>No billing address recorded.</span>}</div>
            </div>
          </section>

          <section className="za-card za-order-support-card">
            <div className="za-card-head"><div><h2>Need support?</h2><small>We’re here to help with this order.</small></div><LifeBuoy size={16} /></div>
            <div className="za-card-body">
              {orderSupportTicket ? <div className="za-order-support-confirmation" role="status">
                <span className="za-order-support-confirmation-icon"><Check size={15} /></span>
                <div><strong>Support request raised</strong><p>Request {orderSupportTicket.id} is linked to order {orderSupportTicket.orderId}. The support team will call shortly.</p><a href={`mailto:${supportEmail}`}>{supportEmail}</a></div>
              </div> : <>
                <PageButton primary onClick={() => raiseOrderSupportTicket(selectedOrder)}>Contact order support <ArrowRight size={13} /></PageButton>
                <span className="za-order-support-email">Prefer email? <a href={`mailto:${supportEmail}`}>{supportEmail}</a></span>
              </>}
              <button className="za-order-support-link" type="button" onClick={() => setShowModal("replacement")}>Request a replacement</button>
            </div>
          </section>
        </aside>
      </div>}
    </>;
  }

  function accountPage() {
    function jumpToAccountSection(sectionId: string) {
      setAccountSidebarOpen(false);
      document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    function uploadAccountAvatar(event: React.ChangeEvent<HTMLInputElement>) {
      const input = event.currentTarget;
      const file = input.files?.[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) {
        toastMessage("Choose an image file for your profile photo.");
        input.value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") setAccountAvatarData(reader.result);
      };
      reader.onerror = () => toastMessage("That photo could not be opened.");
      reader.readAsDataURL(file);
      input.value = "";
    }
    function beginAddressEdit(address?: AccountAddress) {
      setAccountAddressDraft(address ? { ...address } : {
        id: 0,
        recipient: accountProfile.firstName + " " + accountProfile.lastName,
        phone: accountProfile.mobile,
        line1: "",
        line2: "",
        city: "",
        state: "",
        postalCode: "",
        type: "Home",
        isDefault: accountAddresses.length === 0,
      });
      setAccountAddressEditingId(address?.id ?? 0);
      setAccountAddressDeleteConfirmId(null);
    }
    function saveAddress(event: React.FormEvent<HTMLFormElement>) {
      event.preventDefault();
      if (accountAddressEditingId === null) return;
      const isNewAddress = accountAddressEditingId === 0;
      const savedAddress = { ...accountAddressDraft, id: isNewAddress ? Date.now() : accountAddressEditingId };
      setAccountAddresses((current) => {
        if (savedAddress.isDefault) {
          const remaining = current.filter((address) => address.id !== accountAddressEditingId).map((address) => ({ ...address, isDefault: false }));
          return [...remaining, savedAddress];
        }
        return isNewAddress
          ? [...current, savedAddress]
          : current.map((address) => address.id === accountAddressEditingId ? savedAddress : address);
      });
      setAccountAddressEditingId(null);
      toastMessage(isNewAddress ? "Address added to your account." : "Address details updated.");
    }
    function removeAddress(addressId: number) {
      setAccountAddresses((current) => {
        const removedDefault = current.some((address) => address.id === addressId && address.isDefault);
        const remaining = current.filter((address) => address.id !== addressId);
        if (removedDefault && remaining.length) remaining[0] = { ...remaining[0], isDefault: true };
        return remaining;
      });
      setAccountAddressDeleteConfirmId(null);
      toastMessage("Saved address removed.");
    }
    function saveProfile(event: React.FormEvent<HTMLFormElement>) {
      event.preventDefault();
      setAccountProfile(accountProfileDraft);
      setAccountProfileEditing(false);
      toastMessage("Your profile details have been saved.");
    }
    function saveAccountPassword(event: React.FormEvent<HTMLFormElement>) {
      event.preventDefault();
      if (accountPasswordDraft.next.length < 8) {
        toastMessage("Choose a password with at least 8 characters.");
        return;
      }
      if (accountPasswordDraft.next !== accountPasswordDraft.confirm) {
        toastMessage("The new password entries do not match.");
        return;
      }
      setAccountPasswordDraft({ current: "", next: "", confirm: "" });
      setAccountPasswordOpen(false);
      toastMessage("Password updated in this preview.");
    }
    const profileInitials = `${accountProfile.firstName.charAt(0)}${accountProfile.lastName.charAt(0)}`.toUpperCase();
    const notificationChannels: { key: AccountNotificationChannel; label: string; detail: string; icon: typeof MessageSquareText }[] = [
      { key: "whatsapp", label: "WhatsApp Updates", detail: `Order and account updates to ${accountProfile.mobile}`, icon: MessageSquareText },
      { key: "email", label: "Email Updates", detail: `Order and account updates to ${accountProfile.email}`, icon: Mail },
    ];
    return <>
      <nav className="za-account-breadcrumb" aria-label="Breadcrumb"><button type="button" onClick={() => routeTo("home")}>Home</button><ChevronRight size={12} /><span>My Account</span><ChevronRight size={12} /><strong>My Profile</strong></nav>
      <header className="za-account-heading">
        <div className="za-account-heading-copy"><div className="za-eyebrow">Your Zeptron account</div><h1>My Profile</h1><p>Manage your account details and preferences.</p></div>
        <div className="za-account-heading-banner" aria-hidden="true">
          <span className="za-account-banner-orbit" />
          <div className="za-account-banner-card"><span className="za-account-banner-avatar"><UserRound size={34} /></span><span className="za-account-banner-lines"><i /><i /></span><Settings className="za-account-banner-settings" size={25} /></div>
        </div>
      </header>
      <div className="za-account-layout">
        <aside className="za-account-sidebar">
          <div className="za-account-sidebar-profile">
            <span className="za-account-avatar za-account-avatar-sidebar">{accountAvatarData ? <img src={accountAvatarData} alt="" /> : profileInitials}</span>
            <strong>{accountProfile.firstName} {accountProfile.lastName}</strong>
            <span className="za-account-sidebar-email">{accountProfile.email}</span>
          </div>
          <button type="button" className="za-account-sidebar-toggle" aria-expanded={accountSidebarOpen} onClick={() => setAccountSidebarOpen((open) => !open)}>Account menu <ChevronDown size={14} /></button>
          <nav className={accountSidebarOpen ? "open" : ""} aria-label="Account navigation">
            <span className="za-account-sidebar-label">ACCOUNT</span>
            <button type="button" className="active" onClick={() => jumpToAccountSection("za-account-profile")}><UserRound size={15} />My Profile</button>
            <button type="button" onClick={() => { setAccountSidebarOpen(false); routeTo("orders"); }}><Package size={15} />My Orders</button>
            <button type="button" onClick={() => { setAccountSidebarOpen(false); routeTo("wishlist"); }}><Heart size={15} />My Wishlist</button>
            <button type="button" onClick={() => jumpToAccountSection("za-account-addresses")}><MapPin size={15} />Saved Addresses</button>
            <button type="button" onClick={() => jumpToAccountSection("za-account-security")}><LockKeyhole size={15} />Account Security</button>
            <button type="button" onClick={() => { setAccountSidebarOpen(false); routeTo("support"); }}><LifeBuoy size={15} />Help &amp; Support</button>
            <button type="button" className="za-account-sidebar-logout" onClick={() => { setAccountSidebarOpen(false); navigateFromAccountMenu("auth"); }}><LogOut size={15} />Log Out</button>
          </nav>
        </aside>
        <div className="za-account-main">
          <section className="za-card za-account-section za-account-profile-card" id="za-account-profile">
            <div className="za-card-head"><div className="za-account-section-title"><UserRound size={20} /><span><h2>Personal Information</h2><small>Update your personal details</small></span></div><PageButton onClick={() => { setAccountProfileDraft(accountProfile); setAccountProfileEditing(true); }}><span className="za-account-edit-icon">✎</span> Edit</PageButton></div>
            <div className="za-account-profile-body">
              <div className="za-account-avatar-wrap">
                <span className="za-account-avatar za-account-avatar-large">{accountAvatarData ? <img src={accountAvatarData} alt="" /> : profileInitials}</span>
                <label className="za-profile-avatar-upload" title="Upload profile photo"><input type="file" accept="image/*" aria-label="Upload profile photo" onChange={uploadAccountAvatar} /><Camera size={13} /></label>
              </div>
              {accountProfileEditing ? <form className="za-account-profile-edit" onSubmit={saveProfile}>
                {([
                  ["firstName", "First name", "text"],
                  ["lastName", "Last name", "text"],
                  ["email", "Email address", "email"],
                  ["mobile", "Mobile number", "tel"],
                  ["alternateContact", "Alternate contact (optional)", "tel"],
                ] as const).map(([key, label, type]) => <label className="za-account-field" key={key}><span>{label}</span><input type={type} value={accountProfileDraft[key]} required={key !== "alternateContact"} onChange={(event) => setAccountProfileDraft((current) => ({ ...current, [key]: event.target.value }))} /></label>)}
                <div className="za-account-form-actions"><PageButton primary>Save Changes</PageButton><PageButton onClick={() => { setAccountProfileDraft(accountProfile); setAccountProfileEditing(false); }}>Cancel</PageButton></div>
              </form> : <div className="za-account-profile-details">
                <h3>{accountProfile.firstName} {accountProfile.lastName}</h3>
                <span><Mail size={14} />{accountProfile.email}</span>
                <span><Phone size={14} />{accountProfile.mobile}</span>
              </div>}
              <div className="za-account-membership">
                <span><CalendarDays size={14} />Member since Jan 2024</span>
                <span><MapPin size={14} />India</span>
              </div>
            </div>
          </section>

          <section className="za-card za-account-section" id="za-account-addresses">
            <div className="za-card-head"><div className="za-account-section-title"><MapPin size={20} /><span><h2>Saved Addresses</h2><small>Manage your delivery addresses</small></span></div><PageButton primary onClick={() => beginAddressEdit()}><Plus size={13} /> Add New Address</PageButton></div>
            <div className="za-card-body">
              {accountAddresses.length ? <div className="za-account-address-carousel">
                {accountAddresses.length > 2 && <button className="za-account-address-arrow left" type="button" aria-label="Show previous addresses" onClick={() => accountAddressTrackRef.current?.scrollBy({ left: -280, behavior: "smooth" })}><ChevronLeft size={16} /></button>}
                <div className="za-account-address-rail" ref={accountAddressTrackRef}>
                  {accountAddresses.map((address) => <article className="za-account-address-card" key={address.id}>
                    <div className="za-account-address-top"><span><Home size={14} />{address.type}</span>{address.isDefault && <span className="za-account-address-type default">Default</span>}</div>
                    <strong>{address.recipient}</strong><span>{address.phone}</span>
                    <p>{address.line1}{address.line2 && <><br />{address.line2}</>}<br />{address.city}, {address.state} {address.postalCode}</p>
                    {accountAddressDeleteConfirmId === address.id ? <div className="za-account-delete-confirm"><span>Delete this saved address?</span><button type="button" onClick={() => removeAddress(address.id)}>Delete</button><button type="button" onClick={() => setAccountAddressDeleteConfirmId(null)}>Cancel</button></div> : <div className="za-account-address-actions">
                      <button type="button" onClick={() => beginAddressEdit(address)}>Edit</button>
                      <button type="button" onClick={() => setAccountAddressDeleteConfirmId(address.id)}>Delete</button>
                      {!address.isDefault && <button type="button" onClick={() => setAccountAddresses((current) => current.map((item) => ({ ...item, isDefault: item.id === address.id })))}>Set as Default</button>}
                    </div>}
                  </article>)}
                </div>
                {accountAddresses.length > 2 && <button className="za-account-address-arrow right" type="button" aria-label="Show more addresses" onClick={() => accountAddressTrackRef.current?.scrollBy({ left: 280, behavior: "smooth" })}><ChevronRight size={16} /></button>}
              </div> : <div className="za-account-address-empty"><MapPin size={21} /><strong>No saved addresses yet</strong><span>Add an address for a faster checkout.</span></div>}
              {accountAddressEditingId !== null && <form className="za-account-address-form" onSubmit={saveAddress}>
                <div className="za-account-address-form-heading"><strong>{accountAddressEditingId === 0 ? "Add New Address" : "Edit Address"}</strong><button type="button" aria-label="Close address form" onClick={() => setAccountAddressEditingId(null)}><X size={16} /></button></div>
                <div className="za-account-form-grid">
                  <label className="za-account-field"><span>Recipient name</span><input required value={accountAddressDraft.recipient} onChange={(event) => setAccountAddressDraft((current) => ({ ...current, recipient: event.target.value }))} /></label>
                  <label className="za-account-field"><span>Phone number</span><input required type="tel" value={accountAddressDraft.phone} onChange={(event) => setAccountAddressDraft((current) => ({ ...current, phone: event.target.value }))} /></label>
                  <label className="za-account-field full"><span>Address line 1</span><input required value={accountAddressDraft.line1} onChange={(event) => setAccountAddressDraft((current) => ({ ...current, line1: event.target.value }))} /></label>
                  <label className="za-account-field full"><span>Address line 2 (optional)</span><input value={accountAddressDraft.line2} onChange={(event) => setAccountAddressDraft((current) => ({ ...current, line2: event.target.value }))} /></label>
                  <label className="za-account-field"><span>City</span><input required value={accountAddressDraft.city} onChange={(event) => setAccountAddressDraft((current) => ({ ...current, city: event.target.value }))} /></label>
                  <label className="za-account-field"><span>State</span><input required value={accountAddressDraft.state} onChange={(event) => setAccountAddressDraft((current) => ({ ...current, state: event.target.value }))} /></label>
                  <label className="za-account-field"><span>Postal code</span><input required inputMode="numeric" maxLength={6} value={accountAddressDraft.postalCode} onChange={(event) => setAccountAddressDraft((current) => ({ ...current, postalCode: event.target.value.replace(/\D/g, "").slice(0, 6) }))} /></label>
                  <label className="za-account-field"><span>Address type</span><select value={accountAddressDraft.type} onChange={(event) => setAccountAddressDraft((current) => ({ ...current, type: event.target.value as AccountAddress["type"] }))}><option>Home</option><option>Office</option><option>Warehouse</option><option>Other</option></select></label>
                  <label className="za-account-default-check"><input type="checkbox" checked={accountAddressDraft.isDefault} onChange={(event) => setAccountAddressDraft((current) => ({ ...current, isDefault: event.target.checked }))} /><span>Set as default address</span></label>
                </div>
                <div className="za-account-form-actions"><PageButton primary>Save Address</PageButton><PageButton onClick={() => setAccountAddressEditingId(null)}>Cancel</PageButton></div>
              </form>}
            </div>
          </section>

          <div className="za-account-bottom-grid">
            <section className="za-card za-account-section" id="za-account-notifications">
              <div className="za-card-head"><div className="za-account-section-title"><Bell size={20} /><span><h2>Notification Preferences</h2><small>Choose one preferred channel for receiving account and order updates from Zeptron.</small></span></div></div>
              <div className="za-card-body za-account-preferences" role="radiogroup" aria-label="Preferred notification channel">
                {notificationChannels.map((preference) => {
                  const Icon = preference.icon;
                  return <label className={`za-account-preference-row${accountNotificationChannel === preference.key ? " selected" : ""}`} key={preference.key}>
                    <span className="za-account-preference-icon"><Icon size={18} /></span>
                    <span className="za-account-preference-copy"><strong>{preference.label}</strong><small>{preference.detail}</small></span>
                    <input type="radio" name="account-notification-channel" value={preference.key} checked={accountNotificationChannel === preference.key} onChange={() => setAccountNotificationChannel(preference.key)} />
                  </label>;
                })}
                <small className="za-account-saved-note">Your selection is saved in this preview.</small>
              </div>
            </section>

            <section className="za-card za-account-section" id="za-account-security">
              <div className="za-card-head"><div className="za-account-section-title"><ShieldCheck size={20} /><span><h2>Account Security</h2><small>Keep your account safe and secure</small></span></div></div>
              <div className="za-card-body za-account-security-body">
                {!accountPasswordOpen ? <button className="za-account-security-row" type="button" onClick={() => setAccountPasswordOpen(true)}><span><LockKeyhole size={15} /><strong>Change Password</strong></span><ChevronRight size={15} /></button> : <form className="za-account-password-form" onSubmit={saveAccountPassword}>
                  <label className="za-account-field"><span>Current password</span><input required type="password" autoComplete="current-password" value={accountPasswordDraft.current} onChange={(event) => setAccountPasswordDraft((current) => ({ ...current, current: event.target.value }))} /></label>
                  <label className="za-account-field"><span>New password</span><input required type="password" minLength={8} autoComplete="new-password" value={accountPasswordDraft.next} onChange={(event) => setAccountPasswordDraft((current) => ({ ...current, next: event.target.value }))} /></label>
                  <label className="za-account-field"><span>Confirm new password</span><input required type="password" minLength={8} autoComplete="new-password" value={accountPasswordDraft.confirm} onChange={(event) => setAccountPasswordDraft((current) => ({ ...current, confirm: event.target.value }))} /></label>
                  <div className="za-account-form-actions"><PageButton primary>Save Password</PageButton><PageButton onClick={() => { setAccountPasswordOpen(false); setAccountPasswordDraft({ current: "", next: "", confirm: "" }); }}>Cancel</PageButton></div>
                </form>}
              </div>
            </section>
          </div>
        </div>
      </div>
    </>;
  }

  function authPage() {
    return <div className="za-auth-wrap"><section className="za-auth-card"><div className="za-eyebrow">Welcome to the workshop</div><h1>{authMode === "signup" ? "Create your Zeptron account" : authMode === "otp" ? "Check your inbox" : authMode === "forgot" ? "Reset your password" : "Good to have you back."}</h1><p className="za-subtle">Sign in to keep your cart, orders, and favourite builds together.</p>{authComplete ? <div className="za-notice"><Check size={16} />{authMode === "otp" ? `A six-digit code is on its way to ${authEmail || "your email"}.` : "Your account details have been saved in this demo."}</div> : <><div className="za-auth-tabs">{["login", "signup"].map((mode) => <button key={mode} className={authMode === mode ? "active" : ""} onClick={() => { setAuthMode(mode as "login" | "signup"); setAuthComplete(false); }}>{mode === "login" ? "Sign in" : "Create account"}</button>)}</div><form className="za-auth-form" onSubmit={(event) => { event.preventDefault(); if (authMode === "forgot") setAuthMode("otp"); else setAuthComplete(true); }}><div className="za-field"><label>Email address</label><input type="email" required value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" /></div>{authMode === "signup" && <div className="za-field"><label>Full name</label><input required placeholder="Your name" /></div>}{authMode !== "otp" && authMode !== "forgot" && <div className="za-field"><label>Password</label><input type="password" required minLength={8} placeholder="8+ characters" autoComplete={authMode === "login" ? "current-password" : "new-password"} /></div>}{authMode === "signup" && <small className="za-subtle">Use 8+ characters with a capital letter, number and special character.</small>}{authMode === "otp" && <div className="za-field"><label>Six-digit email code</label><input required maxLength={6} inputMode="numeric" placeholder="000000" /></div>}<PageButton primary>{authMode === "signup" ? "Create account" : authMode === "otp" ? "Verify email code" : authMode === "forgot" ? "Send reset link" : "Sign in"}</PageButton></form><button className="za-google-button" onClick={() => { setAuthComplete(true); toastMessage("Google sign-in is shown here as a preview."); }}>G&nbsp; Continue with Google</button><div className="za-auth-links"><button onClick={() => { setAuthMode("otp"); setAuthComplete(false); }}>Sign in with an email code</button><button onClick={() => { setAuthMode("forgot"); setAuthComplete(false); }}>Forgot password?</button></div><div className="za-notice" style={{ marginTop: 15 }}><ShieldCheck size={14} />Email verification protects your account. Codes expire after 5 minutes; resend is available after 30 seconds.</div></>}</section></div>;
  }

  function quotePage() {
    const activeQuote = quotes.find((quote) => quote.id === selectedQuoteId) || null;
    const visibleQuotes = quotes.filter((quote) => quoteRequestTab === "New requests" ? quote.status === "Needs review" : quote.status !== "Needs review");
    const openQuote = (quoteId: string) => setSelectedQuoteId(quoteId);
    return <>
      {pageHeader(role === "Customer" || role === "Business Buyer" ? "Let's spec it together." : "Bulk quote requests", role === "Customer" || role === "Business Buyer" ? "Tell our builders what you need. We’ll get back with a clear, no-pressure quote." : "Review requests from business buyers and prepare a tailored quote.")}
      {role === "Customer" || role === "Business Buyer" ? <div className="za-quote-layout"><section className="za-card"><div className="za-card-head"><h2>Request a bulk or custom-build quote</h2><span>Usually replies within 1 business day</span></div><div className="za-card-body">{quoteSubmitted ? <div className="za-quote-success"><div className="za-success-icon"><Check size={20} /></div><h2>Request received · BQ-1051</h2><p>We’ve sent an acknowledgement to your email. A Zeptron builder will follow up with compatibility notes and a clear quote.</p><PageButton primary onClick={() => { setQuoteSubmitted(false); routeTo("home"); }}>Back to the workshop</PageButton></div> : <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); setQuoteSubmitted(true); toastMessage("Your quote request is ready for the build desk."); }}><div className="za-field"><label>Company name</label><input required placeholder="Company or organisation" /></div><div className="za-field"><label>Contact person</label><input required placeholder="Full name" /></div><div className="za-field"><label>Phone number</label><input required type="tel" placeholder="+91" /></div><div className="za-field"><label>Email address</label><input required type="email" placeholder="you@example.com" /></div><div className="za-field"><label>GSTIN <span className="za-subtle">(optional)</span></label><input maxLength={15} placeholder="15 characters" /></div><div className="za-field"><label>Product or build</label><select defaultValue=""><option value="" disabled>Select gear or custom build</option>{products.map((product) => <option key={product.id}>{product.name}</option>)}<option>Custom drone build</option></select></div><div className="za-field"><label>Required quantity</label><input required type="number" min={1} placeholder="e.g. 24" /></div><div className="za-field"><label>Delivery timeline</label><select required defaultValue=""><option value="" disabled>Select a timeframe</option><option>Within 2 weeks</option><option>Within 1 month</option><option>Within 3 months</option><option>Flexible</option></select></div><div className="za-field full"><label>Project notes</label><textarea placeholder="Use case, compatibility questions, preferred delivery location..." /></div><div className="za-field full"><PageButton primary>Send quote request <ArrowRight size={14} /></PageButton><small className="za-subtle">No commitment. Your request will be shared with our quote team.</small></div></form>}</div></section><aside><div className="za-card za-quote-aside"><div className="za-card-head"><h2>Buying for a team?</h2></div><div className="za-card-body"><div className="za-quote-benefit"><BadgeCheck size={16} /><span><strong>Volume pricing</strong><small>Quantity-based tiers appear on eligible gear.</small></span></div><div className="za-quote-benefit"><Cpu size={16} /><span><strong>Compatibility help</strong><small>We’ll check components against your build.</small></span></div><div className="za-quote-benefit"><FileText size={16} /><span><strong>GST-ready invoices</strong><small>Add a valid GSTIN at checkout.</small></span></div></div></div><div className="za-notice" style={{ marginTop: 12 }}><ShieldCheck size={15} />A GST number tags a purchase for B2B reporting; it does not create a separate account.</div></aside></div> : activeQuote ? <div className="za-admin-detail-shell"><button className="za-back-link" onClick={() => setSelectedQuoteId(null)}><ChevronLeft size={14}/> Back to requests</button><section className="za-card"><div className="za-card-head"><div><div className="za-eyebrow">CUSTOMER SUBMISSION · {activeQuote.id}</div><h2>{activeQuote.company}</h2><small>{activeQuote.date} · {activeQuote.status}</small></div><Status>{activeQuote.status}</Status></div><div className="za-card-body za-request-detail-grid"><div><small>Contact person</small><strong>{activeQuote.contact}</strong></div><div><small>Email</small><strong>{activeQuote.email}</strong></div><div><small>Phone</small><strong>{activeQuote.phone}</strong></div><div><small>GSTIN</small><strong>{activeQuote.gstin || "Not provided"}</strong></div><div><small>Requested product / build</small><strong>{activeQuote.product}</strong></div><div><small>Quantity</small><strong>{activeQuote.quantity} units</strong></div><div><small>Delivery timeline</small><strong>{activeQuote.timeline}</strong></div><div><small>Delivery location</small><strong>{activeQuote.deliveryLocation}</strong></div><div className="za-request-notes"><small>Request details submitted by customer</small><p>{activeQuote.notes}</p></div></div><div className="za-card-body za-full-action"><button className="za-btn za-btn-primary za-full-width-action" onClick={() => { const index = quotes.findIndex((quote) => quote.id === activeQuote.id); setShowModal(`quote-${index}`); }}>Prepare and send quote <ArrowRight size={14}/></button></div></section></div> : <><div className="za-order-tabs">{(["New requests", "Fulfilled"] as const).map(tab=><button key={tab} className={quoteRequestTab===tab?"active":""} onClick={()=>setQuoteRequestTab(tab)}>{tab}<span className="za-tab-count">{quotes.filter(quote=>tab==="New requests"?quote.status==="Needs review":quote.status!=="Needs review").length}</span></button>)}</div><section className="za-card"><div className="za-card-head"><h2>{quoteRequestTab}</h2><small>{visibleQuotes.length} requests</small></div><div className="za-table-wrap"><table><thead><tr><th>Reference</th><th>Company / contact</th><th>Product</th><th>Qty</th><th>GSTIN</th><th>Timeline</th><th>Status</th></tr></thead><tbody>{visibleQuotes.map((quote) => <tr key={quote.id} className="za-clickable-row" tabIndex={0} role="button" onClick={() => openQuote(quote.id)} onKeyDown={(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openQuote(quote.id);}}}><td><strong>{quote.id}</strong><small className="za-cell-sub">{quote.date}</small></td><td><strong>{quote.company}</strong><small className="za-cell-sub">{quote.contact} · {quote.email}</small></td><td>{quote.product}</td><td>{quote.quantity}</td><td>{quote.gstin || "—"}</td><td>{quote.timeline}</td><td><Status>{quote.status}</Status></td></tr>)}</tbody></table></div></section></>}
    </>;
  }

  function adminDashboard() {
    const kpis = [
      { label: "Today's revenue", value: "₹1,84,320", delta: "+12.8% vs yesterday", icon: Wallet },
      { label: "Today's orders", value: "47", delta: "+8.3% vs yesterday", icon: ShoppingBag },
      { label: "New customers", value: "23", delta: "+6.4% vs last week", icon: Users },
      { label: "Low stock", value: "08", delta: "3 need attention", icon: CircleAlert },
      { label: "Pending orders", value: "12", delta: "4 need dispatch today", icon: Package },
    ];
    return <>
      {pageHeader(role === "Inventory Manager" ? "Inventory overview" : role === "Order Manager" ? "Order overview" : "Good morning, Kavya.", "Here’s what’s happening across the Zeptron workshop today.", <><PageButton onClick={() => setReportRange("Custom range")}><CalendarDays size={13} /> Oct 1 – Oct 30, 2026 <ChevronDown size={12} /></PageButton><PageButton onClick={() => exportCsv("zeptron-summary.csv", [["Metric", "Today"], ["Revenue", "184320"], ["Orders", "47"], ["New customers", "23"]])}><Download size={13} /> Export</PageButton></>)}
      <div className="za-kpi-grid">{kpis.map((item) => <div className="za-card za-kpi" key={item.label}><div className="za-kpi-top"><span>{item.label}</span><span className="za-kpi-icon"><item.icon size={15} /></span></div><strong>{role === "Inventory Manager" && item.label !== "Low stock" ? "—" : role === "Order Manager" && item.label !== "Pending orders" ? "—" : item.value}</strong><small className={item.label === "Low stock" || item.label === "Pending orders" ? "" : "za-positive"}>{role === "Inventory Manager" && item.label !== "Low stock" ? "Not in your workspace" : role === "Order Manager" && item.label !== "Pending orders" ? "Not in your workspace" : item.delta}</small></div>)}</div>
      <div className="za-chart-grid"><section className="za-card"><div className="za-card-head"><div><h2>Revenue over time</h2><small>Daily performance · October 2026</small></div><button className="za-mini-button" onClick={() => setReportRange("Monthly")}>Monthly <ChevronDown size={11} /></button></div><div className="za-card-body"><RevenueChart /></div></section><section className="za-card"><div className="za-card-head"><div><h2>Order status</h2><small>Current order mix</small></div><button className="za-link-button" onClick={() => routeTo("adminOrders")}>View queue <ArrowRight size={12} /></button></div><div className="za-card-body"><div className="za-donut-wrap"><div className="za-donut" /><div className="za-legend"><span><i />Delivered · 58%</span><span><i />In progress · 24%</span><span><i />Processing · 12%</span><span><i />Returns · 6%</span></div></div></div></section></div>
      <div className="za-report-grid"><section className="za-card"><div className="za-card-head"><h2>Top products</h2><small>Units sold</small></div><div className="za-card-body">{products.slice(0, 4).map((product, index) => <div className="za-bar-row" key={product.id}><span>{product.brand}</span><span className="za-bar-track"><span className="za-bar-fill" style={{ width: `${92 - index * 16}%`, display: "block" }} /></span><strong>{184 - index * 29}</strong></div>)}</div></section><section className="za-card"><div className="za-card-head"><h2>Revenue by category</h2><small>Gross sales</small></div><div className="za-card-body"><div className="za-donut-wrap"><div className="za-donut" /><div className="za-legend"><span><i />Drones · 38%</span><span><i />Batteries · 26%</span><span><i />Motors · 18%</span><span><i />Other · 18%</span></div></div></div></section><section className="za-card"><div className="za-card-head"><h2>Needs attention</h2><CircleAlert size={15} /></div><div className="za-card-body"><button className="za-alert-line" onClick={() => routeTo("inventory")}><span><CircleAlert size={14} /> 3 products below threshold</span><ChevronRight size={13} /></button><button className="za-alert-line" onClick={() => routeTo("adminOrders")}><span><Package size={14} /> 12 orders await dispatch</span><ChevronRight size={13} /></button><button className="za-alert-line" onClick={() => routeTo("quotes")}><span><FileText size={14} /> 2 bulk quotes need review</span><ChevronRight size={13} /></button></div></section></div>
      <section className="za-card" style={{ marginTop: 14 }}><div className="za-card-head"><h2>Latest orders</h2><button className="za-link-button" onClick={() => routeTo("adminOrders")}>All orders <ArrowRight size={12} /></button></div><div className="za-table-wrap"><table><thead><tr><th>Order ID</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th><th>Payment</th><th>Next step</th></tr></thead><tbody>{orders.slice(0, 3).map((order) => <tr key={order.id}><td><strong>{order.id}</strong></td><td>{order.customer}</td><td>{order.date}</td><td>{money(order.total)}</td><td><Status>{order.status}</Status></td><td>{order.payment}</td><td><button className="za-mini-button" onClick={() => routeTo("adminOrders")}>Open order</button></td></tr>)}</tbody></table></div></section>
    </>;
  }

  function adminCatalogPage() {
    return <>
      {pageHeader("Products & categories", `${products.length} active SKUs · Changes appear in the storefront immediately`, <><PageButton onClick={() => setShowModal("bulk-upload")}><UploadIcon /> Bulk upload</PageButton><PageButton primary onClick={() => setShowModal("new-product")}><Plus size={13} /> Add product</PageButton></>)}
      <div className="za-category-management"><div className="za-eyebrow">Launch categories</div><div className="za-category-strip">{categories.map((item, index) => <button className="za-category-chip" key={item} onClick={() => { setActiveCategoryFilter(item); }}><span>{item}</span><small>{[12, 18, 24, 9, 14, 7, 11][index]} products</small></button>)}</div><PageButton onClick={() => setShowModal("new-category")}><Plus size={13} /> Create / reorder categories</PageButton></div>
      <div className="za-catalog-controls"><label className="za-catalog-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by product, brand, SKU, or technical spec" /></label><select className="za-sort" value={activeCategoryFilter} onChange={(event) => setActiveCategoryFilter(event.target.value)}><option>All gear</option>{categories.map((item) => <option key={item}>{item}</option>)}</select><PageButton onClick={() => setActiveCategoryFilter("All gear")}><SlidersHorizontal size={14} /> Clear filters</PageButton></div>
      <section className="za-card"><div className="za-card-head"><div><h2>Product catalogue</h2><small>{filteredProducts.length} products match this view</small></div><PageButton onClick={() => exportCsv("zeptron-products.csv", [["SKU", "Product", "Category", "Price", "Stock"], ...products.map((product) => [product.sku, product.name, product.category, `${product.price}`, `${product.stock}`])])}><Download size={13} /> Export CSV</PageButton></div><div className="za-table-wrap"><table><thead><tr><th>Product</th><th>SKU / category</th><th>Price</th><th>Stock</th><th>Sales · 30d</th><th>Storefront</th><th>Actions</th></tr></thead><tbody>{filteredProducts.map((product) => <tr key={product.id}><td><div className="za-item-cell"><span className="za-thumb"><ProductVisual product={product} /></span><span className="za-thumb-copy"><strong>{product.name}</strong><small>{product.brand} {product.bestSeller ? "· Best seller" : ""}</small></span></div></td><td><strong>{product.sku}</strong><small className="za-cell-sub">{product.category}</small></td><td>{money(product.price)}{product.original && <small className="za-cell-sub">Was {money(product.original)}</small>}</td><td><Status>{product.stock === 0 ? "Out of stock" : product.stock <= product.threshold ? "Low stock" : "Available"}</Status></td><td>{[46, 112, 63, 31, 84, 97, 55, 40][product.id - 1]} units</td><td><Status>{product.preOrder ? "Pre-order" : "Published"}</Status></td><td><div className="za-inline-actions"><button className="za-mini-button" onClick={() => { setSelectedProduct(product); setShowModal("edit-product"); }}>Edit</button><button className="za-mini-button" onClick={() => { setSelectedProduct(product); routeTo("product"); }}>Preview</button></div></td></tr>)}</tbody></table></div></section>
      <div className="za-upload-hint"><CircleAlert size={14} /> Bulk import accepts a product CSV/Excel file and a matching ZIP of images (up to 100 MB). Valid rows are imported; row errors and unmatched images are listed before publishing.</div>
    </>;
  }

  function inventoryPage() {
    return <>
      {pageHeader("Inventory & alerts", "Keep stock healthy, see demand signals, and tell customers when gear is back.", <PageButton onClick={() => setShowModal("incoming-stock")}><Plus size={13} /> Record incoming stock</PageButton>)}
      <div className="za-four-grid" style={{ marginBottom: 15 }}>{[{ label: "Available", count: "87 SKUs", icon: Box }, { label: "Reserved", count: "23 units", icon: Package }, { label: "Low stock", count: "08 SKUs", icon: CircleAlert }, { label: "Out of stock", count: "03 SKUs", icon: X }].map((item) => <div className="za-mini-stat" key={item.label}><small>{item.label}</small><strong>{item.count}</strong></div>)}</div>
      <div className="za-notice" style={{ marginBottom: 14 }}><Bell size={15} /><span>Low-stock alert: <strong>VoltEdge 6S 2200mAh LiPo Battery</strong> has 3 in stock, below its threshold of 6. Owner/Admin notified.</span><PageButton soft onClick={() => toastMessage("Alert acknowledged. The owner remains notified.")}>Acknowledge</PageButton></div>
      <section className="za-card"><div className="za-card-head"><div><h2>Stock levels</h2><small>Adjust counts or thresholds. Back-in-stock emails are sent after replenishment.</small></div><PageButton onClick={() => toastMessage("Stock report exported.")}><Download size={13} /> Export</PageButton></div><div className="za-table-wrap"><table><thead><tr><th>Product</th><th>On hand</th><th>Reserved</th><th>Threshold</th><th>State</th><th>Demand · 7 days</th><th>Actions</th></tr></thead><tbody>{inventory.map((product) => <tr key={product.id}><td><div className="za-thumb-copy"><strong>{product.name}</strong><small>{product.sku}</small></div></td><td><strong>{product.stock}</strong> units</td><td>{product.stock === 0 ? 0 : Math.max(1, Math.floor(product.stock / 5))}</td><td>{product.threshold}</td><td><Status>{product.stock === 0 ? "Out of stock" : product.stock <= product.threshold ? "Low stock" : "Available"}</Status></td><td>{[18, 31, 22, 14, 9, 37, 11, 27][product.id - 1]} units</td><td><div className="za-inline-actions"><button className="za-mini-button" onClick={() => setInventory((current) => current.map((item) => item.id === product.id ? { ...item, stock: item.stock + 10 } : item))}><Plus size={12} /> +10</button><button className="za-mini-button" onClick={() => { setSelectedProduct(product); setShowModal(`stock-${product.id}`); }}>Edit threshold</button>{product.stock === 0 && <button className="za-mini-button" onClick={() => toastMessage("Back-in-stock subscribers will be notified.")}>Notify list</button>}</div></td></tr>)}</tbody></table></div></section>
      <section className="za-card" style={{ marginTop: 14 }}><div className="za-card-head"><h2>Demand & replenishment</h2><PageButton onClick={() => routeTo("reports")}>Open demand report <ArrowRight size={13} /></PageButton></div><div className="za-card-body"><div className="za-four-grid">{["Sales velocity", "Wishlist demand", "Pre-order volume", "Reorder suggestion"].map((metric, index) => <div className="za-mini-stat" key={metric}><small>{metric}</small><strong>{["12.4 / day", "47 saves", "18 units", "Order 24"][index]}</strong></div>)}</div></div></section>
    </>;
  }

  function adminOrdersPage() {
    const statusTabs = ["All orders", "Processing", "In transit", "Delivered", "Cancelled"];
    const visibleOrders = orderStatusTab === "All orders" ? orders : orders.filter((order) => order.status === orderStatusTab);
    const setOrderStatus = (order: StoreOrder, status: string) => {
      const updated = { ...order, status };
      setOrders((current) => current.map((item) => item.id === order.id ? updated : item));
      setSelectedOrder(updated);
      setOrderStatusTab(status);
      toastMessage(`${order.id} moved to ${status}.`);
    };
    if (adminOrderDetailOpen) {
      const attempts = selectedOrder.paymentAttempts || [];
      const nextStatus = selectedOrder.status === "Processing" ? "In transit" : selectedOrder.status === "In transit" ? "Delivered" : "";
      return <>
        {pageHeader("Order queue", "Order, customer, fulfilment and payment records.", <PageButton onClick={() => exportCsv(`${selectedOrder.id}-payment-history.csv`, [["Order", "Method", "Status", "Reference", "Amount", "Date"], ...attempts.map((attempt) => [selectedOrder.id, attempt.method, attempt.status, attempt.reference, `${attempt.amount}`, attempt.at])])}><Download size={13}/> Export payment history</PageButton>)}
        <div className="za-admin-detail-shell">
          <button className="za-back-link" onClick={() => setAdminOrderDetailOpen(false)}><ChevronLeft size={14}/> Back to order queue</button>
          <div className="za-order-detail-heading"><div><div className="za-eyebrow">ORDER DETAIL</div><h2>{selectedOrder.id}</h2><small>Placed {selectedOrder.date}</small></div><Status>{selectedOrder.status}</Status></div>
          <div className="za-admin-order-detail-grid">
            <section className="za-card"><div className="za-card-head"><div><h2>Order overview</h2><small>Current fulfilment state and amount</small></div><Package size={16}/></div><div className="za-card-body za-request-detail-grid"><div><small>Order ID</small><strong>{selectedOrder.id}</strong></div><div><small>Order date</small><strong>{selectedOrder.date}</strong></div><div><small>Current status</small><strong>{selectedOrder.status}</strong></div><div><small>Actual order amount</small><strong>{money(selectedOrder.total)}</strong></div><div className="za-request-notes"><small>Items</small><p>{selectedOrder.item}</p></div></div></section>
            <section className="za-card"><div className="za-card-head"><div><h2>Customer details</h2><small>Open the complete customer profile</small></div><Users size={16}/></div><div className="za-card-body"><div className="za-admin-customer-mini"><span className="za-avatar">{selectedOrder.customer.split(" ").map(part=>part[0]).join("").slice(0,2)}</span><span><strong>{selectedOrder.customer}</strong><small>{selectedOrder.customer.includes("LLP")?"Business buyer":"Consumer account"}</small></span></div><button className="za-btn za-btn-primary za-full-width-action" style={{marginTop:15}} onClick={()=>{setSelectedCustomerProfile(selectedOrder.customer);routeTo("customers");}}>View full customer profile <ArrowRight size={13}/></button></div></section>
            <section className="za-card za-payment-attempts"><div className="za-card-head"><div><h2>Payment attempt history</h2><small>Every recorded attempt for this order</small></div><CreditCard size={16}/></div>{attempts.length?<div className="za-payment-attempt-list">{attempts.map((attempt,index)=><article className="za-payment-attempt" key={`${attempt.reference}-${index}`}><span className={`za-payment-attempt-mark ${attempt.status.toLowerCase()==="paid"?"paid":"failed"}`}>{attempt.status.toLowerCase()==="paid"?<Check size={14}/>:<X size={14}/>}</span><div className="za-payment-attempt-copy"><strong>{attempt.method}</strong><small>{attempt.at} · {attempt.reference}</small></div><Status>{attempt.status}</Status><b>{money(attempt.amount)}</b></article>)}</div>:<div className="za-card-body"><div className="za-empty-state"><CreditCard size={19}/><strong>No payment attempts recorded</strong><small>Attempts for this order will appear here.</small></div></div>}</section>
            <section className="za-card"><div className="za-card-head"><div><h2>Shipping details</h2><small>Current delivery information</small></div><Truck size={16}/></div><div className="za-card-body za-request-detail-grid"><div><small>Shipping method</small><strong>DTDC Standard</strong></div><div><small>Courier / tracking</small><strong>{selectedOrder.track}</strong></div><div className="za-request-notes"><small>Payment method</small><p>{selectedOrder.payment}</p></div></div></section>
          </div>
          <section className="za-card za-order-status-control"><div className="za-card-head"><div><h2>Update order status</h2><small>Orders appear under the matching status tab after an update.</small></div></div><div className="za-card-body"><div className="za-inline-actions"><label className="za-field za-status-select-label">Current status<select className="za-sort" value={selectedOrder.status} onChange={event=>setOrderStatus(selectedOrder,event.target.value)}>{["Processing","In transit","Delivered","Cancelled"].map(status=><option key={status}>{status}</option>)}</select></label>{nextStatus&&<button className="za-btn za-btn-primary" onClick={()=>setOrderStatus(selectedOrder,nextStatus)}>Move to {nextStatus} <ArrowRight size={13}/></button>}</div></div></section>
        </div>
      </>;
    }
    return <>
      {pageHeader(role === "Support" ? "Read-only order lookup" : "Order queue", "Track orders by their current status and review payment attempts.", <PageButton onClick={() => exportCsv("zeptron-orders.csv", [["Order", "Customer", "Status", "Total"], ...orders.map((order) => [order.id, order.customer, order.status, `${order.total}`])])}><Download size={13} /> Export</PageButton>)}
      <div className="za-order-tabs">{statusTabs.map((status) => <button className={orderStatusTab===status?"active":""} key={status} onClick={() => setOrderStatusTab(status)}>{status}<span className="za-tab-count">{status==="All orders"?orders.length:orders.filter((order)=>order.status===status).length}</span></button>)}</div>
      <div className="za-catalog-controls"><label className="za-catalog-search"><Search size={14} /><input placeholder="Search order, customer, email, AWB" /></label><select className="za-sort"><option>All channels</option><option>Business orders</option><option>Consumer orders</option></select><select className="za-sort"><option>All payment states</option><option>Paid</option><option>Payment pending</option></select></div>
      <section className="za-card"><div className="za-card-head"><h2>{orderStatusTab}</h2><small>{visibleOrders.length} orders · select a row to open details</small></div><div className="za-table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Placed</th><th>Payment</th><th>Fulfilment</th><th>DTDC / AWB</th><th>Order total</th></tr></thead><tbody>{visibleOrders.map((order) => <tr key={order.id} className="za-clickable-row" tabIndex={0} role="button" onClick={()=>{setSelectedOrder(order);setAdminOrderDetailOpen(true);}} onKeyDown={(event)=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setSelectedOrder(order);setAdminOrderDetailOpen(true);}}}><td><strong>{order.id}</strong></td><td><strong>{order.customer}</strong><small className="za-cell-sub">{order.customer.includes("LLP") ? "Business Buyer · GST on file" : "Consumer order"}</small></td><td>{order.date}</td><td><Status>{order.payment.includes("Razorpay") ? "Paid" : "Payment pending"}</Status><small className="za-cell-sub">{order.payment}</small></td><td><Status>{order.status}</Status></td><td>{order.track}</td><td>{money(order.total)}</td></tr>)}</tbody></table>{visibleOrders.length===0&&<div className="za-empty-state"><Package size={20}/><strong>No orders in {orderStatusTab.toLowerCase()}</strong><small>Status changes will move orders into this tab.</small></div>}</div></section>
    </>;
  }

  function returnsPage() {
    const sampleRequests = [
      { id: "RR-208", order: "ZP-240790", customer: "N. Rao", product: "VoltEdge 4S Battery", reason: "Connector damage", status: "Needs review", received: "29 Oct 2026", evidence: "—", local: false },
      { id: "RR-205", order: "ZP-240744", customer: "M. Iyer", product: "TorqueLab 2207 Motor", reason: "Motor vibration", status: "Needs review", received: "29 Oct 2026", evidence: "—", local: false },
      { id: "RR-201", order: "ZP-240703", customer: "S. Sen", product: "PulsePro Charger", reason: "Screen not powering on", status: "Replacement approved", received: "29 Oct 2026", evidence: "—", local: false },
    ];
    const replacementQueue = [
      ...replacementRequests.map((request) => ({
        id: request.id,
        order: request.orderId,
        customer: request.customer,
        product: request.product,
        reason: request.reason,
        status: request.status,
        received: request.submittedAt,
        evidence: request.mediaFiles.length ? `${request.mediaFiles.length} file${request.mediaFiles.length === 1 ? "" : "s"}` : "—",
        local: true,
      })),
      ...sampleRequests,
    ];
    return <>
      {pageHeader("Returns & replacements", "Zeptron currently offers replacement-only support for eligible orders.", <PageButton onClick={() => toastMessage("Replacement queue exported.")}><Download size={13} /> Export queue</PageButton>)}
      <div className="za-notice" style={{ marginBottom: 14 }}><RotateCcw size={15} /><span>Replacement policy: request within 7 days of delivery, item must be in original condition. Refunds are not offered in this workflow; replacement approval is reviewed by the Order Manager.</span></div>
      <section className="za-card"><div className="za-card-head"><h2>Replacement requests</h2><small>{replacementQueue.filter((request) => request.status !== "Replacement approved").length} need review · replacements only</small></div><div className="za-table-wrap"><table><thead><tr><th>Request</th><th>Order</th><th>Customer</th><th>Item</th><th>Reason</th><th>Evidence</th><th>Received</th><th>Status</th><th>Decision</th></tr></thead><tbody>{replacementQueue.map((request) => <tr key={request.id}><td><strong>{request.id}</strong></td><td>{request.order}</td><td>{request.customer}</td><td>{request.product}</td><td>{request.reason}</td><td>{request.evidence}</td><td>{request.received}</td><td><Status>{request.status}</Status></td><td><div className="za-inline-actions"><button className="za-mini-button" disabled={request.status === "Replacement approved"} onClick={() => { if (request.local) { setReplacementRequests((current) => current.map((item) => item.id === request.id ? { ...item, status: "Replacement approved" } : item)); toastMessage(`${request.id} approved. Replacement tracking is updated.`); } else toastMessage(`${request.id} approved for replacement.`); }}><Check size={11} /> {request.status === "Replacement approved" ? "Approved" : "Approve"}</button><button className="za-mini-button" onClick={() => { if (request.local) { setReplacementRequests((current) => current.map((item) => item.id === request.id ? { ...item, status: "Information needed" } : item)); toastMessage(`${request.id} marked for follow-up.`); } else toastMessage(`${request.id} marked for follow-up.`); }}>Request info</button></div></td></tr>)}</tbody></table></div></section>
    </>;
  }

  function customersPage() {
    const filteredCustomers = customers.filter((customer) => customerFilter === "All customers" || customer.type === customerFilter);
    const profile = customers.find((customer) => customer.name === selectedCustomerProfile);
    const profileOrders = profile ? orders.filter((order) => order.customer === profile.name) : [];
    const profileWishlist = profile?.name === "Arjun Mehta" ? products.filter((product) => wishlist.includes(product.id)) : profile ? products.filter((product) => product.id === (profile.type === "B2B" ? 1 : 3) || product.id === (profile.type === "B2B" ? 5 : 6)) : [];
    return <>
      {profile ? <>
        {pageHeader("Customer profile", "Complete account, purchase history and saved product list.", <PageButton onClick={() => setSelectedCustomerProfile(null)}><ChevronLeft size={13}/> All customers</PageButton>)}
        <div className="za-customer-profile-hero"><span className="za-customer-profile-avatar">{profile.initials}</span><div><div className="za-eyebrow">{profile.type==="B2B"?"BUSINESS BUYER":"CUSTOMER ACCOUNT"}</div><h2>{profile.name}</h2><p>{profile.email}</p></div><Status>{profile.type==="B2B"?"GSTIN verified":"B2C account"}</Status></div>
        <div className="za-customer-profile-grid">
          <section className="za-card"><div className="za-card-head"><div><h2>Profile details</h2><small>Customer account information</small></div><UserRound size={15}/></div><div className="za-card-body za-request-detail-grid"><div><small>Full name / company</small><strong>{profile.name}</strong></div><div><small>Contact email</small><strong>{profile.email}</strong></div><div><small>Phone</small><strong>{profile.name==="Arjun Mehta"?"+91 98765 43210":profile.name==="Skybound Robotics LLP"?"+91 98450 22148":"+91 98860 14032"}</strong></div><div><small>Customer type</small><strong>{profile.type==="B2B"?"Business buyer":"Consumer"}</strong></div><div><small>GSTIN</small><strong>{profile.type==="B2B"?(profile.name==="Skybound Robotics LLP"?"27AARCS1384J1Z8":"29AACTT1201P1Z4"):"Not provided"}</strong></div><div><small>Account link</small><strong>Customer account · {profile.initials}</strong></div></div></section>
          <section className="za-card"><div className="za-card-head"><div><h2>Account summary</h2><small>Purchase relationship</small></div><Wallet size={15}/></div><div className="za-card-body za-profile-metrics"><div><small>Orders · recorded</small><strong>{profile.orders}</strong></div><div><small>Lifetime value</small><strong>{money(profile.value)}</strong></div><div><small>Last active</small><strong>Today</strong></div></div></section>
        </div>
        <section className="za-card za-customer-orders-card"><div className="za-card-head"><div><h2>Orders placed by this customer</h2><small>{profileOrders.length} orders in the current demo ledger · select an order to open its detail</small></div></div><div className="za-table-wrap"><table><thead><tr><th>Order</th><th>Placed</th><th>Items</th><th>Status</th><th>Payment</th><th>Amount</th></tr></thead><tbody>{profileOrders.map(order=><tr key={order.id} className="za-clickable-row" tabIndex={0} role="button" onClick={()=>{setSelectedOrder(order);setAdminOrderDetailOpen(true);routeTo("adminOrders");}} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setSelectedOrder(order);setAdminOrderDetailOpen(true);routeTo("adminOrders");}}}><td><strong>{order.id}</strong></td><td>{order.date}</td><td>{order.item}</td><td><Status>{order.status}</Status></td><td>{order.payment}</td><td><strong>{money(order.total)}</strong></td></tr>)}</tbody></table>{profileOrders.length===0&&<div className="za-empty-state"><Package size={18}/><strong>No linked orders in this sample</strong><small>New purchases will appear in this customer's order history.</small></div>}</div></section>
        <section className="za-card"><div className="za-card-head"><div><h2>Wishlist</h2><small>Products saved by this customer</small></div><Heart size={15}/></div><div className="za-customer-wishlist-grid">{profileWishlist.map(product=><article className="za-customer-wishlist-item" key={product.id}><span className="za-customer-wishlist-visual"><ProductVisual product={product}/></span><span><strong>{product.name}</strong><small>{product.sku} · {money(product.price)}</small></span><Status>{product.stock>0?"In stock":"Pre-order"}</Status></article>)}</div></section>
      </> : <>
      {pageHeader("Customers & business buyers", "Understand order history, lifetime value, and GST-based customer tagging.", <PageButton onClick={() => exportCsv("zeptron-customers.csv", [["Name", "Email", "Type", "Orders", "Lifetime value"], ...filteredCustomers.map((customer) => [customer.name, customer.email, customer.type, `${customer.orders}`, `${customer.value}`])])}><Download size={13} /> Export</PageButton>)}
      <div className="za-four-grid" style={{ marginBottom: 15 }}>{[{ label: "Total customers", value: "2,418" }, { label: "Business buyers", value: "186" }, { label: "Lifetime revenue", value: "₹48.6L" }, { label: "Repeat purchase", value: "31.7%" }].map((item) => <div className="za-mini-stat" key={item.label}><small>{item.label}</small><strong>{item.value}</strong></div>)}</div>
      <div className="za-order-tabs">{["All customers", "B2C", "B2B · GST tagged"].map((filter, index) => <button key={filter} className={(index === 0 && customerFilter === "All customers") || (index === 1 && customerFilter === "B2C") || (index === 2 && customerFilter === "B2B") ? "active" : ""} onClick={() => setCustomerFilter(index === 0 ? "All customers" : index === 1 ? "B2C" : "B2B")}>{filter}</button>)}</div>
      <section className="za-card"><div className="za-card-head"><h2>Customer directory</h2><label className="za-catalog-search" style={{ maxWidth: 265 }}><Search size={13} /><input placeholder="Search name or email" /></label></div><div className="za-table-wrap"><table><thead><tr><th>Customer</th><th>Type</th><th>Orders</th><th>Lifetime value</th><th>Last active</th><th>GST / invoice</th><th>Profile</th></tr></thead><tbody>{filteredCustomers.map((customer) => <tr key={customer.email}><td><div className="za-profile-chip"><span className="za-avatar">{customer.initials}</span><span><strong>{customer.name}</strong><small>{customer.email}</small></span></div></td><td><Status>{customer.type === "B2B" ? "Business Buyer" : "Customer"}</Status></td><td>{customer.orders}</td><td><strong>{money(customer.value)}</strong></td><td>Today</td><td>{customer.type === "B2B" ? "GSTIN verified" : "No GSTIN"}</td><td><button className="za-mini-button" onClick={() => setSelectedCustomerProfile(customer.name)}>View profile <ArrowRight size={11} /></button></td></tr>)}</tbody></table></div></section>
      <div className="za-notice" style={{ marginTop: 13 }}><BadgeCheck size={14} /> Business Buyer is an automatic customer tag after GSTIN is supplied at checkout; no separate registration or approval.</div>
      </>}
    </>;
  }

  function promotionsPage() {
    return <>
      {pageHeader("Deals & coupons", "Schedule daily and weekly promotions. They turn on and expire automatically.", <PageButton primary onClick={() => setShowModal("new-promotion")}><Plus size={13} /> Create promotion</PageButton>)}
      <div className="za-promo-grid"><section className="za-card"><div className="za-card-head"><div><h2>Today's Deal</h2><small>Homepage feature · countdown enabled</small></div><Status>Active</Status></div><div className="za-card-body"><div className="za-promo-product"><ProductVisual product={products[0]} /><div><strong>AeroForge X5 FPV Racing Drone</strong><small>20% off · Oct 28 – Oct 31, 2026</small><small>2 days · 05 hours remaining</small></div></div><div className="za-promo-metrics"><span>Orders today <strong>18</strong></span><span>Conversion <strong>4.8%</strong></span><span>Saved by <strong>74</strong></span></div><div className="za-inline-actions"><PageButton onClick={() => setShowModal("edit-promotion")}>Edit deal</PageButton><PageButton danger onClick={() => toastMessage("Today's deal has been paused.")}>Pause</PageButton></div></div></section><section className="za-card"><div className="za-card-head"><div><h2>This Week's Deal</h2><small>Secondary campaign</small></div><Status>Scheduled</Status></div><div className="za-card-body"><div className="za-promo-product"><ProductVisual product={products[1]} /><div><strong>VoltEdge 4S 1500mAh LiPo Battery</strong><small>17% off · Nov 1 – Nov 7, 2026</small><small>Starts in 2 days</small></div></div><div className="za-inline-actions"><PageButton onClick={() => setShowModal("edit-promotion")}>Edit deal</PageButton><PageButton onClick={() => toastMessage("Weekly promotion moved to draft.")}>Move to draft</PageButton></div></div></section></div>
      <section className="za-card" style={{ marginTop: 14 }}><div className="za-card-head"><div><h2>Coupon codes</h2><small>Rules, limits and expiry are enforced at checkout.</small></div><PageButton onClick={() => setShowModal("new-coupon")}><Plus size={13} /> Add coupon</PageButton></div><div className="za-table-wrap"><table><thead><tr><th>Code</th><th>Offer</th><th>Minimum order</th><th>Usage</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead><tbody>{[{ code: "BUILD10", offer: "10% off", min: "₹2,000", usage: "184 / 500", expiry: "30 Nov 2026", status: "Active" }, { code: "FIRST500", offer: "₹500 off", min: "₹4,000", usage: "72 / 200", expiry: "15 Nov 2026", status: "Active" }, { code: "FLEET15", offer: "15% off", min: "₹25,000", usage: "18 / 50", expiry: "7 Nov 2026", status: "Scheduled" }].map((coupon) => <tr key={coupon.code}><td><strong>{coupon.code}</strong></td><td>{coupon.offer}</td><td>{coupon.min}</td><td>{coupon.usage}</td><td>{coupon.expiry}</td><td><Status>{coupon.status}</Status></td><td><button className="za-mini-button" onClick={() => toastMessage(`${coupon.code} coupon settings opened.`)}>Edit</button></td></tr>)}</tbody></table></div></section>
    </>;
  }

  function reportsPage() {
    return <>
      {pageHeader("Reports & GST", "Review store performance and prepare accountant-ready tax summaries.", <><select className="za-sort" value={reportRange} onChange={(event) => setReportRange(event.target.value)}><option>This month</option><option>Last month</option><option>This quarter</option><option>This year</option><option>Custom range</option></select><PageButton onClick={() => exportCsv("zeptron-gst-report.csv", [["Invoice", "Customer", "HSN", "Taxable value", "CGST", "SGST", "IGST"], ["ZP-240831-INV", "Arjun Mehta", "8807", "18203", "1638", "1638", "0"]])}><Download size={13} /> Export CSV</PageButton></>)}
      <div className="za-kpi-grid">{[{ label: "Gross sales", value: "₹28,46,190", icon: Wallet }, { label: "Tax collected", value: "₹4,34,161", icon: FileText }, { label: "B2B invoices", value: "186", icon: BriefcaseIcon }, { label: "B2C invoices", value: "2,232", icon: Users }, { label: "Returns / replacements", value: "14", icon: RotateCcw }].map((item) => <div className="za-card za-kpi" key={item.label}><div className="za-kpi-top"><span>{item.label}</span><span className="za-kpi-icon"><item.icon size={15} /></span></div><strong>{item.value}</strong><small>Report period · {reportRange}</small></div>)}</div>
      <div className="za-report-grid"><section className="za-card"><div className="za-card-head"><h2>Revenue by month</h2><small>₹ (lakh)</small></div><div className="za-card-body"><RevenueChart /></div></section><section className="za-card"><div className="za-card-head"><h2>GST split</h2><small>Taxable value</small></div><div className="za-card-body"><div className="za-donut-wrap"><div className="za-donut" /><div className="za-legend"><span><i />CGST · ₹2.17L</span><span><i />SGST · ₹2.17L</span><span><i />IGST · ₹0.48L</span><span><i />B2B credit · ₹3.92L</span></div></div></div></section><section className="za-card"><div className="za-card-head"><h2>Order health</h2><small>By status</small></div><div className="za-card-body">{[{ label: "Delivered", value: 86 }, { label: "In transit", value: 24 }, { label: "Processing", value: 12 }, { label: "Replacement", value: 4 }].map((item) => <div className="za-bar-row" key={item.label}><span>{item.label}</span><span className="za-bar-track"><span className="za-bar-fill" style={{ width: `${item.value}%`, display: "block" }} /></span><strong>{item.value}</strong></div>)}</div></section></div>
      <section className="za-card" style={{ marginTop: 14 }}><div className="za-card-head"><div><h2>GST invoice summary</h2><small>Period: 1–30 Oct 2026 · HSN and tax breakup</small></div><PageButton onClick={() => window.print()}><FileText size={13} /> Print / PDF</PageButton></div><div className="za-table-wrap"><table><thead><tr><th>Invoice</th><th>Date</th><th>Buyer type</th><th>Taxable value</th><th>CGST</th><th>SGST</th><th>IGST</th><th>HSN</th></tr></thead><tbody>{[["ZP-240831-INV", "28 Oct", "B2C", "₹18,203", "₹1,638", "₹1,638", "—", "8807"], ["ZP-240824-INV", "27 Oct", "B2B", "₹42,203", "—", "—", "₹7,597", "8504"], ["ZP-240811-INV", "24 Oct", "B2C", "₹5,500", "₹495", "₹495", "—", "8504"]].map((row) => <tr key={row[0]}>{row.map((cell) => <td key={cell}>{cell}</td>)}</tr>)}</tbody></table></div></section>
    </>;
  }

  function staffPage() {
    return <>
      {pageHeader("Staff & roles", "Invite teammates with their Zeptron email. Roles control what each person can see and do.", <PageButton primary onClick={() => setShowModal("invite-staff")}><Plus size={13} /> Invite staff member</PageButton>)}
      <div className="za-notice" style={{ marginBottom: 14 }}><LockKeyhole size={14} /><span>Staff sign in with their Zeptron company email. Each person can hold multiple roles; permissions combine. Changes take effect on next sign-in and are recorded in the audit log.</span></div>
      <section className="za-card"><div className="za-card-head"><div><h2>Team access</h2><small>{staff.filter((member) => member.active).length} active team members</small></div><button className="za-link-button" onClick={() => routeTo("reports")}>View audit log <ArrowRight size={12} /></button></div><div className="za-table-wrap"><table><thead><tr><th>Team member</th><th>Access roles</th><th>Account</th><th>Last active</th><th>Added</th><th>Actions</th></tr></thead><tbody>{staff.map((member, index) => <tr key={member.email}><td><div className="za-profile-chip"><span className="za-avatar">{member.initials}</span><span><strong>{member.name}</strong><small>{member.email}</small></span></div></td><td><div className="za-role-badges">{member.roles.map((memberRole) => <Status key={memberRole}>{memberRole}</Status>)}</div></td><td><Status>{member.active ? "Active" : "Inactive"}</Status></td><td>Today · 9:18 am</td><td>{index === 0 ? "14 Mar 2025" : "Aug 2026"}</td><td><div className="za-inline-actions"><button className="za-mini-button" onClick={() => setShowModal(`staff-${index}`)}>Edit roles</button><button className="za-mini-button" onClick={() => setStaff((current) => current.map((item) => item.email === member.email ? { ...item, active: !item.active } : item))}>{member.active ? "Deactivate" : "Reactivate"}</button></div></td></tr>)}</tbody></table></div></section>
      <section className="za-card" style={{ marginTop: 14 }}><div className="za-card-head"><h2>Role permissions</h2><small>Least privilege by default</small></div><div className="za-permission-matrix"><div className="za-permission-head"><span>Workspace area</span><span>Owner/Admin</span><span>Inventory</span><span>Orders</span><span>Support</span></div>{["Products & pricing", "Stock & alerts", "Orders & shipping", "Tickets & chat history", "Customers & GST", "Reports & staff"].map((area, index) => <div className="za-permission-row" key={area}><span>{area}</span>{[0, 1, 2, 3].map((roleIndex) => <span key={roleIndex}>{roleIndex === 0 || (index === 1 && roleIndex === 1) || (index === 2 && roleIndex === 2) || (index === 3 && roleIndex === 3) || (index === 4 && roleIndex === 2) ? <Check size={13} /> : "—"}</span>)}</div>)}</div></section>
    </>;
  }

  function contactPage() {
    return <>
      {pageHeader("Contact Zeptron", "For sales enquiries, product availability, or business orders, contact our sales team.")}
      <section className="za-card za-customer-support-contact">
        <span className="za-customer-support-icon"><Mail size={22} /></span>
        <div><div className="za-eyebrow">Sales team</div><h2>We’re ready to help.</h2><p>Share what you’re looking for and our sales team will get back to you. For an order issue, use Help &amp; support so we can connect your request to the right order.</p><a href="mailto:sales@zeptron.co">sales@zeptron.co</a></div>
        <PageButton primary onClick={() => routeTo("quotes")}>Request a business quote <ArrowRight size={13} /></PageButton>
      </section>
      <div className="za-notice" style={{ marginTop: 12 }}><LifeBuoy size={14} /><span>Need help with an existing order? <button type="button" className="za-inline-text-button" onClick={() => routeTo("support")}>Visit Help &amp; support</button></span></div>
    </>;
  }

  function supportPage() {
    if (isCustomer) return <>
      {pageHeader("Contact Zeptron support", "Need a person? Reach the support team directly, or raise order-specific help from your order details.")}
      <section className="za-card za-customer-support-contact">
        <span className="za-customer-support-icon"><LifeBuoy size={22} /></span>
        <div><div className="za-eyebrow">Zeptron support</div><h2>We’re here to help.</h2><p>For order questions, open Orders & tracking and choose <strong>Contact order support</strong>. Our team will create a ticket and call you shortly.</p><a href={`mailto:${supportEmail}`}>{supportEmail}</a></div>
        <PageButton primary onClick={() => routeTo("orders")}>Go to your orders <ArrowRight size={13} /></PageButton>
      </section>
    </>;

    const demoTickets = [
      { id: "TKT-2081", customer: "Arjun Mehta", issue: "Battery connector compatibility", state: ticketResolved ? "Resolved" : "Open", time: "12 min ago" },
      { id: "TKT-2078", customer: "M. Iyer", issue: "Where is my shipment?", state: "Waiting", time: "43 min ago" },
      { id: "TKT-2074", customer: "Skybound Robotics", issue: "GST invoice update", state: "Open", time: "2 hrs ago" },
    ];
    const tickets = [
      ...orderSupportTickets.map((ticket) => ({ id: ticket.id, customer: ticket.customer, issue: ticket.issue, state: ticket.status, time: ticket.time })),
      ...demoTickets,
    ];
    const activeOrderSupportTicket = orderSupportTickets.find((ticket) => ticket.id === activeTicket);
    const activeTicketStatus = activeOrderSupportTicket?.status ?? (ticketResolved ? "Resolved" : "Open");
    return <>
      {pageHeader(role === "Support" ? "Support ticket queue" : "Support desk", "Conversations hand off to a ticket so customers keep a clear reference number.", <PageButton onClick={() => toastMessage("Ticket queue refreshed.")}><RefreshCw size={13} /> Refresh</PageButton>)}
      <div className="za-support-grid">
        <section className="za-card"><div className="za-card-head"><div><h2>Open tickets</h2><small>{tickets.length} tickets · newest first</small></div><Status>{`${tickets.filter((ticket) => ticket.state !== "Resolved").length} open`}</Status></div>{tickets.map((ticket) => <button className={`za-ticket-row${activeTicket === ticket.id ? " active" : ""}`} key={ticket.id} onClick={() => { setActiveTicket(ticket.id); setTicketResolved(false); }}><span><strong>{ticket.id} · {ticket.customer}</strong><small>{ticket.issue} · {ticket.time}</small></span><Status>{ticket.state}</Status></button>)}</section>
        <section className="za-card">
          <div className="za-card-head"><div><h2>Ticket {activeTicket}</h2><small>{activeOrderSupportTicket ? `Order-linked support · ${activeOrderSupportTicket.orderId}` : "Linked chat history · read-only order context"}</small></div><Status>{activeTicketStatus}</Status></div>
          <div className="za-card-body">
            {activeOrderSupportTicket ? <>
              <div className="za-ticket-customer"><span className="za-avatar">{activeOrderSupportTicket.customer.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span><span><strong>{activeOrderSupportTicket.customer}</strong><small>{activeOrderSupportTicket.email} · Order {activeOrderSupportTicket.orderId}</small></span><button className="za-mini-button" onClick={() => routeTo("adminOrders")}>View order</button></div>
              <div className="za-order-ticket-summary"><div className="za-eyebrow">Customer request</div><strong>{activeOrderSupportTicket.issue}</strong><p>Customer asked for help with this order and requested a call from the support team.</p></div>
              <div className="za-inline-actions"><PageButton primary onClick={() => toastMessage(`Reply composer opened for ${activeOrderSupportTicket.id}.`)}><MessageSquareText size={13} /> Reply to customer</PageButton><PageButton onClick={() => { setOrderSupportTickets((current) => current.map((ticket) => ticket.id === activeOrderSupportTicket.id ? { ...ticket, status: "Resolved" } : ticket)); toastMessage(`${activeOrderSupportTicket.id} resolved.`); }}><Check size={13} /> Resolve ticket</PageButton></div>
            </> : <>
              <div className="za-ticket-customer"><span className="za-avatar">AM</span><span><strong>Arjun Mehta</strong><small>arjun.m@example.in · Order ZP-240831</small></span><button className="za-mini-button" onClick={() => routeTo("adminOrders")}>View order</button></div>
              <div className="za-transcript"><div><small>Customer · 10:04 am</small><p>I’m matching the battery to the AeroForge X5. Is this 4S pack compatible?</p></div><div className="za-transcript-bot"><small>Zeptron guide · 10:04 am</small><p>The AeroForge X5 is configured for 6S. I can suggest a compatible 6S pack, or bring in a build specialist.</p></div><div><small>Customer · 10:06 am</small><p>A specialist would be great. I don't want to choose the wrong pack.</p></div></div>
              <div className="za-inline-actions"><PageButton primary onClick={() => toastMessage("Reply composer opened for this ticket.")}><MessageSquareText size={13} /> Reply to customer</PageButton><PageButton onClick={() => { setTicketResolved(true); toastMessage("Ticket marked as resolved."); }}><Check size={13} /> Resolve ticket</PageButton></div>
            </>}
          </div>
        </section>
      </div>
      {role === "Support" && <div className="za-notice" style={{ marginTop: 14 }}><ShieldCheck size={14} />Support can see ticket history, customer contact and read-only order context; order and catalogue actions are restricted.</div>}
    </>;
  }

  function assistantPage() {
    return <>
      {pageHeader("Meet your build-sidekick", "Ask about compatibility, specs, parts, or what belongs in your next build.")}
      <div className="za-chat-layout"><section className="za-card za-chat-window"><div className="za-card-head"><div className="za-chat-title"><span className="za-chat-avatar"><Sparkles size={16} /></span><span><h2>Zep · Zeptron product guide</h2><small>Knows the live product catalogue</small></span></div><Status>Available</Status></div><div className="za-chat-messages" ref={chatMessagesRef} role="log" aria-live="polite">{chatMessages.map((message, index) => renderChatMessage(message, index, "page"))}<div className="za-chat-recommendation"><div className="za-eyebrow">A good starting point</div><button onClick={() => openProduct(products[2])}><span className="za-thumb"><Cpu size={20} /></span><span><strong>TorqueLab 2207 1750KV Motor</strong><small>Works well in a 5-inch 6S build</small></span><ChevronRight size={13} /></button><button onClick={() => openProduct(products[4])}><span className="za-thumb"><Layers3 size={20} /></span><span><strong>Nexus 45A Power Module</strong><small>Match current rating to your motors</small></span><ChevronRight size={13} /></button></div></div><form className="za-chat-input" onSubmit={(event) => { event.preventDefault(); sendChat(); }}><input value={showChatInput} onChange={(event) => setShowChatInput(event.target.value)} placeholder="Ask about a build or product spec..." /><button className="za-icon-button" type="submit" aria-label="Send message"><Send size={16} /></button></form></section><aside><section className="za-card"><div className="za-card-head"><h2>Useful shortcuts</h2></div><div className="za-card-body za-quick-links"><button onClick={() => routeTo("catalog")}><Search size={14} /> Search product specs</button><button onClick={() => routeTo("quotes")}><FileText size={14} /> Ask for a custom build</button><button onClick={() => routeTo("orders")}><Truck size={14} /> Track an order</button></div></section><div className="za-notice" style={{ marginTop: 12 }}><LockKeyhole size={14} /><span>If your question needs a person, hand it off to Support. Your chat will be linked to a ticket reference.</span></div><PageButton primary onClick={() => { setActiveTicket("TKT-2084"); setPage("support"); toastMessage("Support ticket TKT-2084 created."); }} icon={<LifeBuoy size={14} />}>Talk to Support</PageButton></aside></div>
    </>;
  }

  function compliancePage() {
    const policies: Record<string, { title: string; summary: string; details: string[] }> = {
      DGCA: { title: "Drone & DGCA guidance", summary: "Fly responsibly. Rules depend on drone class, location, weight, and intended use.", details: ["Check the latest DGCA Digital Sky requirements before every flight.", "Verify airspace zones and local permissions for your location.", "Registration, pilot certification, and remote pilot requirements may apply.", "Product listing notes are guidance only; consult official DGCA sources for current rules."] },
      Privacy: { title: "Privacy policy", summary: "We use account, order, and support information to operate the Zeptron store and care for your purchases.", details: ["We collect profile details, saved addresses, orders, and support conversations.", "Payment credentials are handled by Razorpay; raw card data is not stored by Zeptron.", "You can request access, correction, or deletion of personal information.", "Chatbot history is retained with linked support tickets for service and audit."] },
      Returns: { title: "Replacement policy", summary: "Eligible items can be reviewed for replacement within 7 days of delivery.", details: ["Items should be returned in original condition with included accessories.", "Replacement approval is reviewed by the Zeptron team.", "The current workflow supports replacement only; refunds are not available here.", "Start from Orders & tracking and include photos or details that explain the issue."] },
      Shipping: { title: "Shipping policy", summary: "Standard delivery is fulfilled through DTDC. Availability and shipping charge depend on pincode and package weight.", details: ["Pincode serviceability is checked during checkout.", "Estimated delivery is shown before payment; tracking is shared at dispatch.", "Shipping charges are shown at checkout and may vary by pincode and package weight.", "Online payment is completed securely before the order is placed."] },
    };
    const policy = policies[activePolicy];
    return <>
      {pageHeader("Policies & compliance", "Clear guidance for responsible flying, privacy, delivery, and replacements.")}
      <div className="za-order-tabs">{Object.keys(policies).map((key) => <button key={key} className={key === activePolicy ? "active" : ""} onClick={() => setActivePolicy(key)}>{key === "DGCA" ? "Drone / DGCA" : key}</button>)}</div>
      <section className="za-policy-card"><div className="za-eyebrow">Zeptron guide</div><h1>{policy.title}</h1><p>{policy.summary}</p><div className="za-policy-details">{policy.details.map((detail, index) => <div key={detail}><span>{String(index + 1).padStart(2, "0")}</span><p>{detail}</p></div>)}</div><div className="za-policy-meta"><span>Last updated · 30 October 2026</span><span>Reviewed by Zeptron support</span></div></section>
      <section className="za-card" style={{ marginTop: 14 }}><div className="za-card-head"><h2>Need help understanding a policy?</h2><LifeBuoy size={15} /></div><div className="za-card-body"><p className="za-subtle">Our support team can clarify the store process. For legal or regulatory requirements, always consult the latest official guidance.</p><PageButton primary onClick={() => routeTo("assistant")}>Ask the product guide <ArrowRight size={13} /></PageButton></div></section>
    </>;
  }

  function settingsPage() {
    return <>
      {pageHeader("Security & platform settings", "Protected access, payment handling, and operational integrations.")}
      <div className="za-settings-grid"><section className="za-card"><div className="za-card-head"><h2>Security baseline</h2><Status>Configured</Status></div><div className="za-card-body">{[{ icon: LockKeyhole, title: "Transport security", text: "TLS 1.2+ enforced across store and account pages", state: "Protected" }, { icon: ShieldCheck, title: "Card data", text: "Razorpay tokenisation · no raw card data stored", state: "PCI scope reduced" }, { icon: Users, title: "Staff access", text: "Role-based access control · least privilege", state: "Active" }, { icon: Clock3, title: "Admin idle timeout", text: "Session expires after 30 minutes of inactivity", state: "30 minutes" }, { icon: Smartphone, title: "Customer sessions", text: "Remember Me supports 7-day sessions", state: "7 days" }].map((item) => <div className="za-setting-row" key={item.title}><span className="za-setting-icon"><item.icon size={15} /></span><div><strong>{item.title}</strong><small>{item.text}</small></div><Status>{item.state}</Status></div>)}</div></section><section className="za-card"><div className="za-card-head"><h2>Connected services</h2><Settings size={15} /></div><div className="za-card-body">{[{ icon: Wallet, name: "Razorpay", purpose: "UPI · cards · netbanking", state: "Connected" }, { icon: Truck, name: "DTDC", purpose: "Serviceability · shipment tracking", state: "Connected" }, { icon: Bell, name: "Email notifications", purpose: "Orders · shipping · stock alerts", state: "Connected" }, { icon: Sparkles, name: "Catalogue knowledge sync", purpose: "Product data for Zep guide", state: "Synced 9:12 am" }].map((item, index) => <div className="za-service-row" key={item.name}><span className="za-setting-icon"><item.icon size={15} /></span><span><strong>{item.name}</strong><small>{item.purpose}</small></span><Status>{item.state}</Status>{index === 3 && <button className="za-mini-button" onClick={() => setShowModal("sync-kb")}>Sync now</button>}</div>)}</div></section></div>
      <section className="za-card" style={{ marginTop: 14 }}><div className="za-card-head"><h2>Infrastructure & performance</h2><Status>Healthy</Status></div><div className="za-card-body za-four-grid">{[{ label: "Homepage p95 load", value: "1.8 sec" }, { label: "Product page p95", value: "1.6 sec" }, { label: "Concurrent sessions", value: "118 / 200" }, { label: "Service health", value: "All systems go" }].map((item) => <div className="za-mini-stat" key={item.label}><small>{item.label}</small><strong>{item.value}</strong></div>)}</div></section>
      <div className="za-notice" style={{ marginTop: 13 }}><CircleAlert size={14} />Infrastructure provisioning, deployment architecture, cloud costs, and formal compliance validation require production configuration.</div>
    </>;
  }

  function mobilePage() {
    return <>
      {pageHeader("Zeptron in your pocket", "A shared storefront across web and native apps, with push updates where customers need them.")}
      <div className="za-mobile-hero"><div className="za-phone-shell"><div className="za-phone-top" /><div className="za-phone-screen"><div className="za-phone-brand"><img src="/images/zeptron-logo.webp" alt="Zeptron" /></div><div className="za-phone-search"><Search size={12} /> Search drones, batteries, motors</div><div className="za-phone-campaign"><small>BUILT FOR THE CURIOUS</small><strong>Make your next<br />idea take flight.</strong><button onClick={() => routeTo("catalog")}>Browse gear <ArrowRight size={11} /></button></div><div className="za-phone-tile-row">{products.slice(0, 2).map((product) => <button key={product.id} onClick={() => openProduct(product)}><ProductVisual product={product} /><strong>{product.name}</strong><small>{money(product.price)}</small></button>)}</div><div className="za-phone-notification"><span><Bell size={13} /></span><div><strong>Your AeroForge is on the way</strong><small>DTDC tracking updated · 4 min ago</small></div></div><div className="za-phone-tabs"><Home size={14} /><Search size={14} /><Heart size={14} /><UserRound size={14} /></div></div></div><div className="za-mobile-copy"><div className="za-eyebrow">One account. Every channel.</div><h2>Same workshop,<br />wherever you build.</h2><p>Web, iOS, and Android share one product catalogue, inventory record, customer account, cart, and order queue.</p><div className="za-platform-cards"><div><Smartphone size={18} /><strong>iOS application</strong><small>App Store ready design</small><Status>Shared account</Status></div><div><Smartphone size={18} /><strong>Android application</strong><small>Google Play ready design</small><Status>Shared account</Status></div></div><section className="za-card" style={{ marginTop: 15 }}><div className="za-card-head"><h2>Push notification preferences</h2></div><div className="za-card-body">{[{ key: "email" as const, label: "Order and shipping emails" }, { key: "push" as const, label: "Order status push alerts" }, { key: "restock" as const, label: "Back-in-stock and offers" }].map((item) => <label className="za-setting-row" key={item.key}><span><strong>{item.label}</strong><small>Update preferences across your devices</small></span><input type="checkbox" checked={notificationSettings[item.key]} onChange={() => setNotificationSettings((current) => ({ ...current, [item.key]: !current[item.key] }))} /></label>)}</div></section></div></div>
    </>;
  }

  function successPage() {
    const order = placedOrder;
    const orderAddress = order?.shippingAddress;
    function trackPlacedOrder() {
      const orderRecord = order ? orders.find((item) => item.id === order.reference) : undefined;
      if (orderRecord) {
        setSelectedOrder(orderRecord);
        setCustomerOrderDetailOpen(true);
      } else {
        setCustomerOrderDetailOpen(false);
      }
      routeTo("orders");
    }
    return <div className="za-success-layout"><div className="za-success-mark"><Check size={26} /></div><div className="za-eyebrow">Order placed</div><h1>You're all set for takeoff.</h1><p>Your payment was approved by the mock provider. We’ve sent your receipt and delivery updates to <strong>{order?.email ?? accountProfile.email}</strong>.</p><section className="za-card"><div className="za-card-body"><div className="za-total-row"><span>Order reference</span><strong>{order?.reference ?? "ZP-240842"}</strong></div><div className="za-total-row"><span>Payment</span><strong>{order?.method ?? `Razorpay Test · ${payment}`} · confirmed</strong></div><div className="za-total-row"><span>Delivery</span><strong>{orderAddress ? `${orderAddress.city}, ${orderAddress.state} ${orderAddress.postalCode}` : "DTDC standard · 3–6 days"}</strong></div><div className="za-total-row"><span>Total paid</span><strong>{money(order?.total ?? total)}</strong></div></div></section><div className="za-success-actions"><PageButton primary onClick={trackPlacedOrder}>Track your order <Truck size={14} /></PageButton><PageButton onClick={() => routeTo("home")}>Back to the workshop</PageButton></div></div>;
  }

  function renderPage() {
    switch (page) {
      case "home": return storeHome();
      case "catalog": return catalogPage();
      case "categories": return categoriesOverviewPage();
      case "search": return catalogPage();
      case "product": return productPage();
      case "cart": return cartPage();
      case "checkout": return checkoutPage();
      case "success": return successPage();
      case "orders": return customerOrders();
      case "wishlist": return <>{pageHeader("Your wishlist", "The gear you’ve saved for a future build.")}{wishlist.length ? <div className="za-product-grid">{products.filter((product) => wishlist.includes(product.id)).map((product) => productCard(product))}</div> : <div className="za-empty"><Heart size={23} /><strong>No saved gear yet.</strong>Keep a useful part close by with the heart button.<PageButton primary onClick={() => routeTo("catalog")}>Browse the workshop <ArrowRight size={13} /></PageButton></div>}</>;
      case "account": return accountPage();
      case "auth": return authPage();
      case "assistant": return assistantPage();
      case "support": return supportPage();
      case "contact": return contactPage();
      case "quotes": return quotePage();
      case "dashboard": return adminDashboard();
      case "adminCatalog": return adminCatalogPage();
      case "inventory": return inventoryPage();
      case "adminOrders": return adminOrdersPage();
      case "returns": return returnsPage();
      case "customers": return customersPage();
      case "promotions": return promotionsPage();
      case "reports": return reportsPage();
      case "staff": return staffPage();
      case "compliance": return compliancePage();
      case "settings": return settingsPage();
      case "mobile": return mobilePage();
    }
  }

  function openCategoryMenu(name: string, target: HTMLElement) {
    const shell = target.closest<HTMLElement>(".za-store-navigation-shell");
    if (!shell) return;
    const shellRect = shell.getBoundingClientRect();
    const triggerRect = target.getBoundingClientRect();
    const menuWidth = Math.min(480, Math.max(240, shellRect.width - 24));
    const left = Math.max(12, Math.min(triggerRect.left - shellRect.left, shellRect.width - menuWidth - 12));
    setNavMenuLeft(left);
    setActiveNavCategory(name);
  }
  function toggleCategoryMenu(name: string, target: HTMLElement) {
    if (activeNavCategory === name) {
      setActiveNavCategory(null);
      return;
    }
    openCategoryMenu(name, target);
  }
  function scrollCategoryNav(direction: -1 | 1) {
    const nav = categoryNavRef.current;
    if (!nav) return;
    nav.scrollBy({ left: direction * Math.min(nav.clientWidth * 0.7, 360), behavior: "smooth" });
  }
  function handleCategoryNavWheel(event: React.WheelEvent<HTMLElement>) {
    const nav = event.currentTarget;
    const hasHorizontalOverflow = nav.scrollWidth > nav.clientWidth + 2;
    if (hasHorizontalOverflow && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      nav.scrollLeft += event.deltaY;
    }
  }

  const isStorefrontHome = isCustomer && page === "home";
  const isStorefrontPage = isCustomer;
  const activeNavigationCategory = navigationItems.find((item) => item.name === activeNavCategory);
  if (page === "auth") return <AuthExperience imagePrefix="" initialPath={getInitialSearchParams().get("authScreen") || "/login"} onExit={(destination) => routeTo(destination.includes("page=compliance") ? "compliance" : destination.startsWith("/admin") ? "dashboard" : "home")} />;
  return <div ref={applicationRootRef} className={`za${isStorefrontPage ? " za-storefront-mode" : ""}${page === "product" ? " za-product-storefront" : ""}${page === "search" ? " za-search-results-page" : ""}`} onClickCapture={(event) => {
    if (activeNavCategory && event.target instanceof Element && !event.target.closest(".za-store-navigation-shell")) setActiveNavCategory(null);
    if (accountMenuOpen && event.target instanceof Element && !event.target.closest(".za-account-menu-wrap")) setAccountMenuOpen(false);
  }}>
    {isStorefrontPage && <div className="za-store-utility"><span><Truck size={12} /> Fast dispatch · tracked delivery options <i /> GST invoice available</span><div><button onClick={() => routeTo("orders")}>Track order</button><i /><button onClick={() => routeTo("support")}>Support</button><i /><a href="tel:+919876543210">+91 98765 43210</a></div></div>}
    <header className="za-topbar">
      <div className="za-brand"><a className="za-logo" href="#home" onClick={(event) => { event.preventDefault(); routeTo("home"); }} aria-label="Zeptron home"><img src="/images/zeptron-logo.webp" alt="Zeptron" /></a>{isCustomer ? <span className="za-store-tagline">{storeTagline}</span> : <div className="za-brand-caption"><strong>Store operations</strong>Zeptron · staff console</div>}</div>
      <label className="za-global-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") routeTo("search"); }} placeholder={role === "Customer" || role === "Business Buyer" ? "What are we hunting for today?" : "Search products, orders, customers..."} /><button className="za-search-clear" aria-label="Search" onClick={() => routeTo("search")}><ArrowRight size={13} /></button></label>
      <div className="za-global-actions">
        {isStorefrontPage && <div className="za-account-menu-wrap" onMouseEnter={() => setAccountMenuOpen(true)} onMouseLeave={() => setAccountMenuOpen(false)} onFocusCapture={() => setAccountMenuOpen(true)} onBlurCapture={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setAccountMenuOpen(false);
        }} onKeyDown={(event) => {
          if (event.key === "Escape") {
            setAccountMenuOpen(false);
            accountMenuTriggerRef.current?.focus();
          }
        }}>
          <button ref={accountMenuTriggerRef} type="button" className="za-store-header-link" aria-label="Account menu" aria-expanded={accountMenuOpen} aria-controls="za-account-dropdown" onClick={() => setAccountMenuOpen(true)}><UserRound size={15} /><span>{`${accountProfile.firstName} ${accountProfile.lastName}`.trim()}</span></button>
          {accountMenuOpen && <nav className="za-account-dropdown" id="za-account-dropdown" aria-label="Account menu">
            <button type="button" onClick={() => { setAccountMenuOpen(false); routeTo("auth"); }}><UserRound size={15} /><span>Sign in or create account</span></button>
            <button type="button" onClick={() => navigateFromAccountMenu("account", "za-account-profile")}><UserRound size={15} /><span>My Profile</span></button>
            <button type="button" onClick={() => navigateFromAccountMenu("account", "za-account-addresses")}><MapPin size={15} /><span>My Addresses</span></button>
            <button type="button" onClick={() => navigateFromAccountMenu("orders")}><Package size={15} /><span>My Orders</span></button>
            <button type="button" onClick={() => navigateFromAccountMenu("wishlist")}><Heart size={15} /><span>Wishlist</span></button>
            <button type="button" onClick={() => navigateFromAccountMenu("account", "za-account-security")}><LockKeyhole size={15} /><span>Account Security</span></button>
            <button type="button" className="za-account-dropdown-logout" onClick={() => navigateFromAccountMenu("auth")}><LogOut size={15} /><span>Logout</span></button>
          </nav>}
        </div>}
        {isStorefrontPage && <button className="za-store-header-link" onClick={() => routeTo("wishlist")}><Heart size={15} /><span>Wishlist</span>{wishlist.length > 0 && <i>{wishlist.length}</i>}</button>}
        {!isStorefrontPage && <select className="za-role-select" value={role} aria-label="Preview workspace role" onChange={(event) => setWorkspace(event.target.value as Role)}>{roleOptions.map((option) => <option key={option} value={option}>{option === "Owner/Admin" ? "Owner / Admin" : option}</option>)}</select>}
        {!isStorefrontPage && <button className="za-icon-button" onClick={() => routeTo("support")} aria-label="Notifications"><Bell size={17} /><span className="za-count">4</span></button>}
        <button className="za-icon-button" onClick={() => routeTo("cart")} aria-label={`Cart with ${cartCount} items`}><ShoppingCart size={17} />{cartCount > 0 && <span className="za-count">{cartCount}</span>}</button>
      </div>
    </header>
    {isStorefrontPage && <div className="za-store-navigation-shell" onMouseLeave={() => setActiveNavCategory(null)} onKeyDown={(event) => { if (event.key === "Escape") setActiveNavCategory(null); }} onBlurCapture={(event) => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setActiveNavCategory(null);
    }}>
      <div className="za-category-scroll-container">
        {categoryNavScroll.left && <button type="button" className="za-category-nav-scroll-button left" aria-label="Scroll categories left" onClick={() => scrollCategoryNav(-1)}><ChevronLeft size={14} /></button>}
        <nav ref={categoryNavRef} className="za-store-category-nav" aria-label="Shop categories" onWheel={handleCategoryNavWheel}>
          <button type="button" className={`za-nav-home${page === "home" ? " active" : ""}`} aria-label="Go to shop home" title="Home" onClick={() => { setActiveNavCategory(null); routeTo("home"); }}><Home size={16} /></button>
          {navigationItems.map((item) => <div className={`za-nav-category${activeNavCategory === item.name ? " active" : ""}`} key={item.name} onMouseEnter={(event) => {
            if (!window.matchMedia("(max-width: 850px)").matches) openCategoryMenu(item.name, event.currentTarget.querySelector("button") ?? event.currentTarget);
          }}>
            <button className="za-nav-category-link" onFocus={(event) => {
              if (!window.matchMedia("(max-width: 850px)").matches) openCategoryMenu(item.name, event.currentTarget);
            }} onClick={() => navigateToCategory(item.categoryName)}><img className="za-header-category-image" src={getCategoryImage(orderedCategoryBlueprints.find(blueprint => blueprint.name === item.categoryName)?.visualType ?? products.find(product => getProductCategoryPath(product)[0] === item.categoryName)?.type ?? "drone")} alt="" />{item.name}</button>
            <button type="button" className="za-nav-category-toggle" aria-label={`Show ${item.name} subcategories`} aria-haspopup="true" aria-expanded={activeNavCategory === item.name} onClick={(event) => toggleCategoryMenu(item.name, event.currentTarget)}><ChevronDown size={11} /></button>
          </div>)}
          <button className="za-store-static-link" onClick={() => routeTo("quotes")}>Business</button>
          <button className="za-store-static-link" onClick={() => routeTo("support")}>Support</button>
        </nav>
        {categoryNavScroll.right && <button type="button" className="za-category-nav-scroll-button right" aria-label="Scroll categories right" onClick={() => scrollCategoryNav(1)}><ChevronRight size={14} /></button>}
      </div>
      {activeNavigationCategory && <div className="za-category-mega-menu" style={{ left: navMenuLeft }} role="region" aria-label={`${activeNavigationCategory.name} subcategories`}>
        <div className="za-category-menu-heading"><strong>{activeNavigationCategory.name}</strong><span>Subcategories</span></div>
        {activeNavigationCategory.subcategories.length ? activeNavigationCategory.subcategories.map((child) => <button className="za-category-menu-child" key={child} onClick={() => navigateToCategory(activeNavigationCategory.categoryName, child)}>{child}<ArrowRight size={12} /></button>) : <p className="za-category-menu-empty">No subcategories are listed for this category yet.</p>}
      </div>}
    </div>}
    <div className={`za-app-grid${isStorefrontPage ? " za-app-grid-storefront" : ""}`}>
      <aside className="za-sidebar">
        <div className="za-workspace"><small>Preview workspace</small><strong><span className="za-avatar">Z</span>{role === "Owner/Admin" ? "Owner Console" : role === "Inventory Manager" ? "Inventory Desk" : role === "Order Manager" ? "Order Desk" : role === "Support" ? "Support Desk" : role === "Business Buyer" ? "Business Buyer" : "Customer Shop"}<ChevronDown size={13} /></strong></div>
        <nav aria-label={`${role} navigation`}>{sections.map((group) => <div className="za-nav-group" key={group.label}><div className="za-nav-label">{group.label}</div>{group.items.map((item) => { const NavIcon = item.icon; return <button key={`${group.label}-${item.id}`} className={`za-nav-link${page === item.id ? " active" : ""}`} onClick={() => routeTo(item.id)} aria-current={page === item.id ? "page" : undefined}><NavIcon size={16} /><span>{item.label}</span>{item.badge && <span className="za-nav-number">{item.badge}</span>}</button>; })}</div>)}</nav>
        <div className="za-sidebar-foot"><div className="za-profile-chip"><span className="za-avatar">{isCustomer ? "AM" : role === "Support" ? "AB" : "KN"}</span><span><strong>{isCustomer ? "Arjun Mehta" : role === "Support" ? "Ananya Bose" : "Kavya Nair"}</strong><small>{role === "Customer" ? "Customer account" : role}</small></span><button className="za-icon-button" aria-label="Account settings" onClick={() => routeTo("account")}><Settings size={14} /></button></div></div>
      </aside>
      <main className="za-main">
        <div className="za-content">
          {page === "home" && !isStorefrontHome ? <div className="za-home-topline"><span>India-wide delivery · DTDC standard</span><button onClick={() => routeTo("compliance")}>Shipping & replacement policy <ArrowRight size={11} /></button></div> : null}
          {renderPage()}
          {isStorefrontPage ? <footer className="za-store-footer">
            <div className="za-store-footer-main"><div className="za-store-footer-brand"><img src="/images/zeptron-logo.webp" alt="Zeptron" /><p>{storeTagline}</p><StoreDownloadLinks /></div>
              <div><strong>Shop</strong><button onClick={() => routeTo("categories")}>All categories</button><button onClick={() => navigateToCategory("Life's Deals")}>Deals</button><button onClick={() => navigateToExplore({ source: "popular" })}>Popular products</button><button onClick={() => routeTo("quotes")}>Bulk orders</button></div>
              <div><strong>Support</strong><button onClick={() => { setFloatingAssistantOpen(true); setFloatingAssistantExpanded(true); }}>Product guide</button><button onClick={() => routeTo("orders")}>Track order</button><button onClick={() => routeTo("support")}>Help & support</button><button onClick={() => routeTo("compliance")}>Shipping & returns</button></div>
              <div><strong>Company</strong><a href="https://zeptron.co/" target="_blank" rel="noopener noreferrer">About Zeptron</a><button onClick={() => routeTo("compliance")}>Privacy policy</button><button onClick={() => routeTo("compliance")}>Terms & conditions</button><button onClick={() => routeTo("contact")}>Contact us</button></div>
              <div><strong>Secure payments</strong><span className="za-payment-marks">VISA&nbsp; · &nbsp;UPI&nbsp; · &nbsp;RuPay</span><small>Protected checkout for every build.</small></div>
            </div><div className="za-store-sales-contact"><div><strong>Sales team</strong><span>Bulk orders, product availability, and custom requests</span></div><a href="mailto:sales@zeptron.co"><Mail size={14} />sales@zeptron.co</a></div><div className="za-store-footer-bottom"><span>© 2026 Zeptron. All rights reserved.</span><StoreSocialLinks onUnavailable={name => toastMessage(`${name} link is not configured in this prototype.`)} /></div>
          </footer> : <footer className="za-footer"><span><ShieldCheck size={12} /> Secure · accessible · responsive</span><span>Prototype with sample data · Zeptron E-Commerce Platform</span></footer>}
        </div>
      </main>
    </div>
    <div className={`za-floating-assistant${floatingAssistantExpanded ? " expanded" : ""}`}>
      {floatingAssistantOpen ? <section className="za-floating-chat" role={floatingAssistantExpanded ? "dialog" : "complementary"} aria-label="Zeptron product assistant" aria-modal={floatingAssistantExpanded || undefined}>
        <div className="za-floating-chat-head"><span className="za-assistant-avatar"><Sparkles size={17} /></span><div><strong>Zeptron product guide</strong><small>Usually replies right away</small></div><div className="za-floating-chat-head-actions"><button type="button" aria-label={floatingAssistantExpanded ? "Minimize product guide" : "Expand product guide"} title={floatingAssistantExpanded ? "Minimize chat" : "Open full-height chat"} onClick={() => setFloatingAssistantExpanded((expanded) => !expanded)}>{floatingAssistantExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button><button type="button" aria-label="Close product guide" onClick={() => { setFloatingAssistantOpen(false); setFloatingAssistantExpanded(false); }}><X size={16} /></button></div></div>
        <div className="za-floating-chat-messages" ref={chatMessagesRef} role="log" aria-live="polite">{chatMessages.slice(-8).map((message, index) => renderChatMessage(message, index, "floating"))}</div>
        <form className="za-floating-chat-form" onSubmit={(event) => { event.preventDefault(); sendChat(); }}><input value={showChatInput} onChange={(event) => setShowChatInput(event.target.value)} placeholder="Ask about a product or part..." aria-label="Message the product guide" /><button type="submit" aria-label="Send message"><Send size={15} /></button></form>
      </section> : <div className="za-assistant-collapsed">{(page === "product" || page === "search") && <div className="za-assistant-greeting">Hi! How can I help you today?</div>}<button className="za-assistant-launch" aria-label="Open product guide" onClick={() => setFloatingAssistantOpen(true)}><Sparkles size={22} /><i /></button></div>}
    </div>
    {toast && <div className="za-toast" role="status" aria-live="polite"><Check size={15} />{toast}</div>}
    {showModal && <ModalLayer
      key={showModal}
      type={showModal}
      product={showModal === "write-review" ? orderReviewTarget?.product ?? selectedProduct : selectedProduct}
      reviewProductName={showModal === "write-review" ? orderReviewTarget?.productName : undefined}
      replacementOrder={selectedOrder}
      onClose={() => { setShowModal(""); setOrderReviewTarget(null); }}
      onToast={toastMessage}
      onAddProduct={addProduct}
      onCreateReplacement={createReplacementRequest}
      onSubmitReview={(rating, comment) => {
        const target = orderReviewTarget;
        if (!target) return;
        setSubmittedOrderReviews((current) => [...current, { ...target, rating, comment }]);
        if (target.product) {
          setProducts((current) => current.map((item) => {
            if (item.id !== target.product?.id) return item;
            const reviewCount = item.reviews + 1;
            return { ...item, reviews: reviewCount, rating: Number(((item.rating * item.reviews + rating) / reviewCount).toFixed(1)) };
          }));
        }
        setShowModal("");
        setOrderReviewTarget(null);
        toastMessage(`Thanks for reviewing ${target.productName}.`);
      }}
      onUpdateStock={(id, amount) => { setProducts((current) => current.map((item) => item.id === id ? { ...item, stock: Math.max(0, amount) } : item)); setInventory((current) => current.map((item) => item.id === id ? { ...item, stock: Math.max(0, amount) } : item)); setShowModal(""); toastMessage("Stock level updated."); }}
      onUpdateQuote={(index) => { setQuotes((current) => current.map((quote, i) => i === index ? { ...quote, status: "Quote sent" } : quote)); setQuoteRequestTab("Fulfilled"); setSelectedQuoteId(null); setShowModal(""); toastMessage("Quote response recorded and moved to Fulfilled."); }}
      onAddStaff={(member) => { setStaff((current) => [...current, { ...member, active: true, initials: member.name.split(" ").map((part) => part[0]).slice(0, 2).join("").toUpperCase() }]); setShowModal(""); toastMessage("Invite email queued for this demo."); }}
      onRole={role}
    />}
  </div>;
}

function RevenueChart() {
  return <svg className="za-chart" viewBox="0 0 600 190" role="img" aria-label="Revenue trend chart from October 1 to October 30">
    <defs><linearGradient id="za-chart-gradient" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#9b60ed" stopOpacity=".23" /><stop offset="1" stopColor="#9b60ed" stopOpacity="0" /></linearGradient></defs>
    {[24, 62, 100, 138].map((y) => <line key={y} x1="42" x2="588" y1={y} y2={y} className="za-chart-gridlines" />)}
    <path className="za-chart-fill" d="M42 129 L86 114 L130 122 L174 90 L218 99 L262 76 L306 93 L350 60 L394 68 L438 44 L482 55 L526 30 L570 39 L570 140 L42 140 Z" />
    <polyline className="za-chart-line" points="42,129 86,114 130,122 174,90 218,99 262,76 306,93 350,60 394,68 438,44 482,55 526,30 570,39" />
    {["1 Oct", "7 Oct", "14 Oct", "21 Oct", "30 Oct"].map((label, i) => <text key={label} className="za-chart-label" x={42 + i * 131} y="165">{label}</text>)}
  </svg>;
}

function LandmarkIcon() { return <Wallet size={18} />; }
function UploadIcon() { return <ArrowUpRight size={13} />; }
function EyeIcon() { return <Search size={12} />; }
function BriefcaseIcon() { return <Users size={15} />; }

function ModalLayer({ type, product, replacementOrder, reviewProductName, onClose, onToast, onAddProduct, onCreateReplacement, onSubmitReview, onUpdateStock, onUpdateQuote, onAddStaff, onRole }: {
  type: string;
  product: Product;
  replacementOrder: StoreOrder;
  reviewProductName?: string;
  onClose: () => void;
  onToast: (message: string) => void;
  onAddProduct: (product: Product) => void;
  onCreateReplacement: (order: StoreOrder, draft: ReplacementDraft) => void;
  onSubmitReview: (rating: number, comment: string) => void;
  onUpdateStock: (id: number, amount: number) => void;
  onUpdateQuote: (index: number) => void;
  onAddStaff: (member: { name: string; email: string; roles: string[] }) => void;
  onRole: Role;
}) {
  const [draftName, setDraftName] = useState(type==="edit-product"?product.name:"");
  const initialGstRate=product.gstRate??18;
  const initialBasePrice=product.basePrice??product.price/(1+initialGstRate/100);
  const [draftSku,setDraftSku]=useState(type==="edit-product"?product.sku:"");
  const [draftCategory,setDraftCategory]=useState(type==="edit-product"?product.category:categories[0]);
  const [draftBasePrice,setDraftBasePrice]=useState(type==="edit-product"?String(initialBasePrice):"");
  const [draftGstRate,setDraftGstRate]=useState(type==="edit-product"?String(initialGstRate):"18");
  const [draftProductDescription,setDraftProductDescription]=useState(type==="edit-product"?product.description??"":"");
  const [draftProductStock,setDraftProductStock]=useState(type==="edit-product"?product.stock:15);
  const [draftProductSpecs,setDraftProductSpecs]=useState(type==="edit-product"?product.specs.map(([label,value])=>`${label}: ${value}`).join("\n"):"");
  const [draftEmail, setDraftEmail] = useState("");
  const [draftStock, setDraftStock] = useState(product.stock);
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [replacementReason, setReplacementReason] = useState("Damaged on arrival");
  const [replacementDescription, setReplacementDescription] = useState("");
  const [replacementFiles, setReplacementFiles] = useState<File[]>([]);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState("");
  const quoteIndex = Number(type.split("-")[1]);
  const isQuoteResponse = type.startsWith("quote-") && type !== "quote-reply";
  function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const basePrice=Number(draftBasePrice);
    const gstRate=Number(draftGstRate);
    const specs=draftProductSpecs.split("\n").map((line)=>line.trim()).filter(Boolean).map((line):[string,string]=>{
      const separator=line.indexOf(":");
      return separator>0?[line.slice(0,separator).trim(),line.slice(separator+1).trim()]:["Specification",line];
    });
    if (!draftName.trim()||!draftSku.trim()||!Number.isFinite(basePrice)||basePrice<=0||!draftGstRate.trim()||!Number.isFinite(gstRate)||gstRate<0||gstRate>100||!draftProductDescription.trim()||!specs.length) {
      onToast("Complete the product details, description, specifications, base price, and valid GST rate.");
      return;
    }
    const categoryType:Record<string,Product["type"]>={Drones:"drone",Batteries:"battery",Motors:"motor",Chargers:"charger","Power Modules":"module","Technical Toys":"toy"};
    const customerPrice=Math.round((basePrice*(1+gstRate/100)+Number.EPSILON)*100)/100;
    onAddProduct({
      ...(type==="edit-product"?product:{} as Product),
      id:type==="edit-product"?product.id:0,
      name:draftName.trim(),
      brand:type==="edit-product"?product.brand:"Zeptron Select",
      category:draftCategory,
      basePrice,
      gstRate,
      price:customerPrice,
      description:draftProductDescription.trim(),
      rating:type==="edit-product"?product.rating:0,
      reviews:type==="edit-product"?product.reviews:0,
      stock:draftProductStock,
      threshold:type==="edit-product"?product.threshold:5,
      sku:draftSku.trim().toUpperCase(),
      type:categoryType[draftCategory]??(type==="edit-product"?product.type:"module"),
      specs,
    });
  }
  return <div className="za-modal-backdrop" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}><section className="za-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="za-modal-head"><div><div className="za-eyebrow">Zeptron workspace</div><h2 id="modal-title">{type === "write-review" ? "Rate and review this product" : type === "new-product" ? "Add a product" : type === "edit-product" ? "Edit product" : type === "bulk-upload" ? "Bulk product upload" : type === "new-category" ? "Create a category" : type === "invite-staff" ? "Invite a teammate" : type === "incoming-stock" ? "Record incoming stock" : type === "sync-kb" ? "Sync product knowledge" : type === "replacement" ? "Request a replacement" : type === "tracking" ? "DTDC tracking timeline" : type === "address" ? "Edit saved address" : type === "edit-profile" ? "Update account details" : type === "new-coupon" ? "Create coupon code" : type.includes("promotion") ? "Promotion details" : isQuoteResponse ? "Prepare a bulk quote" : type === "quote-reply" ? "New quote response" : type.startsWith("stock-") ? "Update stock threshold" : type.startsWith("staff-") ? "Edit staff roles" : "Continue"}</h2></div><button className="za-icon-button" onClick={onClose} aria-label="Close dialog"><X size={17} /></button></div>
      {type === "write-review" ? <form className="za-form-grid za-order-review-form" onSubmit={(event) => { event.preventDefault(); onSubmitReview(reviewRating, reviewText.trim()); }}>
          <div className="za-review-product-summary"><span className="za-review-product-icon"><Star size={16} /></span><span><strong>{reviewProductName ?? product.name}</strong><small>Verified purchase · delivered order</small></span></div>
          <div className="za-field full"><label id="order-review-rating-label">Your rating</label><div className="za-review-rating-picker" role="radiogroup" aria-labelledby="order-review-rating-label">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" role="radio" aria-checked={reviewRating === rating} aria-label={`${rating} star rating`} className={rating <= reviewRating ? "selected" : ""} onClick={() => setReviewRating(rating)}><Star size={21} fill={rating <= reviewRating ? "currentColor" : "none"} /></button>)}<span>{reviewRating} out of 5</span></div></div>
          <div className="za-field full"><label htmlFor="order-review-text">Your review</label><textarea id="order-review-text" required minLength={10} maxLength={800} value={reviewText} onChange={(event) => setReviewText(event.target.value)} placeholder="What did you like about this product? How did it work in your build?" /><small>{reviewText.length}/800 characters · At least 10 characters</small></div>
          <div className="za-field full"><PageButton primary>Submit review <Send size={13} /></PageButton></div>
        </form>
        : type === "new-product" || type === "edit-product" ? <form className="za-form-grid" onSubmit={saveProduct}>
          <div className="za-field full"><label>Product name<input required value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="Product name" /></label></div>
          <div className="za-field"><label>SKU<input required value={draftSku} onChange={(event) => setDraftSku(event.target.value)} placeholder="SKU-001" /></label></div>
          <div className="za-field"><label>Category<select value={draftCategory} onChange={(event) => setDraftCategory(event.target.value)}>{categories.filter((item)=>item!=="Life's Deals").map((item) => <option key={item}>{item}</option>)}</select></label></div>
          <div className="za-field"><label>Base price before GST · INR<input required type="number" min="0.01" step="0.01" value={draftBasePrice} onChange={(event) => setDraftBasePrice(event.target.value)} placeholder="20000" /></label></div>
          <div className="za-field"><label>GST rate · %<input required type="number" min="0" max="100" step="0.01" value={draftGstRate} onChange={(event) => setDraftGstRate(event.target.value)} /></label></div>
          <div className="za-field"><label>Available stock<input required type="number" min={0} value={draftProductStock} onChange={(event) => setDraftProductStock(Number(event.target.value))} /></label></div>
          <div className="za-field full"><label>Product description<textarea required value={draftProductDescription} onChange={(event) => setDraftProductDescription(event.target.value)} placeholder="Describe this product for the customer detail page." /></label></div>
          <div className="za-field full"><label>Specifications · one per line<textarea required value={draftProductSpecs} onChange={(event) => setDraftProductSpecs(event.target.value)} placeholder={"Frame: 5-inch carbon fibre\nCamera: 1200TVL low-latency\nMotor KV: 1750KV"} /></label><small>Use “Name: value” for each specification.</small></div>
          <div className="za-notice full">Customer price with GST: <strong>{moneyWithPaise(Math.max(0,Number(draftBasePrice)||0)*(1+(Number(draftGstRate)||0)/100))}</strong></div>
          <PageButton primary>{type==="edit-product"?"Save product":"Add to catalogue"} <Check size={13} /></PageButton>
        </form>
        : type === "bulk-upload" ? <div className="za-upload-content"><div className="za-upload-drop"><UploadIcon /><strong>Upload product spreadsheet</strong><small>CSV or Excel · fields validated row by row</small><input type="file" accept=".csv,.xlsx,.xls" /></div><div className="za-upload-drop"><Package size={20} /><strong>Upload product images</strong><small>ZIP · up to 100 MB · files matched by SKU</small><input type="file" accept=".zip" /></div><div className="za-notice"><CircleAlert size={14} />Imported rows and validation issues are shown before publish. Unmatched image files are flagged.</div><div className="za-inline-actions"><PageButton onClick={() => onToast("CSV template downloaded.")}><Download size={13} /> Download CSV template</PageButton><PageButton primary onClick={() => { onToast("Import preview is ready to review."); onClose(); }}>Validate files <ArrowRight size={13} /></PageButton></div></div>
        : type === "new-category" ? <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); onToast("Category added to the storefront navigation."); onClose(); }}><div className="za-field full"><label>Category name</label><input required placeholder="e.g. Propellers" /></div><div className="za-field"><label>Display order</label><input type="number" defaultValue={8} /></div><div className="za-field"><label>Parent category</label><select><option>Top-level category</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></div><div className="za-field full"><PageButton primary>Save category <Check size={13} /></PageButton></div></form>
        : type === "invite-staff" ? <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); if (draftName && draftEmail && selectedRoles.length) onAddStaff({ name: draftName, email: draftEmail, roles: selectedRoles }); else onToast("Add a name, Zeptron email, and at least one role."); }}><div className="za-field"><label>Full name</label><input value={draftName} onChange={(event) => setDraftName(event.target.value)} required placeholder="Teammate name" /></div><div className="za-field"><label>Zeptron company email</label><input type="email" value={draftEmail} onChange={(event) => setDraftEmail(event.target.value)} required placeholder="name@zeptron.co" /></div><div className="za-field full"><label>Assign one or more roles</label><div className="za-role-checks">{["Inventory Manager", "Order Manager", "Support"].map((role) => <label key={role}><input type="checkbox" checked={selectedRoles.includes(role)} onChange={() => setSelectedRoles((current) => current.includes(role) ? current.filter((item) => item !== role) : [...current, role])} />{role}</label>)}</div></div><div className="za-field full"><div className="za-notice"><Mail size={14} />We’ll email a secure password setup link. It expires after 72 hours; resend is available from the team list.</div></div><PageButton primary>Send invitation <ArrowRight size={13} /></PageButton></form>
        : type.startsWith("stock-") ? <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); onUpdateStock(product.id, draftStock); }}><div className="za-field"><label>Product</label><input readOnly value={product.name} /></div><div className="za-field"><label>Current available</label><input type="number" value={draftStock} onChange={(event) => setDraftStock(Number(event.target.value))} /></div><div className="za-field"><label>Threshold</label><input type="number" min={1} defaultValue={product.threshold} /></div><div className="za-field"><label>Incoming stock</label><input type="number" min={0} placeholder="0" /></div><div className="za-field full"><PageButton primary>Save stock level <Check size={13} /></PageButton></div></form>
         : type === "replacement" ? <form className="za-form-grid za-replacement-form" onSubmit={(event) => { event.preventDefault(); onCreateReplacement(replacementOrder, { reason: replacementReason, description: replacementDescription, mediaFiles: replacementFiles.map((file) => file.name) }); onClose(); }}>
           <div className="za-field full"><label htmlFor="replacement-order-reference">Order reference</label><input id="replacement-order-reference" value={`${replacementOrder.id} · ${replacementOrder.item}`} readOnly aria-readonly="true" /><small className="za-replacement-locked-note">This request is linked to the order you opened and cannot be changed.</small></div>
           <div className="za-field full"><label htmlFor="replacement-reason">Reason</label><select id="replacement-reason" required value={replacementReason} onChange={(event) => setReplacementReason(event.target.value)}><option>Damaged on arrival</option><option>Product fault</option><option>Wrong item received</option><option>Other eligible issue</option></select></div>
           <div className="za-field full"><label htmlFor="replacement-description">Describe the issue</label><textarea id="replacement-description" required value={replacementDescription} onChange={(event) => setReplacementDescription(event.target.value)} placeholder="Tell us what happened and when you first noticed it." /></div>
           <div className="za-field full"><label htmlFor="replacement-media">Photos or videos</label><div className="za-replacement-media"><input id="replacement-media" type="file" accept="image/*,video/*" multiple onChange={(event) => setReplacementFiles(Array.from(event.target.files ?? []))} /><small>Add images or a short video to help the review team understand the issue.</small></div>{replacementFiles.length > 0 && <div className="za-replacement-file-list" aria-live="polite">{replacementFiles.map((file) => <span key={`${file.name}-${file.lastModified}`}>{file.name}</span>)}</div>}</div>
           <div className="za-notice full"><RotateCcw size={14} />After you submit, a replacement order track will appear with request and approval updates before shipping milestones.</div>
           <div className="za-field full"><PageButton primary>Submit replacement request <ArrowRight size={13} /></PageButton></div>
         </form>
        : type === "tracking" ? <div>{["Order confirmed · 28 Oct, 9:42 am", "Packed at Zeptron workshop · 29 Oct, 2:10 pm", "Picked up by DTDC, Bengaluru · 30 Oct, 9:20 am", "In transit · 30 Oct, 5:35 pm"].map((item, index) => <div className={`za-order-event${index < 4 ? " done" : ""}`} key={item}><span className="za-order-dot"><Check size={9} /></span><div><strong>{item.split(" · ")[0]}</strong><small>{item.split(" · ")[1]}</small></div></div>)}<div className="za-notice"><Truck size={14} />DTDC AWB · {type.includes("tracking") ? "D12374820" : "D12374820"} · Estimated delivery 2 Nov 2026</div></div>
        : type.startsWith("quote-") ? <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); onUpdateQuote(isQuoteResponse ? quoteIndex : 0); }}><div className="za-notice full"><FileText size={14} />Reference BQ-{1048 - (Number.isNaN(quoteIndex) ? 0 : quoteIndex * 5)} · Quote response is shown to the buyer with GST details and expiry.</div><div className="za-field"><label>Unit price (INR)</label><input required type="number" placeholder="₹15,990" /></div><div className="za-field"><label>Valid until</label><input required type="date" /></div><div className="za-field full"><label>Terms and notes</label><textarea placeholder="Volume pricing, delivery estimate, compatible accessories..." /></div><div className="za-field full"><PageButton primary>Send quote by email <Send size={13} /></PageButton></div></form>
        : type === "bulk-upload" ? null
        : type === "sync-kb" ? <div><div className="za-notice"><RefreshCw size={14} />Knowledge sync reads product names, specifications, descriptions, and categories.</div><div className="za-sync-progress"><span /></div><p className="za-subtle">Last successful sync · Today, 9:12 am</p><PageButton primary onClick={() => { onToast("Product knowledge synced successfully."); onClose(); }}>Confirm sync with latest product data</PageButton></div>
        : type === "new-coupon" ? <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); onToast("Coupon created and ready to schedule."); onClose(); }}><div className="za-field"><label>Coupon code</label><input required placeholder="BUILD10" /></div><div className="za-field"><label>Discount</label><select><option>Percentage off</option><option>Flat amount</option></select></div><div className="za-field"><label>Value</label><input type="number" required placeholder="10" /></div><div className="za-field"><label>Minimum order</label><input type="number" placeholder="2000" /></div><div className="za-field"><label>Usage limit</label><input type="number" placeholder="500" /></div><div className="za-field"><label>Expiry date</label><input type="date" required /></div><PageButton primary>Create coupon <Check size={13} /></PageButton></form>
        : type.includes("promotion") ? <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); onToast("Promotion saved and scheduled."); onClose(); }}><div className="za-field"><label>Promotion name</label><input required placeholder="Today's Deal" /></div><div className="za-field"><label>Featured product</label><select>{initialProducts.map((item) => <option key={item.sku}>{item.name}</option>)}</select></div><div className="za-field"><label>Discount type</label><select><option>Percentage</option><option>Flat amount</option></select></div><div className="za-field"><label>Discount value</label><input type="number" required placeholder="15" /></div><div className="za-field"><label>Starts</label><input type="datetime-local" required /></div><div className="za-field"><label>Ends</label><input type="datetime-local" required /></div><div className="za-field full"><PageButton primary>Save promotion <Check size={13} /></PageButton></div></form>
        : type.startsWith("staff-") ? <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); onToast("Staff permissions updated and added to the audit log."); onClose(); }}><div className="za-field full"><label>Staff member</label><input value={type === "staff-0" ? "Kavya Nair · kavya@zeptron.co" : type === "staff-1" ? "Dev Shah · dev@zeptron.co" : "Ananya Bose · ananya@zeptron.co"} readOnly /></div><div className="za-field full"><label>Active roles</label><div className="za-role-checks">{["Owner/Admin", "Inventory Manager", "Order Manager", "Support"].map((item) => <label key={item}><input type="checkbox" defaultChecked={item === "Owner/Admin" && type === "staff-0" || ["Inventory Manager", "Order Manager"].includes(item) && type === "staff-1" || item === "Support" && type === "staff-2"} />{item}</label>)}</div></div><PageButton primary>Save role changes</PageButton></form>
        : type === "address" ? <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); onToast("Address saved."); onClose(); }}><div className="za-field"><label>Name</label><input required defaultValue="Arjun Mehta" /></div><div className="za-field"><label>Phone</label><input required defaultValue="+91 98765 43210" /></div><div className="za-field full"><label>Street address</label><input required placeholder="Flat, building, street" /></div><div className="za-field"><label>City</label><input required defaultValue="Bengaluru" /></div><div className="za-field"><label>State</label><select><option>Karnataka</option><option>Maharashtra</option><option>Tamil Nadu</option></select></div><div className="za-field"><label>Pincode</label><input required maxLength={6} inputMode="numeric" placeholder="560038" /></div><div className="za-field"><PageButton primary>Save address</PageButton></div></form>
        : type === "edit-profile" ? <form className="za-form-grid" onSubmit={(event) => { event.preventDefault(); onToast("Profile changes saved."); onClose(); }}><div className="za-field"><label>Full name</label><input required defaultValue="Arjun Mehta" /></div><div className="za-field"><label>Email</label><input type="email" required defaultValue="arjun.m@example.in" /></div><div className="za-field full"><label>New email (requires verification)</label><input type="email" placeholder="new-address@example.in" /></div><div className="za-field full"><PageButton primary>Save account details <Check size={13} /></PageButton></div></form>
        : type.startsWith("stock-") ? null
        : <div className="za-notice"><Check size={14} />Changes are shown in the prototype. Backend persistence and service delivery are not connected.</div>}
    </section></div>;
}
