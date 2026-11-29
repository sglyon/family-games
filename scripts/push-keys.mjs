// Makes the Web Push (VAPID) key pair and hands it to the Worker.
//   node scripts/push-keys.mjs          store both as Worker secrets (wrangler secret put)
//   node scripts/push-keys.mjs --dev    write them to .dev.vars for `npm run dev` instead
// The private key never leaves this machine except into Cloudflare's secret store. Making new
// keys later is safe: phones quietly re-subscribe the next time someone turns alerts on.
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
const { subtle } = globalThis.crypto;

const b64url = (b) => Buffer.from(b).toString("base64url");
const kp = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const vars = {
  VAPID_PUBLIC_KEY: b64url(await subtle.exportKey("raw", kp.publicKey)),
  VAPID_PRIVATE_KEY: (await subtle.exportKey("jwk", kp.privateKey)).d,
};

if (process.argv.includes("--dev")) {
  const old = await readFile(".dev.vars", "utf8").catch(() => "");
  const kept = old.split("\n").filter((l) => l.trim() && !/^VAPID_/.test(l));
  await writeFile(".dev.vars", [...kept, ...Object.entries(vars).map(([k, v]) => `${k}=${v}`)].join("\n") + "\n");
  console.log("wrote VAPID keys to .dev.vars");
} else {
  for (const [k, v] of Object.entries(vars)) {
    const r = spawnSync("npx", ["wrangler", "secret", "put", k], { input: v, stdio: ["pipe", "inherit", "inherit"] });
    if (r.status !== 0) process.exit(r.status ?? 1);
  }
  console.log("VAPID keys stored as Worker secrets. Public key:", vars.VAPID_PUBLIC_KEY);
}
