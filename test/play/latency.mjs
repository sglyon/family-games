// A proxy that adds latency (and jitter) both ways, so local runs see the reordering-free but slow
// network a real Wi-Fi + Cloudflare round trip has. Bytes keep their order per socket.
//   node test/play/latency.mjs <upstream base> <listen port> <ms> [jitter ms]
//
// The browsers always talk plain http to localhost. An http upstream (the dev server) is proxied
// byte for byte over TCP. An https upstream (the live site) is proxied per request: Cloudflare
// picks the site by the TLS server name and the Host header, so each request goes out over TLS
// with both set to the site, and Origin / Referer rewritten to match. WebSocket upgrades get the
// same rewrite on their handshake and are then piped byte for byte, late, like the TCP path.
import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";

/** Forward `from` -> `to`, each chunk late but in order (one queue and one timer per direction:
 *  separate timers can fire out of order); the end is forwarded after the last chunk. Returns
 *  `later`, to queue a write of your own ahead of the piped bytes. */
const pipe = (from, to, ms, jitter) => {
  const q = [];
  let timer = null;
  const pump = () => {
    timer = null;
    while (q.length && q[0].at <= Date.now()) q.shift().f();
    if (q.length) timer = setTimeout(pump, q[0].at - Date.now());
  };
  const later = (f) => {
    const at = Math.max(q.at(-1)?.at ?? 0, Date.now() + ms + Math.random() * jitter);
    q.push({ at, f });
    if (!timer) timer = setTimeout(pump, at - Date.now());
  };
  if (from) {
    from.on("data", (chunk) => later(() => to.destroyed || to.write(chunk)));
    from.on("end", () => later(() => to.end()));
    from.on("close", () => later(() => to.destroy()));
  }
  return later;
};

export function latencyProxy(upstream, port, ms, jitter = ms / 2) {
  const u = new URL(upstream);
  const server = u.protocol === "https:" ? tlsProxy(u, ms, jitter) : tcpProxy(u, ms, jitter);
  return new Promise((res) => server.listen(port, "localhost", () => res(server)));
}

function tcpProxy(u, ms, jitter) {
  return net.createServer((client) => {
    const up = net.connect(Number(u.port || 80), u.hostname);
    pipe(client, up, ms, jitter);
    pipe(up, client, ms, jitter);
    client.on("error", () => {}); up.on("error", () => {});
  });
}

function tlsProxy(u, ms, jitter) {
  const target = { host: u.hostname, port: Number(u.port || 443), servername: u.hostname };
  const toSite = (v) => v.replace(/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/, u.origin);
  const outHeaders = (h) => {
    const o = { ...h, host: u.host };
    if (o.origin) o.origin = toSite(o.origin);
    if (o.referer) o.referer = toSite(o.referer);
    return o;
  };
  const wait = () => new Promise((r) => setTimeout(r, ms + Math.random() * jitter));
  const server = http.createServer(async (req, res) => {
    const body = [];
    for await (const c of req) body.push(c);
    await wait();
    const h = outHeaders(req.headers);
    delete h.connection;
    const up = https.request({ ...target, method: req.method, path: req.url, headers: h }, async (r) => {
      const chunks = [];
      for await (const c of r) chunks.push(c);
      await wait();
      const back = { ...r.headers };
      delete back["transfer-encoding"]; delete back.connection;
      back["content-length"] = String(Buffer.concat(chunks).length);
      if (back.location) back.location = back.location.replace(u.origin, `http://${req.headers.host}`);
      res.writeHead(r.statusCode ?? 502, back);
      res.end(Buffer.concat(chunks));
    });
    up.on("error", (e) => { if (!res.headersSent) res.writeHead(502); res.end(`latency proxy: ${e.message}`); });
    up.end(Buffer.concat(body));
  });
  server.on("upgrade", (req, client, head) => {
    const up = tls.connect(target);
    // the handshake, rewritten, goes first in the client -> site queue; then the raw bytes follow
    const lines = [`${req.method} ${req.url} HTTP/1.1`];
    const h = outHeaders(req.headers);
    for (const [k, v] of Object.entries(h)) for (const x of [v].flat()) lines.push(`${k}: ${x}`);
    const toUp = pipe(null, up, ms, jitter);
    toUp(() => up.write(lines.join("\r\n") + "\r\n\r\n"));
    if (head?.length) toUp(() => up.write(head));
    client.on("data", (chunk) => toUp(() => up.destroyed || up.write(chunk)));
    client.on("end", () => toUp(() => up.end()));
    client.on("close", () => toUp(() => up.destroy()));
    pipe(up, client, ms, jitter);
    client.on("error", () => {}); up.on("error", () => client.destroy());
  });
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [up, port, ms, jitter] = process.argv.slice(2);
  await latencyProxy(up, Number(port), Number(ms), jitter === undefined ? undefined : Number(jitter));
  console.log(`latency proxy :${port} -> ${up} (+${ms}ms)`);
}
