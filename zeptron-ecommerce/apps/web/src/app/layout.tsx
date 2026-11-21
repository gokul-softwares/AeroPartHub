import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/Providers";
import "@/styles/reset.css";
import "@/styles/storefront.css";
import "@/styles/storefront-extras.css";
import "@/styles/hero.css";
import "@/styles/overrides.css";

export const metadata: Metadata = {
  title: { default: "Zeptron — Wholesale, unlocked for everyone.", template: "%s · Zeptron" },
  description: "Premium drones, advanced components and power systems — all in one place.",
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
