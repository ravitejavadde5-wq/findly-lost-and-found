import type { Match, Report } from './types'
import { buildQuestions } from './verification'

export const MAX_MATCH_CANDIDATES = 3
export const MIN_MATCH_NOTIFICATION_SCORE = 65

const occurredAt = (report: Report): number | undefined => {
  if (!report.date || !report.time) return undefined
  const time = /^\d{2}:\d{2}$/.test(report.time) ? `${report.time}:00` : report.time
  const timestamp = Date.parse(`${report.date}T${time}Z`)
  return Number.isNaN(timestamp) ? undefined : timestamp
}

const timeProximity = (first: Report, second: Report): { score: number; rationale?: string } => {
  const firstTime = occurredAt(first)
  const secondTime = occurredAt(second)
  if (firstTime === undefined || secondTime === undefined) return { score:0 }
  const difference = Math.abs(firstTime - secondTime)
  const minutes = difference / 60_000
  if (minutes <= 30) return { score:20, rationale:'Occurred within 30 minutes' }
  if (minutes <= 120) return { score:16, rationale:'Occurred within 2 hours' }
  if (minutes <= 720) return { score:12, rationale:'Occurred within 12 hours' }
  if (minutes <= 2_880) return { score:8, rationale:'Occurred within 48 hours' }
  if (minutes <= 10_080) return { score:4, rationale:'Occurred within 7 days' }
  return { score:0 }
}

export const rankCandidates = (lost: Report, foundReports: Report[], createdAt = new Date().toISOString()): Match[] => foundReports
  .filter((item) => item.kind === 'found')
  .map((item) => {
    let score = 10
    const rationale: string[] = []
    if (lost.category.toLowerCase() === item.category.toLowerCase()) { score += 28; rationale.push(`Same category: ${lost.category}`) }
    if (lost.zone.toLowerCase() === item.zone.toLowerCase()) { score += 22; rationale.push('Same campus zone') }
    const lostText = `${lost.description} ${JSON.stringify(lost.visualAttributes || {})}`.toLowerCase()
    const foundText = `${item.description} ${JSON.stringify(item.visualAttributes || {})}`.toLowerCase()
    const lostWords = new Set(lostText.split(/\W+/).filter((word) => word.length > 4))
    const foundWords = new Set(foundText.split(/\W+/))
    const sharedCount = [...lostWords].filter((word) => foundWords.has(word)).length
    if (sharedCount) { score += Math.min(sharedCount * 7, 20); rationale.push(`${sharedCount} description feature${sharedCount > 1 ? 's' : ''} agree`) }
    const proximity = timeProximity(lost, item)
    score += proximity.score
    if (proximity.rationale) rationale.push(proximity.rationale)
    const id = `MT-${lost.id}-${item.id}`
    return {
      id,
      lostId: lost.id,
      foundId: item.id,
      score: Math.max(0, Math.min(score, 100)),
      status: 'pending' as const,
      rationale: rationale.length ? rationale : ['No strong category, location, or time match','Private features are not public'],
      questions: buildQuestions(item, `${id}-q`),
      createdAt,
      aiProvider: 'mock' as const
    }
  })
  .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))

export const rankArrivalCandidates = (incoming: Report, existingReports: Report[], createdAt = new Date().toISOString()): Match[] => {
  const candidates = incoming.kind === 'lost'
    ? rankCandidates(incoming, existingReports, createdAt)
    : existingReports
      .filter((report) => report.kind === 'lost')
      .flatMap((lost) => rankCandidates(lost, [incoming], createdAt))
  return candidates.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
