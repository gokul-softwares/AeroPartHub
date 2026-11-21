/** Names mirror the storefront's CATEGORY_BLUEPRINTS in Application.tsx. */
export const CUSTOMER_CATEGORY_BLUEPRINT_NAMES = [
  "Brushless Motors",
  "Propellers",
  "ESC (Electronic Speed Controllers)",
  "Batteries",
  "Cells",
  "Chargers",
  "Avionics",
  "Telemetry",
  "Remote Control",
  "Camera",
  "Tethering System",
  "Power Converter",
  "Carry Case",
  "Composite Materials",
  "Airframe",
  "Launcher",
  "Tools",
  "Sensors",
] as const;

export const DEFAULT_HOMEPAGE_CATEGORY_NAMES = CUSTOMER_CATEGORY_BLUEPRINT_NAMES.slice(0, 6);
