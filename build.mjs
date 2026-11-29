// Then builds dist/ for upload: worker.js (server, minified) plus the client files
// as separate text modules (app.txt, style.txt, index.txt) so they are not double-escaped.
import { build, transform } from "esbuild";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";

// The client (Effect + Foldkit) bundles to build/app.js, which the worker serves as text.
// `node build.mjs --client` stops here; wrangler runs it before dev and deploy.
await build({
  entryPoints: ["client/src/entry.ts"],
  bundle: true, minify: true, format: "iife", target: "es2022", charset: "utf8", legalComments: "none",
  outfile: "build/app.js",
});

// The service worker, stamped with a hash of everything the client is made of: a deploy that
// changes the client is a new worker, which the page offers as "New version, refresh".
const version = createHash("sha256");
for (const f of ["build/app.js", "client/style.css", "client/index.html", "client/sw.js"]) version.update(await readFile(f));
const sw = (await readFile("client/sw.js", "utf8")).replace(`"__BUILD__"`, JSON.stringify(version.digest("hex").slice(0, 12)));
await writeFile("build/sw.js", (await transform(sw, { loader: "js", minify: true, charset: "utf8", legalComments: "none" })).code);
if (process.argv.includes("--client")) process.exit(0);

// `node build.mjs --ios`: the client as files for the iOS app (Capacitor webDir build/ios), pointed
// at the live Worker (FG_SERVER overrides, e.g. a `wrangler dev` URL). Rules screenshots and voice
// stay on the server; the app needs the network to play anyway.
if (process.argv.includes("--ios")) {
  const server = process.env.FG_SERVER ?? "https://family-games.sglyon.workers.dev";
  await mkdir("build/ios/icons", { recursive: true });
  const html = (await readFile("client/index.html", "utf8"))
    .replace(`<meta charset="utf-8">`, `<meta charset="utf-8">\n  <meta name="fg-server" content="${server}">`)
    .replace(/\s*<link rel="manifest"[^>]*>/, "");
  await writeFile("build/ios/index.html", html);
  await writeFile("build/ios/app.js", await readFile("build/app.js"));
  await writeFile("build/ios/style.css", await readFile("client/style.css"));
  for (const f of ["icon.svg", "favicon-32.png", "apple-touch-icon.png"]) await writeFile(`build/ios/icons/${f}`, await readFile(`public/icons/${f}`));
  process.exit(0);
}

await mkdir("dist", { recursive: true });
const names = { "app.js": "app.txt", "sw.js": "sw.txt", "style.css": "style.txt", "index.html": "index.txt" };
for (const [src, out] of Object.entries(names)) {
  const text = await readFile(src.endsWith(".js") ? `build/${src}` : `client/${src}`, "utf8");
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
      b.onResolve({ filter: /(build\/app\.js|build\/sw\.js|client\/style\.css|client\/index\.html)$/ }, (a) => ({ path: "./" + names[a.path.split("/").pop()], external: true }));
      b.onResolve({ filter: /^cloudflare:/ }, (a) => ({ path: a.path, external: true }));
    },
  }],
});
