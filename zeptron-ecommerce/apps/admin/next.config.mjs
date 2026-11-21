/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Shared workspace packages ship TypeScript source (no build step).
  transpilePackages: [
    "@zeptron/types",
    "@zeptron/utils",
    "@zeptron/mock-data",
    "@zeptron/api-client",
    "@zeptron/data",
    "@zeptron/store",
    "@zeptron/design-tokens",
  ],
};

export default nextConfig;
