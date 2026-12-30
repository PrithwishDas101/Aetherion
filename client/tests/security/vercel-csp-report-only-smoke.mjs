import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const config = JSON.parse(
  await readFile(new URL("../../vercel.json", import.meta.url), "utf8"),
);
const headers = config.headers.flatMap((entry) => entry.headers || []);
const reportOnly = headers.find(
  (header) => header.key === "Content-Security-Policy-Report-Only",
);

assert.ok(reportOnly, "Vercel must send a report-only CSP header");
assert.ok(
  !headers.some((header) => header.key === "Content-Security-Policy"),
  "The initial rollout must not enforce CSP before report-only violations are reviewed",
);
assert.ok(
  headers.some(
    (header) =>
      header.key === "Strict-Transport-Security" &&
      /max-age=31536000/.test(header.value) &&
      /includeSubDomains/.test(header.value),
  ),
  "Vercel must send a one-year HSTS policy with subdomains",
);

const directives = new Map(
  reportOnly.value
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [name, ...values] = part.split(/\s+/);
      return [name, values];
    }),
);

assert.deepEqual(directives.get("default-src"), ["'self'"]);
assert.deepEqual(directives.get("script-src"), ["'self'"]);
assert.ok(directives.get("object-src")?.includes("'none'"));
assert.ok(directives.get("base-uri")?.includes("'self'"));
assert.ok(directives.get("frame-ancestors")?.includes("'none'"));
assert.ok(directives.get("frame-src")?.includes("https://www.openstreetmap.org"));
assert.ok(directives.get("worker-src")?.includes("blob:"));
assert.ok(!directives.get("script-src")?.includes("'unsafe-eval'"));

console.log("CSP report-only: strict script source and anti-framing directives are present");
console.log("CSP rollout: policy is report-only and cannot block existing app features");
console.log("SEC-24 Vercel CSP report-only smoke checks passed");
