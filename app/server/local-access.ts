import type { RequestHandler } from 'express';

const localHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
export function isLocalOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return url.protocol === 'http:' && localHosts.has(url.hostname) && !url.username && !url.password && url.origin === origin;
  } catch { return false; }
}

/** Reject before routes run; CORS response headers alone cannot prevent writes. */
export const localAccess: RequestHandler = (req, res, next) => {
  const origin = req.headers.origin;
  let hostIsLocal = false;
  try { hostIsLocal = localHosts.has(new URL(`http://${req.headers.host}`).hostname); } catch { /* reject malformed Host */ }
  if (!hostIsLocal || (origin !== undefined && !isLocalOrigin(origin)) || (!origin && req.headers['sec-fetch-site'] === 'cross-site')) {
    res.status(403).json({ error: 'Only local application requests are allowed' });
    return;
  }
  next();
};
