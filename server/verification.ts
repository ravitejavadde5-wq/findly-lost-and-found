import type { Match, MatchStatus, OwnershipField, PublicMatch, PublicStore, Report, Store } from './types'

const questionPrompts: Record<OwnershipField, string> = {
  hiddenMark: 'What mark or sticker identifies the item?',
  serial: 'What are the first characters of the item’s serial number?',
  chargingPortSide: 'Which side is the charging port on?',
  brand: 'What brand is printed on the item?',
  exactColor: 'What color is the item?',
  visibleMarks: 'What visible mark or scratch distinguishes the item?',
  textLabels: 'What text or label appears on the item?',
  condition: 'What condition is the item in?'
}

export const getVerificationFacts = (report: Report): Array<{ field: OwnershipField; value: string }> => {
  const facts: Array<{ field: OwnershipField; value: string }> = []
  const add = (field: OwnershipField, value?: string) => {
    const normalized = value?.trim()
    if (normalized) facts.push({ field, value: normalized })
  }
  add('hiddenMark', report.privateDetails.hiddenMark)
  add('serial', report.privateDetails.serial)
  add('chargingPortSide', report.privateDetails.chargingPortSide)
  add('brand', report.visualAttributes?.brand)
  add('exactColor', report.visualAttributes?.exactColor)
  add('visibleMarks', report.visualAttributes?.visibleMarks.join('; '))
  add('textLabels', report.visualAttributes?.textLabels.join('; '))
  add('condition', report.visualAttributes?.condition)
  return facts
}

export const buildQuestions = (report: Report, prefix = 'q'): Match['questions'] => {
  const facts = report.verificationQuestionDrafts?.length
    ? report.verificationQuestionDrafts
    : getVerificationFacts(report).slice(0, 3).map((fact) => ({
      field: fact.field,
      prompt: questionPrompts[fact.field],
      expectedAnswer: fact.value
    }))
  return facts.slice(0, 3).map((question, index) => ({
    id: `${prefix}${index + 1}`,
    prompt: question.prompt,
    field: question.field,
    expectedAnswer: question.expectedAnswer
  }))
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\W_]+/g, '')

export const evaluateVerification = (
  match: Match,
  foundReport: Report,
  answers: Record<string, unknown>
): Pick<Match, 'status' | 'verificationScore' | 'verificationDecision' | 'verificationProvider' | 'verificationAttempts'> => {
  const knownFacts = getVerificationFacts(foundReport)
  const questions = match.questions.filter((question) =>
    Boolean(question.expectedAnswer?.trim() || knownFacts.some((fact) => fact.field === question.field))
  )
  const correct = questions.filter((question) => {
    const expected = question.expectedAnswer || knownFacts.find((fact) => fact.field === question.field)?.value || ''
    const submitted = typeof answers[question.id] === 'string' ? answers[question.id] as string : ''
    const normalizedSubmitted = normalize(submitted)
    const normalizedExpected = normalize(expected)
    if (question.field === 'serial' && normalizedSubmitted.length >= 4) {
      return normalizedExpected.startsWith(normalizedSubmitted)
    }
    return Boolean(normalizedSubmitted) && normalizedSubmitted === normalizedExpected
  }).length
  const score = questions.length ? Math.round((correct / questions.length) * 100) : 0
  const decision = score >= 80 ? 'verified' : score > 0 ? 'needs_review' : 'rejected'
  return {
    status: decision === 'verified' ? 'verified' : decision === 'needs_review' ? 'needs_review' : 'rejected',
    verificationScore: score,
    verificationDecision: decision,
    verificationProvider: 'mock',
    verificationAttempts: (match.verificationAttempts || 0) + 1
  }
}

const safeReport = (report: Report, verifiedReportIds: Set<string>): Report => {
  const revealed = report.kind !== 'found' || verifiedReportIds.has(report.id)
  const publicReport: Report = {
    ...report,
    title: revealed ? report.title : `Found ${report.category.toLowerCase()}`,
    description: revealed ? report.description : 'A community member found this item. Details are shared after ownership is verified.',
    zone: revealed ? report.zone : 'Campus location withheld',
    ownerName: report.kind === 'found' ? 'Campus desk' : 'Community member',
    ownerInitials: report.kind === 'found' ? 'CD' : 'CM',
    imageUrls: revealed ? report.imageUrls || [] : [],
    privateDetails: {
      serial: report.privateDetails.serial ? '••••••••' : undefined,
      hiddenMark: report.privateDetails.hiddenMark ? 'Hidden until verification' : undefined,
      chargingPortSide: report.privateDetails.chargingPortSide ? 'Hidden until verification' : undefined,
      phone: report.privateDetails.phone ? '•••-•••-••••' : undefined,
      email: report.privateDetails.email ? '••••••••' : undefined,
      custodyLocation: report.privateDetails.custodyLocation ? 'Location hidden until verification' : undefined
    }
  }
  delete publicReport.visualAttributes
  delete publicReport.verificationQuestionDrafts
  return publicReport
}

export const toPublicMatch = (match: Match, foundReport?: Report): PublicMatch => {
  const { questions, ...publicMatch } = match
  return {
    ...publicMatch,
    rationale: match.rationale.map((reason) => /^shared location:/i.test(reason) ? 'Same campus zone' : reason),
    questions: questions.map(({ id, prompt }) => ({ id, prompt })),
    ...(match.status === 'verified' && match.verificationDecision === 'verified' ? {
      pickupInstructions: foundReport?.privateDetails.custodyLocation || 'Contact the campus desk to arrange collection.'
    } : {})
  }
}

export const toPublicStore = (store: Store): PublicStore => {
  const verifiedReportIds = new Set(store.matches
    .filter((match) => match.status === 'verified' && match.verificationDecision === 'verified')
    .map((match) => match.foundId))
  return {
    ...store,
    reports: store.reports.map((report) => safeReport(report, verifiedReportIds)),
    matches: store.matches.map((match) => toPublicMatch(match, store.reports.find((report) => report.id === match.foundId))),
    audit: store.audit.map((record) => ({
      ...record,
      actor: ['Match agent','Campus desk','Claimant','Workspace user'].includes(record.actor) ? record.actor : 'Community member'
    })),
    notifications: store.notifications.map((notice) => ['Possible match found','Potential match found'].includes(notice.title) ? {
      ...notice,
      body:'A found report may match one of your lost items. Complete private verification for next steps.'
    } : notice)
  }
}

const allowedTransitions: Record<MatchStatus, MatchStatus[]> = {
  pending: ['verification', 'needs_review', 'rejected'],
  verification: ['needs_review', 'rejected'],
  needs_review: ['verification', 'rejected'],
  verified: [],
  rejected: []
}

export const canTransitionMatch = (current: MatchStatus, next: MatchStatus) =>
  next !== 'verified' && allowedTransitions[current].includes(next)
