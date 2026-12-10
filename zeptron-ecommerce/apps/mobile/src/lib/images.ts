import type { ImageSourcePropType } from "react-native";
import type { Product, ProductType } from "@zeptron/types";
import { categoryImageFile, productPhotoFile } from "@zeptron/utils";

/** Metro needs static require() paths, so every shared image filename is mapped here once. */
const files: Record<string, ImageSourcePropType> = {
  "zeptron-balance-charger.webp": require("../../assets/zeptron/zeptron-balance-charger.webp"),
  "zeptron-battery-4s.webp": require("../../assets/zeptron/zeptron-battery-4s.webp"),
  "zeptron-battery-6s.webp": require("../../assets/zeptron/zeptron-battery-6s.webp"),
  "zeptron-brushless-motor.webp": require("../../assets/zeptron/zeptron-brushless-motor.webp"),
  "zeptron-drone-racing.webp": require("../../assets/zeptron/zeptron-drone-racing.webp"),
  "zeptron-mini-camera-drone.webp": require("../../assets/zeptron/zeptron-mini-camera-drone.webp"),
  "zeptron-power-module.webp": require("../../assets/zeptron/zeptron-power-module.webp"),
  "zeptron-rover-kit.webp": require("../../assets/zeptron/zeptron-rover-kit.webp"),
  "zeptron-hero.jpg": require("../../assets/zeptron/zeptron-hero.jpg"),
  "zeptron-categories-battery.png": require("../../assets/zeptron/zeptron-categories-battery.png"),
  "zeptron-categories-charger.png": require("../../assets/zeptron/zeptron-categories-charger.png"),
  "zeptron-categories-drone.png": require("../../assets/zeptron/zeptron-categories-drone.png"),
  "zeptron-categories-module.png": require("../../assets/zeptron/zeptron-categories-module.png"),
  "zeptron-categories-motor.png": require("../../assets/zeptron/zeptron-categories-motor.png"),
  "zeptron-categories-toy.png": require("../../assets/zeptron/zeptron-categories-toy.png"),
  "aeroparthub-logo.png": require("../../assets/brand/aeroparthub-logo.png"),
};

export const productImage = (product: Product) => files[productPhotoFile(product)];
export const categoryImage = (type: ProductType) => files[categoryImageFile(type)];
export const heroImage = files["zeptron-hero.jpg"];
export const logoImage = files["aeroparthub-logo.png"];
