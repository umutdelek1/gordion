// Lets plain Node (>=22.18, which strips TypeScript types) run the app's TypeScript modules from scripts:
// resolves `@gordion/solver` to its source, extensionless relative imports to `.ts`/`.tsx`, and JSON imports.
// Usage: node --import ./scripts/ts-register.mjs scripts/<script>.mts
const solver = new URL("../packages/solver/src/index.ts", import.meta.url).href;

export async function resolve(specifier, context, next) {
  if (specifier === "@gordion/solver") return next(solver, context);
  const relative = specifier.startsWith("./") || specifier.startsWith("../");
  if (relative && !/\.[cm]?[jt]sx?$/.test(specifier)) {
    for (const ext of [".ts", ".tsx"]) {
      try {
        return await next(specifier + ext, context);
      } catch {
        // try the next extension
      }
    }
  }
  return next(specifier, context);
}

// The app imports JSON the bundler way (no `with { type: "json" }`); Node needs the attribute.
export async function load(url, context, next) {
  if (url.endsWith(".json")) return next(url, { ...context, importAttributes: { type: "json" } });
  return next(url, context);
}
