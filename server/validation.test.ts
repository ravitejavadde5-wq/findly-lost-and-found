import test from 'node:test'
import assert from 'node:assert/strict'
import { sanitizePlainText, validateAnswersPayload, validateReportPayload } from './validation'

const validReport = {
  kind: 'lost',
  title: 'Silver laptop',
  category: 'Laptop',
  description: 'Silver laptop with a blue sticker',
  zone: 'Science Library',
  date: '2026-12-10',
  time: '14:20',
  privateDetails: { contactPreference: 'in_app' }
}

test('report validation normalizes plain text and strips executable markup', () => {
  const result = validateReportPayload({
    ...validReport,
    title: '<script>alert(1)</script><b>Silver laptop</b>'
  })
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.value.title, 'Silver laptop')
  assert.equal(result.value.imageUrls.length, 0)
})

test('report validation rejects invalid dates, unknown fields, and spoofed image MIME', () => {
  assert.equal(validateReportPayload({ ...validReport, date: '2026-02-31' }).ok, false)
  assert.equal(validateReportPayload({ ...validReport, unexpected: 'field' }).ok, false)
  assert.equal(validateReportPayload({
    ...validReport,
    imageUrls: ['data:image/png;base64,aGVsbG8=']
  }).ok, false)
})

test('report validation accepts bounded images with a matching file signature', () => {
  const image = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff]).toString('base64')}`
  const result = validateReportPayload({ ...validReport, imageUrls: [image] })
  assert.equal(result.ok, true)
  if (result.ok) assert.deepEqual(result.value.imageUrls, [image])
})

test('answer validation only accepts expected question IDs and bounded text', () => {
  assert.equal(validateAnswersPayload({ answers: { q1: 'Fern sticker' } }, ['q1']).ok, true)
  assert.equal(validateAnswersPayload({ answers: { q1: 'Fern', q2: 'other' } }, ['q1']).ok, false)
  assert.equal(validateAnswersPayload({ answers: { q1: 'x'.repeat(301) } }, ['q1']).ok, false)
})

test('plain text sanitization removes HTML and control characters', () => {
  assert.equal(sanitizePlainText('Laptop\u0000 <b>blue</b>', 40), 'Laptop blue')
})
