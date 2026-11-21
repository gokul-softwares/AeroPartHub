"use client";

import { ArrowUpRight, Package } from "lucide-react";
import type { ChatMessage as Message, Product } from "@zeptron/types";
import { useUiStore } from "@zeptron/store";
import { formatMoney, getAvailability } from "@zeptron/utils";
import { useNav } from "@/hooks/useNav";

type Props = { message: Message; products: Product[]; surface: "floating" | "page" };

/** One chat bubble; recommended products render as links that open the product page. */
export function ChatMessage({ message, products, surface }: Props) {
  const nav = useNav();
  const setAssistantOpen = useUiStore((s) => s.setAssistantOpen);
  const recommended = (message.productIds ?? [])
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is Product => Boolean(p));

  return (
    <div className={`${surface === "floating" ? "za-chat-bubble" : "za-message"} ${message.role}`}>
      <span className="za-chat-message-copy">{message.text}</span>
      {recommended.map((product) => (
        <button
          type="button"
          className="za-chat-product-link"
          key={product.id}
          aria-label={`Open ${product.name} product details`}
          onClick={() => { setAssistantOpen(false); nav.product(product.id); }}
        >
          <span className="za-chat-product-mark"><Package size={14} /></span>
          <span className="za-chat-product-copy"><strong>{product.name}</strong><small>{formatMoney(product.price)} · {getAvailability(product)}</small></span>
          <ArrowUpRight size={14} />
        </button>
      ))}
    </div>
  );
}
