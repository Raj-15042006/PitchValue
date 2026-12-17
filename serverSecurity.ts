import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { NextFunction, Request, Response } from 'express';

// Ephemeral per-boot secrets with process.env override (never hardcoded, never logged)
const SIGNING_SECRET: Buffer = process.env.API_SIGNING_SECRET
  ? crypto.createHash('sha256').update(process.env.API_SIGNING_SECRET).digest()
  : crypto.randomBytes(32);

const CLIENT_HASH_SALT: Buffer = crypto.randomBytes(32);

/**
 * Cryptographic scrypt password/secret hashing with unique 16-byte random salt.
 * Stored format: scrypt$N$r$p$saltHex$derivedKeyHex
 */
export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16);
  const N = 16384;
  const r = 8;
  const p = 1;
  const derived = crypto.scryptSync(plain, salt, 64, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

/**
 * Constant-time verification against a stored scrypt hash.
 */
export function verifySecret(plain: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p)) return false;

  try {
    const salt = Buffer.from(parts[4], 'hex');
    const expected = Buffer.from(parts[5], 'hex');
    if (salt.length < 8 || expected.length !== 64) return false;
    const derived = crypto.scryptSync(plain, salt, expected.length, { N, r, p });
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Cryptographic SHA-256 hex digest for dataset & cache integrity verification.
 */
export function sha256Hex(data: string | Buffer): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * HMAC-SHA256 signature for verifying server-issued dataset digests.
 */
export function signDigestHmac(digestHex: string): string {
  return crypto.createHmac('sha256', SIGNING_SECRET).update(digestHex).digest('hex');
}

export function verifyDigestHmac(digestHex: string, signatureHex: string): boolean {
  try {
    const expected = Buffer.from(signDigestHmac(digestHex), 'hex');
    const actual = Buffer.from(signatureHex, 'hex');
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/**
 * Privacy-preserving HMAC-SHA256 client key for rate limiting so raw IP addresses
 * are never stored in rate-limit tables or diagnostics.
 */
export function hashClientKey(req: Request, scope: string): string {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return crypto
    .createHmac('sha256', CLIENT_HASH_SALT)
    .update(`${scope}:${ip}`)
    .digest('hex')
    .slice(0, 32);
}

/**
 * Iframe-safe HTTP security headers middleware.
 * Deliberately omits X-Frame-Options so embedded preview iframes function properly.
 */
export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  next();
}

interface RateBucket {
  timestamps: number[];
  lastSeen: number;
}

export interface RateLimiterOptions {
  scope: string;
  windowMs: number;
  maxRequests: number;
  maxBuckets?: number;
  message?: string;
}

/**
 * Memory-bounded sliding-window rate limiter keyed by privacy-hashed client identifiers.
 * Emits standard RateLimit-* headers and Retry-After on 429 responses.
 */
export function createRateLimiter(options: RateLimiterOptions) {
  const {
    scope,
    windowMs,
    maxRequests,
    maxBuckets = 10000,
    message = 'Too many requests. Please wait briefly before retrying.',
  } = options;

  const buckets = new Map<string, RateBucket>();

  // Periodic cleanup prevents unbounded memory growth under heavy traffic
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, bucket] of buckets.entries()) {
      if (bucket.lastSeen < cutoff) {
        buckets.delete(k);
      }
    }
  }, Math.min(windowMs, 60_000));
  cleanupTimer.unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const key = hashClientKey(req, scope);

    // Bounded-size safety guard against high-cardinality flood
    if (!buckets.has(key) && buckets.size >= maxBuckets) {
      let oldestKey: string | null = null;
      let oldestTime = Infinity;
      for (const [k, b] of buckets.entries()) {
        if (b.lastSeen < oldestTime) {
          oldestTime = b.lastSeen;
          oldestKey = k;
        }
      }
      if (oldestKey) buckets.delete(oldestKey);
    }

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { timestamps: [], lastSeen: now };
      buckets.set(key, bucket);
    }

    // Prune timestamps outside the active sliding window
    bucket.timestamps = bucket.timestamps.filter((ts) => ts > cutoff);
    bucket.lastSeen = now;

    const currentCount = bucket.timestamps.length;
    const oldestInWindow = bucket.timestamps[0] ?? now;
    const resetSec = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));

    res.setHeader('RateLimit-Limit', String(maxRequests));
    res.setHeader('RateLimit-Reset', String(resetSec));

    if (currentCount >= maxRequests) {
      res.setHeader('RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(resetSec));
      res.status(429).json({
        error: message,
        retryAfterSec: resetSec,
        scope,
      });
      return;
    }

    bucket.timestamps.push(now);
    res.setHeader('RateLimit-Remaining', String(Math.max(0, maxRequests - bucket.timestamps.length)));
    next();
  };
}

/**
 * Strict input validation helpers for API route parameters.
 */
const ALLOWED_TIERS = new Set([
  'ALL',
  'Premier League',
  'La Liga',
  'Bundesliga',
  'Ligue 1',
  'EFL Championship',
  'Segunda División',
  '2. Bundesliga',
  'Ligue 2',
  'EFL League One',
  '3. Liga',
  'National (Ligue 3)',
  'EFL League Two',
]);

export function validateTierParam(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : 'ALL';
  return ALLOWED_TIERS.has(s) ? s : 'ALL';
}

export function validateClubParam(raw: unknown): string {
  if (typeof raw !== 'string') return 'ALL';
  const cleaned = raw.trim().slice(0, 80);
  if (!cleaned || cleaned === 'ALL') return 'ALL';
  // Allow standard Latin + accented club name characters (e.g. Atlético Madrid, Alavés, Cádiz)
  if (!/^[\p{L}\p{N} &'.\-]+$/u.test(cleaned)) return 'ALL';
  return cleaned;
}

export function validateAthleteId(raw: unknown): string | null {
  const cleaned = String(raw ?? '').replace(/^espn-/, '').trim();
  if (!/^\d{1,12}$/.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeFilenameSegment(input: string, fallback: string): string {
  const safe = input
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return safe || fallback;
}

/**
 * Prevents spreadsheet formula injection (CSV/XLSX cells starting with =, +, -, @, tab, CR).
 */
export function sanitizeSpreadsheetValue<T>(value: T): T {
  if (typeof value !== 'string') return value;
  const trimmed = value.trimStart();
  if (trimmed.length > 0 && /^[=+\-@\t\r]/.test(trimmed)) {
    return `'${value}` as unknown as T;
  }
  return value;
}

export function sanitizeSpreadsheetRow<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = sanitizeSpreadsheetValue(v);
  }
  return out as T;
}

/**
 * Pre-serialized, pre-compressed (Brotli + Gzip) response cache with SHA-256 ETag & HMAC signature.
 * Eliminates repeated JSON serialization & compression cost on the ~2,900-player payload.
 */
export interface PrecompressedPayload {
  jsonBuffer: Buffer;
  gzipBuffer: Buffer;
  brotliBuffer: Buffer;
  sha256: string;
  hmacSignature: string;
  etag: string;
  byteLength: number;
  gzipByteLength: number;
  brotliByteLength: number;
}

export function buildPrecompressedPayload(data: unknown): PrecompressedPayload {
  const jsonStr = JSON.stringify(data);
  const jsonBuffer = Buffer.from(jsonStr, 'utf-8');
  const sha256 = sha256Hex(jsonBuffer);
  const hmacSignature = signDigestHmac(sha256);
  const etag = `"${sha256.slice(0, 24)}"`;

  const gzipBuffer = zlib.gzipSync(jsonBuffer, { level: 6 });
  const brotliBuffer = zlib.brotliCompressSync(jsonBuffer, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
    },
  });

  return {
    jsonBuffer,
    gzipBuffer,
    brotliBuffer,
    sha256,
    hmacSignature,
    etag,
    byteLength: jsonBuffer.byteLength,
    gzipByteLength: gzipBuffer.byteLength,
    brotliByteLength: brotliBuffer.byteLength,
  };
}

export function sendPrecompressedPayload(
  req: Request,
  res: Response,
  payload: PrecompressedPayload,
  cacheControl = 'public, no-cache'
): void {
  res.setHeader('ETag', payload.etag);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vary', 'Accept-Encoding');
  res.setHeader('X-Content-SHA256', payload.sha256);
  res.setHeader('X-Dataset-Signature', payload.hmacSignature);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const ifNoneMatch = req.headers['if-none-match'];
  if (typeof ifNoneMatch === 'string' && ifNoneMatch.includes(payload.etag)) {
    res.status(304).end();
    return;
  }

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (acceptEncoding.includes('br')) {
    res.setHeader('Content-Encoding', 'br');
    res.setHeader('Content-Length', String(payload.brotliBuffer.byteLength));
    res.status(200).send(payload.brotliBuffer);
    return;
  }
  if (acceptEncoding.includes('gzip')) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', String(payload.gzipBuffer.byteLength));
    res.status(200).send(payload.gzipBuffer);
    return;
  }

  res.setHeader('Content-Length', String(payload.jsonBuffer.byteLength));
  res.status(200).send(payload.jsonBuffer);
}

/**
 * On-the-fly Brotli / Gzip JSON response helper for dynamic endpoints (e.g. player career stats).
 */
export function sendCompressedJson(
  req: Request,
  res: Response,
  data: unknown,
  cacheControl = 'public, max-age=600'
): void {
  const jsonBuffer = Buffer.from(JSON.stringify(data), 'utf-8');
  const digest = sha256Hex(jsonBuffer);
  const etag = `"${digest.slice(0, 20)}"`;

  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Vary', 'Accept-Encoding');
  res.setHeader('X-Content-SHA256', digest);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  const ifNoneMatch = req.headers['if-none-match'];
  if (typeof ifNoneMatch === 'string' && ifNoneMatch.includes(etag)) {
    res.status(304).end();
    return;
  }

  if (jsonBuffer.byteLength < 1024) {
    res.status(200).send(jsonBuffer);
    return;
  }

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  if (acceptEncoding.includes('br')) {
    const br = zlib.brotliCompressSync(jsonBuffer, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
    });
    res.setHeader('Content-Encoding', 'br');
    res.status(200).send(br);
    return;
  }
  if (acceptEncoding.includes('gzip')) {
    const gz = zlib.gzipSync(jsonBuffer, { level: 6 });
    res.setHeader('Content-Encoding', 'gzip');
    res.status(200).send(gz);
    return;
  }
  res.status(200).send(jsonBuffer);
}
