import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

import { protectRoute } from "../../middleware/authMiddleware.js";
import { authenticateSocket } from "../../socket/socket.js";

const secret = "sec21-jwt-algorithm-smoke-secret";
const originalJwtSecret = process.env.JWT_SECRET;
const userId = "000000000000000000000021";
const token = jwt.sign(
  { userId, authVersion: 0 },
  secret,
  { algorithm: "HS512" },
);

try {
  process.env.JWT_SECRET = secret;

  const req = {
    headers: {
      authorization: `Bearer ${token}`,
    },
  };
  const httpResponse = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;

  await protectRoute(req, httpResponse, () => {
    nextCalled = true;
  });

  assert.equal(httpResponse.statusCode, 401);
  assert.equal(httpResponse.body.success, false);
  assert.equal(nextCalled, false);
  console.log("HTTP auth: HS512 token rejected; route handler not reached");

  const socket = {
    handshake: {
      auth: { token },
    },
    data: {},
  };
  let socketError;

  await authenticateSocket(socket, (error) => {
    socketError = error;
  });

  assert.ok(socketError instanceof Error);
  assert.equal(socket.data.userId, undefined);
  console.log("Socket.IO auth: HS512 token rejected; no user identity assigned");
  console.log("SEC-21 JWT algorithm allow-list smoke checks passed");
} finally {
  if (originalJwtSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = originalJwtSecret;
  }
}
