// Bundles the libraries used by validate-*.html, at the versions the tests use.
import { build } from "esbuild";
import { at } from "./lib.mjs";
await build({
  entryPoints: ["browser/json-schema.js", "browser/shacl.js"].map((f) => at("tools", f)),
  outdir: at("lib"), bundle: true, format: "esm", minify: true, legalComments: "linked",
  define: { global: "globalThis" }, platform: "browser", logLevel: "info",
});
