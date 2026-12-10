import { timingSafeEqual } from 'node:crypto'
import type { NextFunction, Request, Response } from 'express'

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "connect-src 'self'",
  "font-src 'self' data:",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "img-src 'self' data:",
  "object-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'"
].join('; ')

export const securityHeaders = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
  next()
}

export const allowedOrigins = (
  configured = process.env.CORS_ORIGINS || '',
  isProduction = process.env.NODE_ENV === 'production'
) => {
  const origins = configured.split(',').map((origin) => origin.trim()).filter(Boolean)
  if (!isProduction) origins.push('http://localhost:5173', 'http://127.0.0.1:5173')
  return new Set(origins)
}

export const isOriginAllowed = (origin: string | undefined, requestOrigin: string, origins: Set<string>) =>
  !origin || origin === requestOrigin || origins.has(origin)

export interface RateLimitOptions {
  windowMs: number
  maxRequests: number
  maxKeys?: number
}

export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>()
  private readonly windowMs: number
  private readonly maxRequests: number
  private readonly maxKeys: number

  constructor(windowMs: number, maxRequests: number, maxKeys = 10_000) {
    this.windowMs = windowMs
    this.maxRequests = maxRequests
    this.maxKeys = maxKeys
  }

  consume(key: string, now = Date.now()) {
    let bucket = this.buckets.get(key)

    if (!bucket || bucket.resetAt <= now) {
      if (!bucket && this.buckets.size >= this.maxKeys) {
        for (const [storedKey, storedBucket] of this.buckets) {
          if (storedBucket.resetAt <= now) this.buckets.delete(storedKey)
        }
        if (this.buckets.size >= this.maxKeys) {
          return {
            allowed: false,
            remaining: 0,
            resetAt: now + this.windowMs,
            retryAfter: Math.ceil(this.windowMs / 1000)
          }
        }
      }
      bucket = { count: 0, resetAt: now + this.windowMs }
      this.buckets.set(key, bucket)
    }

    bucket.count += 1
    return {
      allowed: bucket.count <= this.maxRequests,
      remaining: Math.max(0, this.maxRequests - bucket.count),
      resetAt: bucket.resetAt,
      retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
    }
  }
}

export const createRateLimiter = (options: RateLimitOptions) => {
  const limiter = new FixedWindowRateLimiter(options.windowMs, options.maxRequests, options.maxKeys)
  return (req: Request, res: Response, next: NextFunction) => {
    const result = limiter.consume(req.ip || req.socket.remoteAddress || 'unknown')
    res.setHeader('RateLimit-Limit', String(options.maxRequests))
    res.setHeader('RateLimit-Remaining', String(result.remaining))
    res.setHeader('RateLimit-Reset', String(Math.ceil(result.resetAt / 1000)))
    if (!result.allowed) {
      res.setHeader('Retry-After', String(result.retryAfter))
      res.status(429).json({ error: 'Request limit reached. Try again later.' })
      return
    }
    next()
  }
}

export const moderatorKeyMatches = (provided: string | undefined, expected: string | undefined) => {
  if (!provided || !expected || provided.length > 512 || expected.length > 512) return false
  const providedBuffer = Buffer.from(provided)
  const expectedBuffer = Buffer.from(expected)
  return providedBuffer.length === expectedBuffer.length && timingSafeEqual(providedBuffer, expectedBuffer)
}

export const isModeratorAuthorized = (req: Request) => {
  const expected = process.env.MODERATOR_API_KEY?.trim()
  const match = req.get('authorization')?.match(/^Bearer\s+(.+)$/i)
  return moderatorKeyMatches(match?.[1]?.trim(), expected)
}

export const requireModerator = (req: Request, res: Response, next: NextFunction) => {
  const expected = process.env.MODERATOR_API_KEY?.trim()
  if (!expected) {
    res.status(503).json({ error: 'Moderator access is not configured.' })
    return
  }
  if (!isModeratorAuthorized(req)) {
    res.status(401).json({ error: 'Moderator authorization is required.' })
    return
  }
  next()
}
