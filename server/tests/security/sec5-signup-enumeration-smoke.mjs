import assert from "node:assert/strict";

import User from "../../models/User.js";
import { signup } from "../../controllers/authController.js";

const originalFindOne = User.findOne;
const originalCreate = User.create;
const originalConsoleError = console.error;

const validFields = {
  firstName: "Taylor",
  lastName: "Example",
  password: "correct horse battery staple",
};

const runSignup = async ({
  email,
  password = validFields.password,
  omitEmail = false,
  existingEmail = false,
  createError = null,
}) => {
  let findOneCalls = 0;
  let createCalls = 0;
  let createdUser;

  User.findOne = async (query) => {
    findOneCalls += 1;
    assert.equal(query.email, String(email || "").trim().toLowerCase());
    return existingEmail ? { _id: "000000000000000000000002" } : null;
  };
  User.create = async (payload) => {
    createCalls += 1;
    createdUser = payload;

    if (createError) {
      throw createError;
    }

    return { ...payload, _id: "000000000000000000000001", avatarDecoration: "none" };
  };

  const req = {
    body: {
      ...validFields,
      password,
      ...(omitEmail ? {} : { email }),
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

  await signup(req, res);

  return { ...res, findOneCalls, createCalls, createdUser };
};

try {
  console.error = () => {};

  const emailPath = User.schema.path("email");
  assert.equal(emailPath.options.unique, true);
  assert.equal(emailPath.options.lowercase, true);
  assert.equal(emailPath.options.trim, true);

  const newAddress = await runSignup({ email: "new@example.com" });
  assert.equal(newAddress.statusCode, 200);
  assert.deepEqual(newAddress.body, {
    success: true,
    message: "Continue to sign in. If you already have an account, use your existing password.",
  });
  assert.equal(newAddress.body.token, undefined);
  assert.equal(newAddress.body.user, undefined);
  assert.equal(newAddress.findOneCalls, 1);
  assert.equal(newAddress.createCalls, 1);

  const duplicateCase = await runSignup({
    email: "EXISTING@example.com",
    existingEmail: true,
  });
  const duplicateWhitespace = await runSignup({
    email: " Existing@example.com ",
    existingEmail: true,
  });

  for (const duplicate of [duplicateCase, duplicateWhitespace]) {
    assert.equal(duplicate.statusCode, 200);
    assert.deepEqual(duplicate.body, newAddress.body);
    assert.equal(duplicate.findOneCalls, 1);
    assert.equal(duplicate.createCalls, 0);
  }
  console.log("new and existing email addresses: identical success response, no token or user data");
  console.log("email casing and surrounding whitespace are normalized before lookup");

  const duplicateRace = await runSignup({
    email: "race@example.com",
    createError: { code: 11000 },
  });
  assert.equal(duplicateRace.statusCode, 200);
  assert.deepEqual(duplicateRace.body, newAddress.body);
  assert.equal(duplicateRace.findOneCalls, 1);
  assert.equal(duplicateRace.createCalls, 1);
  console.log("duplicate-key race: unique-index error gets the same neutral response");

  const malformed = await runSignup({ email: "not-an-email" });
  assert.equal(malformed.statusCode, 400);
  assert.equal(malformed.findOneCalls, 0);
  assert.equal(malformed.createCalls, 0);
  console.log("malformed email: rejected before account creation");

  const missing = await runSignup({ omitEmail: true });
  assert.equal(missing.statusCode, 400);
  assert.equal(missing.findOneCalls, 0);
  assert.equal(missing.createCalls, 0);
  console.log("missing email: rejected before account creation");

  const shortPassword = await runSignup({
    email: "short-password@example.com",
    password: "short123",
  });
  assert.equal(shortPassword.statusCode, 400);
  assert.equal(shortPassword.findOneCalls, 0);
  assert.equal(shortPassword.createCalls, 0);
  assert.match(shortPassword.body.message, /15 characters/);
  console.log("passwords under 15 characters: rejected before account creation");

  const truncatedPassword = await runSignup({
    email: "long-password@example.com",
    password: "a".repeat(73),
  });
  assert.equal(truncatedPassword.statusCode, 400);
  assert.equal(truncatedPassword.findOneCalls, 0);
  assert.equal(truncatedPassword.createCalls, 0);
  assert.match(truncatedPassword.body.message, /72 UTF-8 bytes or fewer/);
  console.log("passwords over bcrypt's 72-byte limit: rejected before hashing or account creation");
} finally {
  User.findOne = originalFindOne;
  User.create = originalCreate;
  console.error = originalConsoleError;
}