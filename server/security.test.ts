import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CONTENT_SECURITY_POLICY,
  FixedWindowRateLimiter,
  allowedOrigins,
  isOriginAllowed,
  moderatorKeyMatches
} from './security'

test('security policy blocks framing and limits active resources', () => {
  assert.match(CONTENT_SECURITY_POLICY, /default-src 'self'/)
  assert.match(CONTENT_SECURITY_POLICY, /frame-ancestors 'none'/)
  assert.match(CONTENT_SECURITY_POLICY, /object-src 'none'/)
})

test('production CORS allows same-origin and configured origins only', () => {
  const origins = allowedOrigins('https://findly.example', true)
  assert.equal(isOriginAllowed(undefined, 'https://findly.example', origins), true)
  assert.equal(isOriginAllowed('https://findly.example', 'https://findly.example', origins), true)
  assert.equal(isOriginAllowed('https://admin.example', 'https://findly.example', origins), false)
  assert.equal(isOriginAllowed('https://findly.example', 'https://api.example', origins), true)
})

test('rate limiter isolates clients, rejects excess traffic, and resets its window', () => {
  const limiter = new FixedWindowRateLimiter(1_000, 2)
  assert.equal(limiter.consume('client-a', 10_000).allowed, true)
  assert.equal(limiter.consume('client-a', 10_100).remaining, 0)
  assert.equal(limiter.consume('client-a', 10_200).allowed, false)
  assert.equal(limiter.consume('client-b', 10_200).allowed, true)
  assert.equal(limiter.consume('client-a', 11_001).allowed, true)
})

test('moderator authorization compares keys safely and rejects absent credentials', () => {
  assert.equal(moderatorKeyMatches('demo-secret', 'demo-secret'), true)
  assert.equal(moderatorKeyMatches('demo-secret', 'different-secret'), false)
  assert.equal(moderatorKeyMatches(undefined, 'demo-secret'), false)
  assert.equal(moderatorKeyMatches('demo-secret', undefined), false)
  assert.equal(moderatorKeyMatches('x'.repeat(513), 'x'.repeat(513)), false)
})
