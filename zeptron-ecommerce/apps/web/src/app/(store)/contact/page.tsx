import type { Metadata } from "next";
import { ContactPage } from "@/features/policies/InfoPages";

export const metadata: Metadata = { title: "Contact Zeptron" };

export default function Page() {
  return <ContactPage />;
}
