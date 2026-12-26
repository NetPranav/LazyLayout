/** Builds the 3D runtime an exported page loads when its code asks for 3D: `npm run build:runtime3d`. */
import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

const outfile = "public/runtime/scene3d.js";
await build({
  entryPoints: ["scripts/runtime3d/entry.js"],
  outfile,
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2020",
  legalComments: "none",
  banner: { js: "/* three.js, MIT licence, (c) three.js authors. meshoptimizer decoder, MIT licence, (c) Arseny Kapoulkine. */" },
});
const bytes = readFileSync(outfile);
console.log(`${outfile}: ${bytes.length} bytes, ${gzipSync(bytes).length} gzipped`);
