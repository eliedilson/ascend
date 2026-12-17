// Local-only stand-in for the Supabase API gateway: routes /auth/v1 and /rest/v1, and
// /storage/v1 to the storage stand-in of the browser tests (tests/e2e/mocks/storage.js)
// when that is running. Without it, storage answers "not available" as before.
import http from "node:http";

const routes = [
  ["/auth/v1", 9999],
  ["/rest/v1", 3001],
  ["/storage/v1", 4050],
];

http
  .createServer((req, res) => {
    const cors = {
      "access-control-allow-origin": req.headers.origin ?? "*",
      "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "*",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      "access-control-expose-headers": "content-range, x-total-count",
    };
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors).end();
      return;
    }
    const route = routes.find(([prefix]) => req.url.startsWith(prefix));
    const unavailable = () => {
      res.writeHead(503, { ...cors, "content-type": "application/json" });
      res.end(JSON.stringify({ message: "service not available in the local stand-in stack" }));
    };
    if (!route) {
      unavailable();
      return;
    }
    const [prefix, port] = route;
    const upstream = http.request(
      {
        host: "127.0.0.1",
        port,
        method: req.method,
        path: req.url.slice(prefix.length) || "/",
        headers: { ...req.headers, host: `127.0.0.1:${port}` },
      },
      (up) => {
        res.writeHead(up.statusCode ?? 502, { ...up.headers, ...cors });
        up.pipe(res);
      },
    );
    upstream.on("error", (error) => {
      if (res.headersSent) res.destroy();
      else if (prefix === "/storage/v1") unavailable();
      else res.writeHead(502, cors).end(String(error));
    });
    req.pipe(upstream);
  })
  .listen(54321, "127.0.0.1", () => console.log("gateway on http://127.0.0.1:54321"));
