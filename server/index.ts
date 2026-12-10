import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import fs from 'node:fs'
import path from 'node:path'
import { seedStore } from './seed'
import { recordArrivalMatches } from './matching'
import type { Report, Store, MatchStatus } from './types'
import { canTransitionMatch, getVerificationFacts, toPublicMatch, toPublicStore } from './verification'
import { markMatchRecovered } from './recovery'
import { findlyAi } from './aiPipeline'
import { allowedOrigins, createRateLimiter, isModeratorAuthorized, isOriginAllowed, requireModerator, securityHeaders } from './security'
import { validateAnswersPayload, validateReportPayload } from './validation'

const isModerationStatus = (value: unknown): value is Exclude<MatchStatus, 'verified'> =>
  value === 'pending' || value === 'verification' || value === 'needs_review' || value === 'rejected'

const app = express()
app.set('trust proxy', process.env.VERCEL === '1' ? 1 : false)
app.use(securityHeaders)
const origins = allowedOrigins()
app.use((req, res, next) => {
  const origin = req.get('origin')
  const requestOrigin = `${req.protocol}://${req.get('host')}`
  if (!isOriginAllowed(origin, requestOrigin, origins)) {
    res.status(403).json({ error: 'Origin is not allowed.' })
    return
  }
  next()
})
app.use(cors({
  origin: (origin, callback) => callback(null, Boolean(origin && origins.has(origin))),
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600
}))
app.use('/api', createRateLimiter({ windowMs: 60_000, maxRequests: 120 }))
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  next()
})
app.use(express.json({ limit: '10mb', strict: true }))

const dataDir = path.resolve(process.cwd(), 'data')
const dataFile = path.join(dataDir, 'findly.json')
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true })
if (!fs.existsSync(dataFile)) fs.writeFileSync(dataFile, JSON.stringify(seedStore(), null, 2))

const readStore = (): Store => {
  const store = JSON.parse(fs.readFileSync(dataFile, 'utf8')) as Store
  for (const report of store.reports) {
    report.privateDetails = report.privateDetails || {}
    report.imageUrls = report.imageUrls || []
    if (report.kind === 'found' && report.category === 'Laptop' && !report.privateDetails.chargingPortSide) {
      report.privateDetails.chargingPortSide = 'Left side'
    }
    if (report.id === 'LF-1047') {
      report.title = 'Silver 13-inch laptop'
      report.description = 'Silver laptop found near the west entrance.'
      report.privateDetails.hiddenMark = 'Green fern sticker'
      report.privateDetails.chargingPortSide = 'Left side'
    }
    if (report.id === 'LF-1045' && !report.privateDetails.hiddenMark) {
      report.privateDetails.hiddenMark = 'Photo has a blue border'
    }
  }
  for (const match of store.matches) {
    match.verificationAttempts = match.verificationAttempts || 0
    match.recoveryStatus = match.recoveryStatus || 'pending'
    const legacyDecision = match.verificationDecision as string | undefined
    if (legacyDecision === 'passed') match.verificationDecision = 'verified'
    if (legacyDecision === 'failed') match.verificationDecision = 'rejected'
    match.questions = (match.questions as Array<{id:string;prompt:string;field?:string;answer?:string}>).map((question, index) => {
      const field = question.field || (index === 1 ? 'chargingPortSide' : 'hiddenMark')
      return {
        id: question.id,
        prompt: field === 'chargingPortSide' ? 'Which side is the charging port on?' :
          field === 'serial' ? 'What are the first characters of the item’s serial number?' :
            'What mark or sticker identifies the item?',
        field: field as 'hiddenMark'|'serial'|'chargingPortSide'
      }
    })
  }
  return store
}
const writeStore = (store: Store) => fs.writeFileSync(dataFile, JSON.stringify(store, null, 2))

app.get('/api/state', (req, res) => {
  const publicStore = toPublicStore(readStore())
  if (!isModeratorAuthorized(req)) publicStore.audit = []
  res.json(publicStore)
})

app.get('/api/reports', (req, res) => {
  const store = readStore()
  const kind = String(req.query.kind || 'all')
  const publicReports = toPublicStore(store).reports
  const publicKindReports = kind === 'all' ? publicReports : publicReports.filter((report) => report.kind === kind)
  res.json(publicKindReports)
})

app.post('/api/reports', createRateLimiter({ windowMs: 60_000, maxRequests: 10 }), async (req, res) => {
  const store = readStore()
  const validation = validateReportPayload(req.body)
  if (!validation.ok) {
    res.status(400).json({ error: validation.error })
    return
  }
  const payload = validation.value
  const kind = payload.kind
  const privateDetails = payload.privateDetails
  const imageUrls = payload.imageUrls
  const idNumber = 1049 + store.reports.length
  const report: Report = {
    id: `LF-${idNumber}`,
    kind,
    title: payload.title,
    category: payload.category,
    description: payload.description,
    zone: payload.zone,
    date: payload.date || new Date().toISOString().slice(0, 10),
    time: payload.time || '12:00',
    status: 'open',
    ownerName: payload.ownerName || 'You',
    ownerInitials: payload.ownerName ? payload.ownerName.split(' ').map((name) => name[0]).join('').slice(0, 2).toUpperCase() : 'YO',
    photoTone: kind === 'lost' ? '#dce7df' : '#d9e4ec',
    imageUrls,
    privateDetails,
    createdAt: new Date().toISOString()
  }
  await findlyAi.analyzeReport(report)
  if (kind === 'found' && getVerificationFacts(report).length === 0) {
    res.status(400).json({ error:'Add a private ownership detail or an item photo/description with a verifiable feature.' })
    return
  }
  if (kind === 'found') {
    report.verificationQuestionDrafts = await findlyAi.buildVerificationQuestions(report)
  }
  const existingReports = store.reports.slice()
  store.reports.unshift(report)
  const rankedCandidates = await findlyAi.rankArrival(report, existingReports, report.createdAt)
  recordArrivalMatches(store, report, existingReports, report.createdAt, rankedCandidates)
  store.audit.unshift({ id:`AU-${Date.now()}`, entityId:report.id, action:'Report submitted', actor:kind === 'found' ? 'Campus desk' : 'Claimant', detail:kind === 'found' ? 'Found report created; location withheld until verification.' : `Lost report created in ${report.zone}`, at:new Date().toISOString() })
  store.notifications.unshift({ id:`NT-${Date.now()}`, title:'Report published', body:`${report.id} is now visible to campus moderators.`, unread:true, at:new Date().toISOString() })
  writeStore(store)
  res.status(201).json(toPublicStore(store).reports.find((item) => item.id === report.id))
})

app.post('/api/matches/:id/status', requireModerator, (req, res) => {
  const store = readStore()
  const match = store.matches.find((item) => item.id === req.params.id)
  if (!match) { res.status(404).json({ error:'Match not found' }); return }
  const body: unknown = req.body
  if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).length !== 1 || !Object.hasOwn(body, 'status')) {
    res.status(400).json({ error:'Submit only a match status.' })
    return
  }
  const status = (body as { status?: unknown }).status
  if (!isModerationStatus(status)) { res.status(400).json({ error:'Invalid status' }); return }
  if (!canTransitionMatch(match.status, status)) {
    res.status(409).json({ error:'Ownership can only be verified by passing the private answer check.' })
    return
  }
  match.status = status
  store.audit.unshift({ id:`AU-${Date.now()}`, entityId:match.id, action:`Match ${status}`, actor:'Moderator', detail:`Review state changed to ${status}; this does not verify ownership.`, at:new Date().toISOString() })
  writeStore(store)
  res.json(toPublicMatch(match, store.reports.find((report) => report.id === match.foundId)))
})

app.post('/api/moderator/session', createRateLimiter({ windowMs: 60_000, maxRequests: 5 }), requireModerator, (req, res) => {
  if (req.body !== undefined) {
    res.status(400).json({ error:'This endpoint does not accept a request body.' })
    return
  }
  res.status(204).end()
})

app.post('/api/matches/:id/answer', createRateLimiter({ windowMs: 15 * 60_000, maxRequests: 8 }), async (req, res) => {
  const store = readStore()
  const match = store.matches.find((item) => item.id === req.params.id)
  if (!match) { res.status(404).json({ error:'Match not found' }); return }
  if (match.status === 'verified' || match.status === 'rejected') { res.status(409).json({ error:'This match is closed for further verification.' }); return }
  if ((match.verificationAttempts || 0) >= 3) { res.status(429).json({ error:'Verification attempt limit reached; moderator review is required.' }); return }
  const foundReport = store.reports.find((report) => report.id === match.foundId)
  if (!foundReport) { res.status(404).json({ error:'Found report not found' }); return }
  const validation = validateAnswersPayload(req.body, match.questions.map((question) => question.id))
  if (!validation.ok) { res.status(400).json({ error:validation.error }); return }
  const evaluation = await findlyAi.gradeAnswers(match, foundReport, validation.value)
  Object.assign(match, evaluation)
  store.audit.unshift({
    id:`AU-${Date.now()}`, entityId:match.id, action:'Ownership answers evaluated', actor:'Claimant',
    detail:`${evaluation.verificationProvider === 'gemini' ? 'Gemini semantic grading' : 'Deterministic check'} ${match.verificationScore}% — ${match.verificationDecision}. Submitted answers are not retained.`,
    at:new Date().toISOString()
  })
  if (evaluation.status === 'verified') {
    store.notifications.unshift({ id:`NT-${Date.now()}`, title:'Ownership verified', body:`Match ${match.id} passed its private ownership check.`, unread:true, at:new Date().toISOString() })
  } else {
    store.notifications.unshift({ id:`NT-${Date.now()}`, title:evaluation.status === 'needs_review' ? 'Moderator review needed' : 'Ownership check not passed', body:`Match ${match.id} requires follow-up before pickup.`, unread:true, at:new Date().toISOString() })
  }
  writeStore(store)
  res.json(toPublicMatch(match, foundReport))
})

app.post('/api/matches/:id/recover', requireModerator, (req, res) => {
  if (req.body !== undefined) {
    res.status(400).json({ error:'This endpoint does not accept a request body.' })
    return
  }
  const store = readStore()
  const result = markMatchRecovered(store, String(req.params.id), new Date().toISOString())
  if (!result.ok) {
    res.status(result.status).json({ error:result.error })
    return
  }
  writeStore(store)
  res.json(toPublicMatch(result.match, store.reports.find((report) => report.id === result.match.foundId)))
})

app.post('/api/notifications/read', requireModerator, (_req, res) => {
  if (_req.body !== undefined) {
    res.status(400).json({ error:'This endpoint does not accept a request body.' })
    return
  }
  const store = readStore()
  store.notifications.forEach((item) => { item.unread = false })
  writeStore(store)
  res.json(store.notifications)
})

const port = Number(process.env.PORT || 5174)
app.use((error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (res.headersSent) return next(error)
  const status = typeof error === 'object' && error !== null && 'status' in error
    ? Number((error as { status?: unknown }).status)
    : undefined
  const errorName = error instanceof Error ? error.name : 'UnknownError'
  if (status === 413) {
    res.status(413).json({ error: 'Request body is too large.' })
    return
  }
  if (error instanceof SyntaxError) {
    res.status(400).json({ error: 'Request body must be valid JSON.' })
    return
  }
  console.error(`API request failed for ${req.method} ${req.path} (${errorName}).`)
  res.status(500).json({ error: 'The request could not be completed.' })
})
app.listen(port, () => console.log(`Findly API listening on http://localhost:${port}`))
