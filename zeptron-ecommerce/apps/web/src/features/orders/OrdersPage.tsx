"use client";

import { ArrowRight, Package } from "lucide-react";
import { useOrders } from "@zeptron/data";
import { formatMoney, getOrderLines } from "@zeptron/utils";
import { Heading, LoadingBlock, PageButton, Status } from "@/components/common/ui";
import { ProductVisual } from "@/components/common/ProductVisual";
import { useNav } from "@/hooks/useNav";
import { useStoreCatalog } from "@/hooks/useStoreCatalog";
import { routes } from "@/lib/routes";

export function OrdersPage() {
  const nav = useNav();
  const { data: orders = [], isLoading } = useOrders();
  const { products } = useStoreCatalog();

  return (
    <>
      <Heading title="Orders & tracking" subtitle="Your recent orders. Select an order to see its details." />
      <section className="za-card za-customer-order-list">
        <div className="za-card-head"><div><h2>Your orders</h2><small>{orders.length} {orders.length === 1 ? "order" : "orders"} · Select any order for details</small></div></div>
        {isLoading ? <LoadingBlock label="Loading your orders…" /> : orders.length ? (
          <div className="za-order-list" role="list">
            {orders.map((order) => {
              const lines = getOrderLines(order, products);
              const product = lines[0]?.product;
              const quantity = lines.reduce((sum, l) => sum + l.quantity, 0);
              return (
                <button type="button" className="za-order-list-row" role="listitem" key={order.id} aria-label={`View order ${order.id}`} onClick={() => nav.go(routes.order(order.id))}>
                  <span className="za-order-list-reference"><small>ORDER</small><strong>{order.id}</strong><span>{order.date}</span></span>
                  <span className="za-order-list-item">
                    <span className="za-order-list-thumb">{product ? <ProductVisual product={product} /> : <Package size={20} />}</span>
                    <span className="za-order-list-copy"><strong>{lines.length > 1 ? `${lines.length} products` : lines[0]?.name ?? order.item}</strong><small>{quantity} {quantity === 1 ? "item" : "items"} · {order.item}</small></span>
                  </span>
                  <span className="za-order-list-total"><small>ORDER TOTAL</small><strong>{formatMoney(order.total)}</strong></span>
                  <span className="za-order-list-status"><Status>{order.status}</Status></span>
                  <ArrowRight className="za-order-list-chevron" size={16} />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="za-order-list-empty">
            <Package size={25} /><strong>No orders yet</strong><span>Your AeroPartHub orders will appear here after checkout.</span>
            <PageButton primary onClick={() => nav.explore({ source: "browse" })}>Explore products <ArrowRight size={13} /></PageButton>
          </div>
        )}
      </section>
    </>
  );
}
