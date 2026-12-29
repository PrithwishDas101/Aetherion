import assert from "node:assert/strict";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";

const previousSupabaseUrl = process.env.SUPABASE_URL;
const previousSupabaseAnonKey = process.env.SUPABASE_ANON_KEY;

try {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_ANON_KEY;

  // Import the real Express application so this covers the parser mounted
  // before all API routes, not a separately configured test middleware.
  const { default: app } = await import("../../app.js");
  const server = createServer(app);

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const compressedResponse = await fetch(
      `${baseUrl}/api/v1/auth/oauth`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Encoding": "gzip",
        },
        body: gzipSync(Buffer.from(JSON.stringify({ accessToken: "test" }))),
      },
    );

    assert.equal(compressedResponse.status, 415);
    console.log("compressed JSON: rejected before body-parser decompression");

    const plainResponse = await fetch(
      `${baseUrl}/api/v1/auth/oauth`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: "test" }),
      },
    );

    assert.equal(plainResponse.status, 503);
    const payload = await plainResponse.json();
    assert.equal(payload.success, false);
    console.log("ordinary JSON: remains accepted by the parser and reaches the route");
    console.log("SEC-19 JSON inflate smoke checks passed");
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
} finally {
  if (previousSupabaseUrl === undefined) {
    delete process.env.SUPABASE_URL;
  } else {
    process.env.SUPABASE_URL = previousSupabaseUrl;
  }

  if (previousSupabaseAnonKey === undefined) {
    delete process.env.SUPABASE_ANON_KEY;
  } else {
    process.env.SUPABASE_ANON_KEY = previousSupabaseAnonKey;
  }
}
