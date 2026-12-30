const parseTrustProxy = (value) => {
  const normalized = value.trim();

  if (/^(true|yes|all)$/i.test(normalized)) {
    throw new Error(
      "TRUST_PROXY must not trust every forwarded hop. Use a numeric hop count or an explicit trusted proxy range.",
    );
  }

  if (/^(false|no|off)$/i.test(normalized)) {
    return false;
  }

  if (/^\d+$/.test(normalized)) {
    return Number(normalized);
  }

  return normalized;
};

export const getTrustProxySetting = (env = process.env) => {
  const configured = env.TRUST_PROXY?.trim();

  if (configured) {
    return parseTrustProxy(configured);
  }

  // Render's public ingress appends the client, Cloudflare and Render proxy
  // addresses to X-Forwarded-For. Trust exactly that chain, never every hop.
  if (env.RENDER === "true") {
    return 3;
  }

  return false;
};
