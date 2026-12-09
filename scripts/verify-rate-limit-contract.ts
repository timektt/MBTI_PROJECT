import assert from "node:assert/strict";
import type { NextApiRequest, NextApiResponse } from "next";

import { rateLimit } from "../lib/rateLimit";

type JsonBody = Record<string, unknown> | null;

type MockResponse = NextApiResponse & {
  body: JsonBody;
  statusCode: number;
  headers: Record<string, unknown>;
};

function createRequest(url: string, ip: string): NextApiRequest {
  return {
    method: "GET",
    url,
    headers: { "x-forwarded-for": ` ${ip}, 203.0.113.250` },
    socket: { remoteAddress: ip },
    query: {},
    body: {},
    cookies: {},
  } as unknown as NextApiRequest;
}

function createResponse(): MockResponse {
  const response = {
    body: null,
    statusCode: 200,
    headers: {} as Record<string, unknown>,
    setHeader(name: string, value: unknown) { response.headers[name] = value; },
    status(code: number) {
      response.statusCode = code;
      return response;
    },
    json(body: JsonBody) {
      response.body = body;
      return response;
    },
  } as unknown as MockResponse;

  return response;
}

const options = { windowMs: 60_000, max: 1 };
const sharedIp = "198.51.100.101";

assert.equal(
  rateLimit(createRequest("/api/register", sharedIp), createResponse(), options),
  true,
  "The first request to a route should be admitted."
);

const repeatedRouteResponse = createResponse();
assert.equal(
  rateLimit(createRequest("/api/register", sharedIp), repeatedRouteResponse, options),
  false,
  "The route should enforce its own request limit."
);
assert.equal(repeatedRouteResponse.statusCode, 429);
assert.equal(repeatedRouteResponse.headers["Cache-Control"], "no-store");
assert.ok(Number(repeatedRouteResponse.headers["Retry-After"]) > 0);
assert.deepEqual(repeatedRouteResponse.body, {
  error: "Too many requests. Please try again later.",
});

assert.equal(
  rateLimit(createRequest("/api/auth/verify-email", sharedIp), createResponse(), options),
  true,
  "A different route should receive an independent bucket for the same IP."
);

const queryIp = "198.51.100.102";
assert.equal(
  rateLimit(
    createRequest("/api/check-username?username=first", queryIp),
    createResponse(),
    options
  ),
  true
);
assert.equal(
  rateLimit(
    createRequest("/api/check-username/?username=second", queryIp),
    createResponse(),
    options
  ),
  false,
  "Query strings and trailing slashes must not create rate-limit bypass buckets."
);

const emptyForwardedRequest = createRequest("/api/register", "198.51.100.103");
emptyForwardedRequest.headers["x-forwarded-for"] = [];
assert.equal(
  rateLimit(emptyForwardedRequest, createResponse(), options),
  true,
  "An empty forwarded header array should fall back without throwing."
);

const priorVercel = process.env.VERCEL;
const originalNow = Date.now;
try {
  delete process.env.VERCEL;
  const a = createRequest("/api/test-local", "198.51.100.4");
  const b = createRequest("/api/test-local", "198.51.100.4");
  b.headers["x-forwarded-for"] = "203.0.113.42";
  b.headers["x-vercel-forwarded-for"] = "203.0.113.43";
  assert.equal(rateLimit(a, createResponse(), options), true);
  assert.equal(rateLimit(b, createResponse(), options), false);
  process.env.VERCEL = "1";
  const c = createRequest("/api/test-vercel", "127.0.0.1");
  const d = createRequest("/api/test-vercel", "127.0.0.1");
  c.headers["x-vercel-forwarded-for"] = "198.51.100.5";
  d.headers["x-vercel-forwarded-for"] = "198.51.100.6";
  assert.equal(rateLimit(c, createResponse(), options), true);
  assert.equal(rateLimit(d, createResponse(), options), true);
  c.headers["x-forwarded-for"] = "203.0.113.50";
  assert.equal(rateLimit(c, createResponse(), options), false);

  let now = 100_000;
  Date.now = () => now;
  const fixed = createRequest("/api/test-fixed-window", "198.51.100.7");
  const fixedOptions = { max: 2, windowMs: 60_000 };
  assert.ok(rateLimit(fixed, createResponse(), fixedOptions));
  now += 50_000;
  assert.ok(rateLimit(fixed, createResponse(), fixedOptions));
  now += 9_000;
  const limited = createResponse();
  assert.equal(rateLimit(fixed, limited, fixedOptions), false);
  assert.equal(limited.headers["Retry-After"], "1");
  now += 1_000;
  assert.ok(rateLimit(fixed, createResponse(), fixedOptions));
} finally {
  Date.now = originalNow;
  if (priorVercel === undefined) delete process.env.VERCEL;
  else process.env.VERCEL = priorVercel;
}

console.log(
  JSON.stringify(
    {
      ok: true,
      routeIsolation: true,
      queryBypassBlocked: true,
      untrustedClientHeadersIgnored: true,
      verifiedPlatformHeaderUsed: true,
      fixedWindowAndRetryAfter: true,
      emptyForwardedFallback: true,
    },
    null,
    2
  )
);
