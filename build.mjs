// Then builds dist/ for upload: worker.js (server, minified) plus the client files
// as separate text modules (app.txt, style.txt, index.txt) so they are not double-escaped.
import { build, transform } from "esbuild";
import { readFile, writeFile, mkdir, rm, rename, readdir } from "node:fs/promises";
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
// The client as files for the iOS app (Capacitor webDir build/ios), pointed at the live Worker
// (FG_SERVER overrides, e.g. a `wrangler dev` URL). Rules screenshots and voice stay on the server;
// the app needs the network to play anyway. update.json tells the app's updater (ios/App/App/SceneDelegate.swift)
// where to look, which binary it is (`native`) and which bundle it holds (`id`).
const iosFiles = ["index.html", "app.js", "style.css", "icons/icon.svg", "icons/favicon-32.png", "icons/apple-touch-icon.png"];
async function writeIos(dir, server) {
  await rm(dir, { recursive: true, force: true });
  await mkdir(`${dir}/icons`, { recursive: true });
  const html = (await readFile("client/index.html", "utf8"))
    .replace(`<meta charset="utf-8">`, `<meta charset="utf-8">\n  <meta name="fg-server" content="${server}">`)
    .replace(/\s*<link rel="manifest"[^>]*>/, "");
  await writeFile(`${dir}/index.html`, html);
  await writeFile(`${dir}/app.js`, await readFile("build/app.js"));
  await writeFile(`${dir}/style.css`, await readFile("client/style.css"));
  for (const f of iosFiles.filter((f) => f.startsWith("icons/"))) await writeFile(`${dir}/${f}`, await readFile(`public/${f}`));
  // bump the "2" to give every bundle a new id, so apps fetch it again (e.g. after a deploy served one badly)
  const id = createHash("sha256").update("2");
  for (const f of iosFiles) id.update(f).update(await readFile(`${dir}/${f}`));
  const info = { server, native: await nativeKey(), id: id.digest("hex").slice(0, 16), files: iosFiles };
  await writeFile(`${dir}/update.json`, JSON.stringify(info));
  return info;
}

// Which native binary a web bundle fits: a hash of everything native that the web code could lean on
// (Capacitor plugins and their versions, the Swift code, Info.plist, entitlements, Capacitor config).
// Change any of it and new bundles go only to a binary built from it, i.e. the next TestFlight build.
async function nativeKey() {
  const lock = JSON.parse(await readFile("package-lock.json", "utf8")).packages;
  const h = createHash("sha256");
  for (const [k, v] of Object.entries(lock).filter(([k]) => /node_modules\/@capacitor/.test(k)).sort()) h.update(`${k}@${v.version}\n`);
  const app = "ios/App/App";
  const files = (await readdir(app)).filter((f) => /\.(swift|plist|entitlements)$/.test(f)).sort().map((f) => `${app}/${f}`);
  for (const f of [...files, "ios/App/CapApp-SPM/Package.swift", "capacitor.config.json"]) h.update(f).update(await readFile(f));
  return h.digest("hex").slice(0, 16);
}

if (process.argv.includes("--ios")) {
  await writeIos("build/ios", process.env.FG_SERVER ?? "https://family-games.sglyon.workers.dev");
  process.exit(0);
}

// Every deploy publishes the app's web bundle as static files (public/app-bundles, not in git):
// <native>.json names the latest bundle for that binary, <id>/ holds its files. Only the current
// native key is ever published, so an older binary keeps the bundle it has until it is updated.
{
  const out = "public/app-bundles";
  await rm(out, { recursive: true, force: true });
  const info = await writeIos(`${out}/tmp`, "https://family-games.sglyon.workers.dev");
  await rename(`${out}/tmp`, `${out}/${info.id}`);
  await writeFile(`${out}/${info.native}.json`, JSON.stringify(info));
}
if (process.argv.includes("--client")) process.exit(0);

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
