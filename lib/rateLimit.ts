import type { NextApiRequest, NextApiResponse } from "next";
import { isIP } from "node:net";

type RateLimitOptions = {
  windowMs: number;
  max: number;
};

const ipCache = new Map<string, { count: number; expiresAt: number }>();
const maxBuckets = 10_000;

function getRouteScope(req: NextApiRequest) {
  if (!req.url) return "unknown-route";

  try {
    const pathname = new URL(req.url, "http://local").pathname;
    return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  } catch {
    const pathname = req.url.split(/[?#]/, 1)[0];
    return pathname || "unknown-route";
  }
}

export function rateLimit(
  req: NextApiRequest,
  res: NextApiResponse,
  options: RateLimitOptions
) {
  // Only trust the client IP supplied by the hosting platform.
  const forwarded = process.env.VERCEL === "1" ? req.headers["x-vercel-forwarded-for"] : undefined;
  const remote = typeof forwarded === "string" && isIP(forwarded) ? forwarded : req.socket?.remoteAddress;
  const ip = remote && isIP(remote) ? remote.toLowerCase() : "unknown";

  const now = Date.now();
  const cacheKey = `${getRouteScope(req)}\u0000${ip}`;
  const entry = ipCache.get(cacheKey);

  function reject(expiresAt: number) {
    res.setHeader("Retry-After", String(Math.max(1, Math.ceil((expiresAt - now) / 1000))));
    res.setHeader("Cache-Control", "no-store");
    res.status(429).json({ error: "Too many requests. Please try again later." });
    return false;
  }

  if (entry && entry.expiresAt > now) {
    if (entry.count >= options.max) {
      return reject(entry.expiresAt);
    }
    entry.count += 1;
  } else {
    if (!entry && ipCache.size >= maxBuckets) {
      for (const [key, value] of ipCache) {
        if (value.expiresAt <= now) ipCache.delete(key);
      }
      if (ipCache.size >= maxBuckets) return reject(now + 1000);
    }
    ipCache.set(cacheKey, { count: 1, expiresAt: now + options.windowMs });
  }
  return true;
}
