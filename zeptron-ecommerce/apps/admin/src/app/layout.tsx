import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/Providers";
import "@/styles/reset.css";
import "@/styles/storefront.css";
import "@/styles/storefront-extras.css";

export const metadata: Metadata = {
  title: { default: "Zeptron Admin", template: "%s · Zeptron Admin" },
  description: "Zeptron store operations console",
  icons: { icon: "/favicon.svg" },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
