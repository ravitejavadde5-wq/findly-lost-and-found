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

const app = express()
app.use(cors())
app.use(express.json({ limit: '4mb' }))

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

app.get('/api/state', (_req, res) => res.json(toPublicStore(readStore())))

app.get('/api/reports', (req, res) => {
  const store = readStore()
  const kind = String(req.query.kind || 'all')
  const publicReports = toPublicStore(store).reports
  const publicKindReports = kind === 'all' ? publicReports : publicReports.filter((report) => report.kind === kind)
  res.json(publicKindReports)
})

app.post('/api/reports', async (req, res) => {
  const store = readStore()
  const body = req.body as Partial<Report>
  if ([body.title, body.category, body.description, body.zone].some((value) => typeof value !== 'string' || !value.trim())) {
    res.status(400).json({ error: 'Title, category, description, and zone are required.' })
    return
  }
  if (body.title!.length > 160 || body.category!.length > 80 || body.description!.length > 1200 || body.zone!.length > 120) {
    res.status(400).json({ error:'Keep title under 160 characters, category and zone under 120 characters, and description under 1,200 characters.' })
    return
  }
  const kind = body.kind === 'found' ? 'found' : 'lost'
  const privateInput = body.privateDetails
  const privateText = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 300) || undefined : undefined
  const privateDetails = {
    serial: privateText(privateInput?.serial),
    hiddenMark: privateText(privateInput?.hiddenMark),
    chargingPortSide: privateText(privateInput?.chargingPortSide),
    phone: privateText(privateInput?.phone),
    email: privateText(privateInput?.email),
    contactPreference: ['in_app','phone_after_verification','email_after_verification'].includes(privateInput?.contactPreference || '')
      ? privateInput?.contactPreference
      : 'in_app',
    custodyLocation: privateText(privateInput?.custodyLocation)
  }
  if (kind === 'lost' && privateDetails.contactPreference === 'phone_after_verification' && !privateDetails.phone) {
    res.status(400).json({ error:'Provide a phone number for the selected contact preference.' })
    return
  }
  if (kind === 'lost' && privateDetails.contactPreference === 'email_after_verification' && !privateDetails.email) {
    res.status(400).json({ error:'Provide an email address for the selected contact preference.' })
    return
  }
  const imageUrls = Array.isArray(body.imageUrls) ? body.imageUrls : []
  const validImages = imageUrls.length <= 1 && imageUrls.every((image) => {
    if (typeof image !== 'string') return false
    const match = image.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/)
    if (!match) return false
    return Buffer.from(match[2], 'base64').byteLength <= 2 * 1024 * 1024
  })
  if (!validImages) {
    res.status(400).json({ error:'Upload one JPEG, PNG, or WebP image up to 2 MB.' })
    return
  }
  const idNumber = 1049 + store.reports.length
  const report: Report = {
    id: `LF-${idNumber}`,
    kind,
    title: body.title!.trim(),
    category: body.category!.trim(),
    description: body.description!.trim(),
    zone: body.zone!.trim(),
    date: body.date || new Date().toISOString().slice(0, 10),
    time: body.time || '12:00',
    status: 'open',
    ownerName: body.ownerName || 'You',
    ownerInitials: body.ownerName ? body.ownerName.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() : 'YO',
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

app.post('/api/matches/:id/status', (req, res) => {
  const store = readStore()
  const match = store.matches.find((item) => item.id === req.params.id)
  if (!match) { res.status(404).json({ error:'Match not found' }); return }
  const status = req.body?.status as MatchStatus
  if (!['pending','verification','needs_review','verified','rejected'].includes(status)) { res.status(400).json({ error:'Invalid status' }); return }
  if (!canTransitionMatch(match.status, status)) {
    res.status(409).json({ error:'Ownership can only be verified by passing the private answer check.' })
    return
  }
  match.status = status
  store.audit.unshift({ id:`AU-${Date.now()}`, entityId:match.id, action:`Match ${status}`, actor:'Workspace user', detail:`Review state changed to ${status}; this does not verify ownership.`, at:new Date().toISOString() })
  writeStore(store)
  res.json(toPublicMatch(match, store.reports.find((report) => report.id === match.foundId)))
})

app.post('/api/matches/:id/answer', async (req, res) => {
  const store = readStore()
  const match = store.matches.find((item) => item.id === req.params.id)
  if (!match) { res.status(404).json({ error:'Match not found' }); return }
  if (match.status === 'verified' || match.status === 'rejected') { res.status(409).json({ error:'This match is closed for further verification.' }); return }
  if ((match.verificationAttempts || 0) >= 3) { res.status(429).json({ error:'Verification attempt limit reached; moderator review is required.' }); return }
  const foundReport = store.reports.find((report) => report.id === match.foundId)
  if (!foundReport) { res.status(404).json({ error:'Found report not found' }); return }
  const answers = req.body?.answers
  if (!answers || typeof answers !== 'object' || Array.isArray(answers)) { res.status(400).json({ error:'Submit answers keyed by question ID.' }); return }
  const evaluation = await findlyAi.gradeAnswers(match, foundReport, answers as Record<string, unknown>)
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

app.post('/api/matches/:id/recover', (req, res) => {
  const store = readStore()
  const result = markMatchRecovered(store, req.params.id, new Date().toISOString())
  if (!result.ok) {
    res.status(result.status).json({ error:result.error })
    return
  }
  writeStore(store)
  res.json(toPublicMatch(result.match, store.reports.find((report) => report.id === result.match.foundId)))
})

app.post('/api/notifications/read', (_req, res) => {
  const store = readStore()
  store.notifications.forEach((item) => { item.unread = false })
  writeStore(store)
  res.json(store.notifications)
})

const port = Number(process.env.PORT || 5174)
app.listen(port, () => console.log(`Findly API listening on http://localhost:${port}`))
