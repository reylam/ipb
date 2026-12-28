import type { NextFunction, Request, Response } from 'express';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message?: string;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const clientIp =
      (typeof req.ip === 'string' && req.ip) ||
      req.socket.remoteAddress ||
      'unknown';
    const key = `${options.keyPrefix}:${clientIp}`;

    const timestamps = (hits.get(key) ?? []).filter((ts) => ts > cutoff);
    if (timestamps.length >= options.maxRequests) {
      const oldest = timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message:
            options.message ??
            `Terlalu banyak permintaan. Coba kembali dalam ${retryAfterSec} detik.`,
        },
      });
      return;
    }

    timestamps.push(now);
    hits.set(key, timestamps);

    // Light opportunistic pruning so memory stays bounded on long-running servers
    if (hits.size > 2000) {
      for (const [entryKey, list] of hits.entries()) {
        const fresh = list.filter((ts) => ts > cutoff);
        if (fresh.length === 0) hits.delete(entryKey);
        else hits.set(entryKey, fresh);
      }
    }

    next();
  };
}
