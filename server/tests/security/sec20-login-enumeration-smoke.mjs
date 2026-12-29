import assert from "node:assert/strict";
import bcrypt from "bcryptjs";

import User from "../../models/User.js";
import { login } from "../../controllers/authController.js";

const originalFindOne = User.findOne;
const originalCompare = bcrypt.compare;
const originalConsoleError = console.error;

const calls = [];
const storedPasswordHash = "stored-account-password-hash";

const runLogin = async (email) => {
  const req = {
    body: {
      email,
      password: "incorrect-password",
    },
  };

  const res = {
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

  await login(req, res);
  return res;
};

try {
  console.error = () => {};

  User.findOne = (query) => {
    assert.equal(query.email, query.email.trim().toLowerCase());

    return {
      select: async (fields) => {
        assert.equal(fields, "+password +authVersion");
        return query.email === "existing@example.com"
          ? { password: storedPasswordHash }
          : null;
      },
    };
  };

  bcrypt.compare = async (_password, hash) => {
    calls.push(hash);
    return false;
  };

  const unknownAccount = await runLogin("unknown@example.com");
  const existingAccount = await runLogin("EXISTING@example.com");

  assert.equal(unknownAccount.statusCode, 401);
  assert.equal(existingAccount.statusCode, 401);
  assert.deepEqual(unknownAccount.body, {
    success: false,
    message: "Invalid email or password",
  });
  assert.deepEqual(existingAccount.body, unknownAccount.body);

  assert.equal(calls.length, 2, "both login paths must perform bcrypt verification");
  assert.notEqual(calls[0], storedPasswordHash, "unknown account must use a dummy hash");
  assert.equal(calls[1], storedPasswordHash, "existing account must use its stored hash");

  console.log("unknown and existing accounts: same response and bcrypt verification path");
  console.log("SEC-20 login enumeration smoke checks passed");
} finally {
  User.findOne = originalFindOne;
  bcrypt.compare = originalCompare;
  console.error = originalConsoleError;
}
