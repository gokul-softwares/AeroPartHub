import type { Product } from "@zeptron/types";
import { productPhotoFile } from "@zeptron/utils";

export function ProductVisual({ product, large = false }: { product: Product; large?: boolean }) {
  return (
    <div className={`za-product-visual${large ? " large" : ""}`}>
      <img className="za-store-product-photo" src={`/images/${productPhotoFile(product)}`} alt={product.name} loading={large ? "eager" : "lazy"} />
      <span>{product.brand} · {product.sku}</span>
    </div>
  );
}
