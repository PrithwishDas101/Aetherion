import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";

import {
  singleUpload,
  signupUpload,
  validateProfileImageUpload,
} from "../../middleware/uploadMiddleware.js";
import { jpegFixture } from "./sec12-upload-fixtures.mjs";

const app = express();
app.set("trust proxy", "loopback");

app.post(
  "/upload",
  singleUpload(signupUpload, "profilePic"),
  validateProfileImageUpload,
  (_req, res) => {
    // Hold the upload slot after Multer has buffered the file, matching the
    // time spent validating and forwarding a buffer to Cloudinary.
    setTimeout(() => res.status(201).json({ accepted: true }), 200);
  },
);

const server = createServer(app);

const createForm = () => {
  const form = new FormData();
  form.append(
    "profilePic",
    new Blob([jpegFixture], { type: "image/jpeg" }),
    "avatar.jpg",
  );
  return form;
};

const send = async (baseUrl, clientIp) =>
  fetch(`${baseUrl}/upload`, {
    method: "POST",
    headers: { "x-forwarded-for": clientIp },
    body: createForm(),
  });

try {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  // The process-wide limit is three simultaneous buffered uploads.
  const globalResults = await Promise.all(
    [1, 2, 3, 4].map((lastOctet) =>
      send(baseUrl, `203.0.113.${lastOctet}`),
    ),
  );
  const globalStatuses = globalResults.map((response) => response.status).sort();
  assert.deepEqual(globalStatuses, [201, 201, 201, 429]);

  const globalLimited = globalResults.find((response) => response.status === 429);
  assert.equal(globalLimited.headers.get("retry-after"), "5");
  assert.deepEqual(await globalLimited.json(), {
    success: false,
    message: "Uploads are busy. Please try again in a few seconds.",
  });
  console.log("process limit: no more than three simultaneous in-memory uploads");

  // A single IP cannot occupy all process-wide upload slots.
  const perClientResults = await Promise.all(
    [1, 2, 3].map(() => send(baseUrl, "203.0.113.50")),
  );
  const perClientStatuses = perClientResults.map((response) => response.status).sort();
  assert.deepEqual(perClientStatuses, [201, 201, 429]);
  console.log("per-client limit: no more than two simultaneous uploads per IP");

  console.log("SEC-18 upload concurrency smoke checks passed");
} finally {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}
