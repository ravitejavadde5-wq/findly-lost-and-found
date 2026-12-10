import { MAX_MATCH_CANDIDATES, MIN_MATCH_NOTIFICATION_SCORE, rankArrivalCandidates } from './adapter'
import type { Match, Report, Store } from './types'

export const recordArrivalMatches = (
  store: Store,
  incoming: Report,
  existingReports: Report[],
  at: string,
  rankedCandidates?: Match[]
): Match[] => {
  const candidates = (rankedCandidates || rankArrivalCandidates(incoming, existingReports, at))
    .slice(0, MAX_MATCH_CANDIDATES)
  store.matches.unshift(...candidates)
  for (const match of candidates.filter((candidate) => candidate.score >= MIN_MATCH_NOTIFICATION_SCORE)) {
    store.notifications.unshift({
      id:`NT-${match.id}-CANDIDATE`,
      title:'Potential match found',
      body:'A community report may match one of your items. Open the match inbox to continue private verification.',
      unread:true,
      at
    })
  }
  return candidates
}
