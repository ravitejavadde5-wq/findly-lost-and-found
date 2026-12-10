import type { Match, Store } from './types'

export type RecoveryResult =
  | { ok: true; match: Match }
  | { ok: false; status: 404 | 409; error: string }

export const markMatchRecovered = (store: Store, matchId: string, at: string): RecoveryResult => {
  const match = store.matches.find((item) => item.id === matchId)
  if (!match) return { ok:false, status:404, error:'Match not found.' }
  if (match.status !== 'verified' || match.verificationDecision !== 'verified') {
    return { ok:false, status:409, error:'Ownership verification must pass before handover can be recorded.' }
  }
  if (match.recoveryStatus === 'recovered') {
    return { ok:false, status:409, error:'This handover has already been recorded.' }
  }
  const lostReport = store.reports.find((report) => report.id === match.lostId)
  const foundReport = store.reports.find((report) => report.id === match.foundId)
  if (!lostReport || !foundReport) return { ok:false, status:404, error:'A related report could not be found.' }

  lostReport.status = 'recovered'
  foundReport.status = 'recovered'
  match.recoveryStatus = 'recovered'
  match.recoveredAt = at
  store.audit.unshift({
    id:`AU-${match.id}-RECOVERED`, entityId:match.id, action:'Handover recorded', actor:'Workspace user',
    detail:`Verified match ${match.id} marked recovered for reports ${match.lostId} and ${match.foundId}.`,
    at
  })
  store.notifications.unshift({
    id:`NT-${match.id}-RECOVERED`, title:'Handover completed',
    body:`The verified recovery for match ${match.id} has been marked complete.`,
    unread:true, at
  })
  return { ok:true, match }
}
