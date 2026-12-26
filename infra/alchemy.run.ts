// Game Night's Cloudflare infrastructure, as an Alchemy stack (https://alchemy.run).
//
//   cd infra && npm run plan   -- --stage prod     # what would change, touches nothing
//   cd infra && npm run deploy -- --stage prod     # the live app
//   cd infra && npm run deploy                     # your own copy, stage live_$USER
//
// The Worker code itself is untouched: build.mjs bundles src/worker.ts into dist/ (worker.js plus
// the client as text modules) and this stack uploads that bundle as is. Alchemy only owns the
// resources around it: the Worker script, its Room Durable Object namespace, the voice R2 bucket.
//
// Which Cloudflare account: whichever one the Alchemy auth profile names (`alchemy profile create`,
// `--profile <name>` or ALCHEMY_PROFILE). A profile stores its account id, so a second Cloudflare
// login on the same machine can't change where this deploys. Nothing account-specific is in the repo.
//
// Secrets (OPENAI_API_KEY, VAPID_*, APNS_*) are NOT declared here on purpose. Alchemy keeps secrets
// it did not upload, so the ones set with `wrangler secret put` / `npm run push:keys` stay bound
// across deploys, and a machine without them in its environment can't strip them from production.
import * as Alchemy from "alchemy";
import { localState } from "alchemy/State";
import * as Cloudflare from "@alchemy.run/cloudflare";
import * as Effect from "effect/Effect";
import { fileURLToPath } from "node:url";

const repo = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

/** The stage that is the live app, family-games.<subdomain>.workers.dev. */
const PROD = "prod";

export default Alchemy.Stack(
  "family-games",
  {
    providers: Cloudflare.providers(),
    // State lives in the Cloudflare account itself (a small `alchemy-state-store` Worker), so every
    // machine and CI job that deploys with the same account shares it. A fork gets its own.
    // ALCHEMY_STATE=local keeps it in .alchemy/ instead (offline `alchemy dev`, throwaway stages).
    state: process.env.ALCHEMY_STATE === "local" ? localState() : Cloudflare.state(),
  },
  Effect.gen(function* () {
    const { stage } = yield* Alchemy.Stack;
    const prod = stage === PROD;
    // Production keeps the names Wrangler created, so the first deploy adopts them in place
    // (`npm run deploy -- --stage prod --adopt`). Other stages get their own copies.
    const suffix = prod ? "" : `-${stage.toLowerCase().replace(/[^a-z0-9-]/g, "-")}`;

    // Every line the TV voice speaks, kept so each is generated once (src/voice.ts). Only a cache,
    // but a slow and paid one to refill, so production's is never deleted by Alchemy.
    const voice = yield* Cloudflare.R2.Bucket("Voice", { name: `family-games-voice${suffix}` }).pipe(
      Alchemy.RemovalPolicy.retain(prod),
    );

    const worker = yield* Cloudflare.Worker("App", {
      name: `family-games${suffix}`,
      // Built by build.mjs; uploaded byte for byte (no second bundler).
      main: repo("dist/worker.js"),
      bundle: false,
      rules: [{ type: "Text", globs: ["**/*.txt"] }],
      // Same runtime as the Wrangler deploys: this date and no extra flags.
      compatibility: { date: "2025-09-01", flags: [] },
      // How-to-play screenshots, icons, manifest. A request matching a file never reaches the Worker.
      assets: repo("public"),
      env: {
        // One Durable Object per room (WebSocket hibernation, alarms). SQLite-backed, class `Room`,
        // the same namespace Wrangler's `v1` migration made: adopting keeps every stored room.
        ROOMS: Cloudflare.DurableObject("Room"),
        VOICE: voice,
      },
      observability: { enabled: true, logs: { enabled: true, invocationLogs: true } },
    }).pipe(Alchemy.RemovalPolicy.protect(prod));

    return { url: worker.url, worker: worker.workerName, voiceBucket: voice.bucketName };
  }),
);
