// Node 22 test helper for rendering .tsx components server-side in `node --test`: resolves the "@/" alias to the
// repository root, adds the missing .ts/.tsx extensions, resolves package subpaths without an exports map
// ("next/image") as CommonJS does, uses the React bundled with Next (as the App Router does), transpiles .tsx with sucrase (already a dependency) and loads JSON imported
// without an import attribute.
// Usage: node --import ./scripts/ts-relative-resolve.mjs --import ./scripts/tsx-test-loader.mjs --test …
import { createRequire, register } from "node:module";
import { pathToFileURL } from "node:url";

const root = pathToFileURL(process.cwd() + "/").href;
const req = createRequire(root + "package.json");

// React as Next renders the App Router: its bundled React (async server components), for import and require alike.
const REACT = Object.fromEntries(
  [
    ["react", "next/dist/compiled/react"],
    ["react/jsx-runtime", "next/dist/compiled/react/jsx-runtime"],
    ["react/jsx-dev-runtime", "next/dist/compiled/react/jsx-dev-runtime"],
    ["react-dom", "next/dist/compiled/react-dom"],
    ["react-dom/server", "next/dist/compiled/react-dom/server.node"],
    ["react-dom/server.node", "next/dist/compiled/react-dom/server.node"],
    ["react-dom/server.browser", "next/dist/compiled/react-dom/server.browser"],
    ["react-dom/server.edge", "next/dist/compiled/react-dom/server.edge"],
    ["react-dom/static", "next/dist/compiled/react-dom/static.node"],
  ].map(([name, target]) => [name, req.resolve(target)]),
);
req("next/dist/server/require-hook").addHookAliases(Object.entries(REACT));

register(
  "data:text/javascript," +
    encodeURIComponent(`
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(${JSON.stringify(root)} + "package.json");
const { transform } = require("sucrase");
const ROOT = ${JSON.stringify(root)};
const REACT = ${JSON.stringify(REACT)};
const EXTS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];
function probe(base) {
  for (const ext of EXTS) {
    const url = new URL(base + ext);
    const file = fileURLToPath(url);
    if (existsSync(file) && (ext !== "" || /\\.([cm]?[jt]sx?|json)$/.test(file))) return url.href;
  }
  return null;
}
export async function resolve(specifier, context, next) {
  if (REACT[specifier]) return { url: pathToFileURL(REACT[specifier]).href, shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const hit = probe(ROOT + specifier.slice(2));
    if (hit) return { url: hit, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const hit = probe(new URL(specifier, context.parentURL).href);
    if (hit) return { url: hit, shortCircuit: true };
  }
  try {
    return await next(specifier, context);
  } catch (error) {
    // Package subpath without an exports map ("next/image"): CommonJS resolution, as the bundler does.
    if (error?.code !== "ERR_MODULE_NOT_FOUND" || specifier.startsWith(".") || specifier.startsWith("file:")) throw error;
    return { url: pathToFileURL(require.resolve(specifier)).href, shortCircuit: true };
  }
}
export async function load(url, context, next) {
  if (url.startsWith("file:") && url.endsWith(".tsx")) {
    const source = readFileSync(fileURLToPath(url), "utf8");
    const { code } = transform(source, { transforms: ["typescript", "jsx"], jsxRuntime: "automatic", production: true, filePath: fileURLToPath(url) });
    // Default import of a CommonJS package compiled from ESM ("next/image", "next/link"): the bundler takes
    // exports.default, Node takes module.exports. Same interop as the bundler.
    const interop = code.replace(
      /\\bimport ([A-Za-z_$][\\w$]*) from "((?!\\.|@\\/|node:)[^"]+)";/g,
      (_, name, spec) =>
        "import * as __ns_" + name + " from " + JSON.stringify(spec) + "; const " + name + " = __ns_" + name +
        ".default && __ns_" + name + ".default.__esModule ? __ns_" + name + ".default.default : __ns_" + name + ".default;",
    );
    return { format: "module", source: interop, shortCircuit: true };
  }
  if (url.startsWith("file:") && url.endsWith(".json") && !url.includes("/node_modules/")) {
    // JSON imported without an import attribute, as the bundler allows.
    return { format: "module", source: "export default " + readFileSync(fileURLToPath(url), "utf8") + ";", shortCircuit: true };
  }
  return next(url, context);
}
`),
);
