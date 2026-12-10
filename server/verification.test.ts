import test from 'node:test'
import assert from 'node:assert/strict'
import { canTransitionMatch, evaluateVerification, toPublicStore } from './verification'
import { markMatchRecovered } from './recovery'
import type { Match, Report, Store } from './types'

const found: Report = {
  id:'F1',kind:'found',title:'Green laptop sleeve',category:'Laptop',description:'Soft case with a hidden fern mark',
  zone:'Science Library',date:'2026-12-10',time:'15:00',status:'open',ownerName:'Front Desk',ownerInitials:'FD',
  photoTone:'#ddd',imageUrls:['data:image/png;base64,c2VjcmV0'],privateDetails:{
    hiddenMark:'Green fern sticker',serial:'C02X8A',phone:'555-1234',email:'founder@example.edu',custodyLocation:'Science Library, Desk 2'
  },createdAt:'2026-12-10T15:00:00Z'
}
const lost: Report = {
  id:'L1',kind:'lost',title:'Silver laptop',category:'Laptop',description:'Silver laptop with a fern sticker',
  zone:'Science Library',date:'2026-12-10',time:'14:20',status:'matched',ownerName:'Maya Chen',ownerInitials:'MC',
  photoTone:'#ddd',imageUrls:[],privateDetails:{
    hiddenMark:'Green fern sticker',phone:'555-1234',email:'maya@example.edu',contactPreference:'email_after_verification'
  },createdAt:'2026-12-10T14:00:00Z'
}
const match: Match = {
  id:'M1',lostId:'L1',foundId:'F1',score:90,status:'verification',rationale:['Same category'],
  questions:[{id:'q1',prompt:'What mark identifies the item?',field:'hiddenMark'},{id:'q2',prompt:'Serial prefix?',field:'serial'}],
  createdAt:'2026-12-10T15:01:00Z'
}
const store: Store = { reports:[lost,found],matches:[match],audit:[],notifications:[] }

test('all correct private answers pass and reveal pickup only after verification', () => {
  const result = evaluateVerification(match, found, {q1:' green fern sticker ',q2:'c02x8a'})
  assert.equal(result.verificationScore, 100)
  assert.equal(result.verificationDecision, 'verified')
  assert.equal(result.status, 'verified')
  const view = toPublicStore({...store,matches:[{...match,...result}]})
  assert.equal(view.matches[0].pickupInstructions, 'Science Library, Desk 2')
  assert.equal(view.reports.find((report) => report.id === found.id)?.title, found.title)
  assert.equal(JSON.stringify(view).includes('555-1234'), false)
  assert.equal(JSON.stringify(view).includes('C02X8A'), false)
  assert.equal(JSON.stringify(view).includes('founder@example.edu'), false)
  assert.equal(JSON.stringify(view).includes('maya@example.edu'), false)
  assert.equal(JSON.stringify(view).includes('email_after_verification'), false)
})

test('wrong and partial answers are not verified', () => {
  const wrong = evaluateVerification(match, found, {q1:'blue dot',q2:'wrong'})
  assert.equal(wrong.verificationScore, 0)
  assert.equal(wrong.verificationDecision, 'rejected')
  assert.equal(wrong.status, 'rejected')
  const partial = evaluateVerification(match, found, {q1:'Green fern sticker',q2:''})
  assert.equal(partial.verificationScore, 50)
  assert.equal(partial.verificationDecision, 'needs_review')
  assert.equal(partial.status, 'needs_review')
})

test('a serial-prefix response is accepted without requiring the full serial', () => {
  const result = evaluateVerification(match, found, {q1:'Green fern sticker',q2:'C02X'})
  assert.equal(result.verificationScore, 100)
  assert.equal(result.status, 'verified')
})

test('unverified public state masks found details, images, answers, and pickup location', () => {
  const view = toPublicStore(store)
  const foundView = view.reports.find((report) => report.id === found.id)
  assert.equal(foundView?.title, 'Found laptop')
  assert.equal(foundView?.description.includes('hidden fern'), false)
  assert.equal(foundView?.zone, 'Campus location withheld')
  assert.equal(foundView?.ownerName, 'Campus desk')
  assert.deepEqual(foundView?.imageUrls, [])
  assert.equal('field' in (view.matches[0].questions[0] as object), false)
  assert.equal('pickupInstructions' in view.matches[0], false)
  assert.equal(JSON.stringify(view).includes('Green fern sticker'), false)
  assert.equal(JSON.stringify(view).includes('Science Library, Desk 2'), false)
  assert.equal('contactPreference' in (view.reports.find((report) => report.id === lost.id)?.privateDetails || {}), false)
})

test('status changes cannot bypass verification', () => {
  assert.equal(canTransitionMatch('verification','verified'), false)
  assert.equal(canTransitionMatch('pending','verified'), false)
  assert.equal(canTransitionMatch('pending','verification'), true)
  assert.equal(canTransitionMatch('verified','rejected'), false)
})

test('handover requires verified ownership, recovers both reports, and records once', () => {
  const unverified: Store = {
    reports:[{...lost},{...found}],
    matches:[{...match,status:'verification'}],
    audit:[],notifications:[]
  }
  const blocked = markMatchRecovered(unverified, match.id, '2026-12-10T16:00:00.000Z')
  assert.equal(blocked.ok, false)
  assert.equal(unverified.reports.every((report) => report.status !== 'recovered'), true)
  assert.equal(unverified.audit.length, 0)
  assert.equal(unverified.notifications.length, 0)
  const unverifiedDecision = markMatchRecovered({
    reports:[{...lost},{...found}],
    matches:[{...match,status:'verified'}],
    audit:[],notifications:[]
  }, match.id, '2026-12-10T16:00:30.000Z')
  assert.equal(unverifiedDecision.ok, false)

  const verified: Store = {
    reports:[{...lost},{...found}],
    matches:[{...match,status:'verified',verificationDecision:'verified'}],
    audit:[],notifications:[]
  }
  const result = markMatchRecovered(verified, match.id, '2026-12-10T16:01:00.000Z')
  assert.equal(result.ok, true)
  assert.equal(verified.matches[0].status, 'verified')
  assert.equal(verified.matches[0].recoveryStatus, 'recovered')
  assert.deepEqual(verified.reports.map((report) => report.status), ['recovered','recovered'])
  assert.equal(verified.audit[0].action, 'Handover recorded')
  assert.equal(verified.notifications[0].title, 'Handover completed')

  const repeated = markMatchRecovered(verified, match.id, '2026-12-10T16:02:00.000Z')
  assert.equal(repeated.ok, false)
  assert.equal(verified.audit.length, 1)
  assert.equal(verified.notifications.length, 1)
})
