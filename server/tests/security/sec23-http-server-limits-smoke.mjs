import assert from "node:assert/strict";
import { createServer } from "node:http";

import {
  applyHttpServerLimits,
  HTTP_SERVER_LIMITS,
} from "../../config/httpServerLimits.js";

const server = applyHttpServerLimits(createServer());

try {
  assert.equal(server.headersTimeout, 60_000);
  assert.equal(server.requestTimeout, 5 * 60_000);
  assert.equal(server.keepAliveTimeout, 5_000);
  assert.equal(server.maxHeadersCount, 100);

  assert.deepEqual(HTTP_SERVER_LIMITS, {
    headersTimeout: 60_000,
    requestTimeout: 5 * 60_000,
    keepAliveTimeout: 5_000,
    maxHeadersCount: 100,
  });

  console.log("HTTP headers deadline: 60 seconds");
  console.log("request body deadline: 5 minutes (allows the existing 50 MB upload limit)");
  console.log("keep-alive timeout: 5 seconds");
  console.log("maximum request header count: 100");
  console.log("SEC-23 HTTP server limits smoke checks passed");
} finally {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
