// Bundles the worker + client into one minified ES module (dist/worker.js).
import { build, transform } from "esbuild";
import { readFile } from "node:fs/promises";

const minText = {
  name: "min-text",
  setup(b) {
    b.onLoad({ filter: /client\/.*\.(js|css|html)$/ }, async (a) => {
      const src = await readFile(a.path, "utf8");
      let out = src;
      if (a.path.endsWith(".js")) out = (await transform(src, { loader: "js", minify: true })).code;
      if (a.path.endsWith(".css")) out = (await transform(src, { loader: "css", minify: true })).code;
      if (a.path.endsWith(".html")) out = src.replace(/\n\s*/g, "");
      return { contents: `export default ${JSON.stringify(out)};`, loader: "js" };
    });
  },
};

await build({
  entryPoints: ["src/worker.ts"],
  bundle: true, minify: true, format: "esm", target: "es2022",
  external: ["cloudflare:*"], outfile: "dist/worker.js", plugins: [minText], legalComments: "none",
});
