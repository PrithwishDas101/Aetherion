export const HTTP_SERVER_LIMITS = Object.freeze({
  headersTimeout: 60_000,
  requestTimeout: 5 * 60_000,
  keepAliveTimeout: 5_000,
  maxHeadersCount: 100,
});

export const applyHttpServerLimits = (server) => {
  server.headersTimeout = HTTP_SERVER_LIMITS.headersTimeout;
  server.requestTimeout = HTTP_SERVER_LIMITS.requestTimeout;
  server.keepAliveTimeout = HTTP_SERVER_LIMITS.keepAliveTimeout;
  server.maxHeadersCount = HTTP_SERVER_LIMITS.maxHeadersCount;

  return server;
};
