import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { allProducts } from "@zeptron/mock-data";
import { ProductPage } from "@/features/product/ProductPage";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const product = allProducts.find((p) => p.id === Number(id));
  if (!product) return { title: "Product not found" };
  return { title: product.name, description: product.description ?? `${product.name} by ${product.brand}` };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const numericId = Number(id);
  if (!Number.isInteger(numericId)) notFound();
  return <ProductPage id={numericId} />;
}
