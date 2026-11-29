// A TCP proxy that adds latency (and jitter) both ways, so local runs see the reordering-free
// but slow network a real Wi-Fi + Cloudflare round trip has. Bytes keep their order per socket.
//   node test/play/latency.mjs <upstream base> <listen port> <ms> [jitter ms]
import net from "node:net";

export function latencyProxy(upstream, port, ms, jitter = ms / 2) {
  const u = new URL(upstream);
  // forward from -> to, each chunk late but in order (one queue and one timer per direction:
  // separate timers can fire out of order); the end is forwarded after the last chunk
  const pipe = (from, to) => {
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
    from.on("data", (chunk) => later(() => to.destroyed || to.write(chunk)));
    from.on("end", () => later(() => to.end()));
    from.on("close", () => later(() => to.destroy()));
  };
  const server = net.createServer((client) => {
    const up = net.connect(Number(u.port || 80), u.hostname);
    pipe(client, up);
    pipe(up, client);
    client.on("error", () => {}); up.on("error", () => {});
  });
  return new Promise((res) => server.listen(port, "localhost", () => res(server)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [up, port, ms, jitter] = process.argv.slice(2);
  await latencyProxy(up, Number(port), Number(ms), jitter === undefined ? undefined : Number(jitter));
  console.log(`latency proxy :${port} -> ${up} (+${ms}ms)`);
}
