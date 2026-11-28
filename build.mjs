// Then builds dist/ for upload: worker.js (server, minified) plus the client files
// as separate text modules (app.txt, style.txt, index.txt) so they are not double-escaped.
import { build, transform } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";

// The client (Effect + Foldkit) bundles to build/app.js, which the worker serves as text.
// `node build.mjs --client` stops here; wrangler runs it before dev and deploy.
await build({
  entryPoints: ["client/src/entry.ts"],
  bundle: true, minify: true, format: "iife", target: "es2022", charset: "utf8", legalComments: "none",
  outfile: "build/app.js",
});
if (process.argv.includes("--client")) process.exit(0);

await mkdir("dist", { recursive: true });
const names = { "app.js": "app.txt", "style.css": "style.txt", "index.html": "index.txt" };
for (const [src, out] of Object.entries(names)) {
  const text = await readFile(src === "app.js" ? "build/app.js" : `client/${src}`, "utf8");
  let min = text;
  if (src.endsWith(".js")) min = (await transform(text, { loader: "js", minify: true, charset: "utf8", supported: { "template-literal": false } })).code;
  if (src.endsWith(".css")) min = (await transform(text, { loader: "css", minify: true, charset: "utf8" })).code;
  if (src.endsWith(".html")) min = text.replace(/\n\s*/g, "");
  await writeFile(`dist/${out}`, min);
}

await build({
  entryPoints: ["src/worker.ts"],
  bundle: true, minify: true, format: "esm", target: "es2022", charset: "utf8", legalComments: "none", supported: { "template-literal": false },
  outfile: "dist/worker.js",
  plugins: [{
    name: "client-as-text-modules",
    setup(b) {
      b.onResolve({ filter: /(build\/app\.js|client\/style\.css|client\/index\.html)$/ }, (a) => ({ path: "./" + names[a.path.split("/").pop()], external: true }));
      b.onResolve({ filter: /^cloudflare:/ }, (a) => ({ path: a.path, external: true }));
    },
  }],
});
