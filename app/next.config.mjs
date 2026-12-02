import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const config = {
  reactStrictMode: true,
  // The solver and the deployment record live outside app/.
  experimental: { externalDir: true },
  outputFileTracingRoot: path.join(here, ".."),
  webpack(cfg) {
    cfg.resolve.alias["@gordion/solver"] = path.join(here, "../packages/solver/src/index.ts");
    cfg.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return cfg;
  },
};

export default config;
