import type { ApiClient } from "./types";

/**
 * Real backend client — intentionally unimplemented until the API exists.
 * Implement each method with `fetch(baseUrl + path)` and parse the response with the Zod schemas in @zeptron/types.
 */
export function createHttpApi(baseUrl: string): ApiClient {
  const notReady = (method: string) => () => {
    throw new Error(`httpApi.${method} is not implemented yet (baseUrl: ${baseUrl || "unset"}). Use API mode "mock".`);
  };
  return {
    listProducts: notReady("listProducts"),
    getProduct: notReady("getProduct"),
    listOrders: notReady("listOrders"),
    placeOrder: notReady("placeOrder"),
    listSupportTickets: notReady("listSupportTickets"),
    raiseSupportTicket: notReady("raiseSupportTicket"),
    listReplacements: notReady("listReplacements"),
    createReplacement: notReady("createReplacement"),
    listSubmittedReviews: notReady("listSubmittedReviews"),
    submitReview: notReady("submitReview"),
    listQuotes: notReady("listQuotes"),
    submitQuote: notReady("submitQuote"),
    adminSignIn: notReady("adminSignIn"),
    saveProduct: notReady("saveProduct"),
    updateStock: notReady("updateStock"),
    updateOrderStatus: notReady("updateOrderStatus"),
    respondToQuote: notReady("respondToQuote"),
    updateReplacementStatus: notReady("updateReplacementStatus"),
    resolveTicket: notReady("resolveTicket"),
    listCustomers: notReady("listCustomers"),
    listCoupons: notReady("listCoupons"),
    saveCoupon: notReady("saveCoupon"),
    listDeals: notReady("listDeals"),
    saveDeal: notReady("saveDeal"),
    listAbandonedCarts: notReady("listAbandonedCarts"),
    remindAbandonedCart: notReady("remindAbandonedCart"),
    listBroadcasts: notReady("listBroadcasts"),
    sendBroadcast: notReady("sendBroadcast"),
    listStaff: notReady("listStaff"),
    saveStaff: notReady("saveStaff"),
    listAudit: notReady("listAudit"),
    listIncomingStock: notReady("listIncomingStock"),
    recordIncomingStock: notReady("recordIncomingStock"),
    importProducts: notReady("importProducts"),
    saveHero: notReady("saveHero"),
    saveHomeCategories: notReady("saveHomeCategories"),
    getPolicies: notReady("getPolicies"),
    savePolicy: notReady("savePolicy"),
    getHero: notReady("getHero"),
    getHomeCategories: notReady("getHomeCategories"),
  };
}
