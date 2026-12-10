import test from 'node:test'
import assert from 'node:assert/strict'
import { rankArrivalCandidates, rankCandidates } from './adapter'
import { recordArrivalMatches } from './matching'
import type { Report, Store } from './types'

const lost: Report = {
  id:'L1',kind:'lost',title:'Silver laptop',category:'Laptop',description:'Silver laptop with a green sticker',
  zone:'Science Library',date:'2026-12-10',time:'14:00',status:'open',ownerName:'Maya',ownerInitials:'MC',
  photoTone:'#ddd',imageUrls:[],privateDetails:{hiddenMark:'Green sticker'},createdAt:'2026-12-10T14:00:00Z'
}

test('ranking prefers same category and zone deterministically', () => {
  const found: Report[] = [
    {...lost,id:'F1',kind:'found',title:'Black keys',category:'Keys',zone:'North Hall',description:'Keys'},
    {...lost,id:'F2',kind:'found',title:'Silver laptop',category:'Laptop',zone:'Science Library',description:'Silver laptop green sticker',privateDetails:{hiddenMark:'Green sticker'}}
  ]
  const ranked = rankCandidates(lost, found)
  assert.equal(ranked[0].foundId, 'F2')
  assert.ok(ranked[0].score >= 70)
})

test('new lost and found reports both match reports that arrived first', () => {
  const found: Report = {
    ...lost,id:'F2',kind:'found',title:'Silver laptop',description:'Silver laptop with a green sticker',
    time:'14:10',privateDetails:{hiddenMark:'Green sticker'}
  }
  const lostArrivesSecond = rankArrivalCandidates(lost, [found])
  const foundArrivesSecond = rankArrivalCandidates(found, [lost])
  assert.deepEqual(lostArrivesSecond.map(({lostId,foundId})=>[lostId,foundId]), [['L1','F2']])
  assert.deepEqual(foundArrivesSecond.map(({lostId,foundId})=>[lostId,foundId]), [['L1','F2']])
})

test('likely arrivals enqueue a generic notification without found-side details', () => {
  const found: Report = {
    ...lost,id:'F2',kind:'found',title:'Unique silver laptop',description:'Fern sticker on silver laptop',
    time:'14:10',privateDetails:{hiddenMark:'Private fern mark',custodyLocation:'Hidden desk'}
  }
  const store: Store = {reports:[lost],matches:[],audit:[],notifications:[]}
  const createdAt = '2026-12-10T14:10:00.000Z'
  const matches = recordArrivalMatches(store, found, [lost], createdAt)
  assert.equal(matches.length, 1)
  assert.equal(store.notifications.length, 1)
  assert.equal(store.notifications[0].at, createdAt)
  const notice = JSON.stringify(store.notifications[0])
  assert.equal(notice.includes(found.title), false)
  assert.equal(notice.includes(found.description), false)
  assert.equal(notice.includes(found.zone), false)
  assert.equal(notice.includes('Private fern mark'), false)
  assert.equal(notice.includes('Hidden desk'), false)
})

test('occurred-at proximity raises otherwise equivalent candidate scores', () => {
  const close: Report = {
    ...lost,id:'F-close',kind:'found',title:'Silver laptop',time:'14:10',
    privateDetails:{hiddenMark:'Green sticker'}
  }
  const distant: Report = {
    ...close,id:'F-distant',time:'21:00'
  }
  const ranked = rankArrivalCandidates(lost, [distant,close])
  assert.equal(ranked[0].foundId, 'F-close')
  assert.ok(ranked[0].score > ranked[1].score)
  assert.ok(ranked.every((candidate) => candidate.score >= 0 && candidate.score <= 100))
  assert.ok(ranked[0].rationale.some((reason) => reason === 'Occurred within 30 minutes'))
})

test('opposing side filtering excludes lost reports', () => {
  const ranked = rankCandidates(lost, [lost])
  assert.equal(ranked.length, 0)
})
