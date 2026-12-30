import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";

import { getTrustProxySetting } from "../../config/trustProxy.js";

assert.equal(getTrustProxySetting({ RENDER: "true" }), 2);
assert.equal(getTrustProxySetting({ TRUST_PROXY: "2" }), 2);
assert.equal(
  getTrustProxySetting({ TRUST_PROXY: "loopback, linklocal" }),
  "loopback, linklocal",
);
assert.equal(getTrustProxySetting({}), false);
assert.throws(
  () => getTrustProxySetting({ TRUST_PROXY: "true" }),
  /must not trust every forwarded hop/,
);

const app = express();
app.set("trust proxy", getTrustProxySetting({ RENDER: "true" }));
app.get("/client-ip", (req, res) => res.json({ ip: req.ip }));

const server = createServer(app);

try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const response = await fetch(
    `http://127.0.0.1:${server.address().port}/client-ip`,
    {
      headers: {
        // Simulate a caller-forged prefix followed by the client address
        // and the Cloudflare hop appended before Render's load balancer.
        // The socket peer itself represents Render's load balancer.
        "x-forwarded-for": "198.51.100.99, 203.0.113.7, 172.71.195.123",
      },
    },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ip: "203.0.113.7" });
  console.log("Render proxy chain: resolves the appended client IP, not a forged prefix");
  console.log("trust proxy: numeric strings are parsed as hop counts");
  console.log("trust proxy: global trust-all configuration is rejected");
  console.log("SEC-22 Render proxy IP smoke checks passed");
} finally {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
