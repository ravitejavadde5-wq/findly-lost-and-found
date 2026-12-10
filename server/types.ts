export type ReportKind = 'lost' | 'found'
export type MatchStatus = 'pending' | 'verification' | 'needs_review' | 'verified' | 'rejected'
export type VerificationDecision = 'verified' | 'needs_review' | 'rejected'
export type ContactPreference = 'in_app' | 'phone_after_verification' | 'email_after_verification'
export type OwnershipField = 'hiddenMark' | 'serial' | 'chargingPortSide' | 'brand' | 'exactColor' | 'visibleMarks' | 'textLabels' | 'condition'

export interface VisualAttributes {
  itemType?: string
  brand?: string
  exactColor?: string
  visibleMarks: string[]
  textLabels: string[]
  condition?: string
}

export interface VerificationQuestion {
  id: string
  prompt: string
  field: OwnershipField
  expectedAnswer?: string
}

export interface PrivateDetails {
  serial?: string
  hiddenMark?: string
  chargingPortSide?: string
  phone?: string
  email?: string
  contactPreference?: ContactPreference
  custodyLocation?: string
}

export interface Report {
  id: string
  kind: ReportKind
  title: string
  category: string
  description: string
  zone: string
  date: string
  time: string
  status: 'open' | 'matched' | 'recovered'
  ownerName: string
  ownerInitials: string
  photoTone: string
  imageUrls: string[]
  analysisProvider?: 'gemini' | 'mock'
  visualAttributes?: VisualAttributes
  verificationQuestionDrafts?: Array<Omit<VerificationQuestion, 'id'>>
  privateDetails: PrivateDetails
  createdAt: string
}

export interface Match {
  id: string
  lostId: string
  foundId: string
  score: number
  status: MatchStatus
  rationale: string[]
  questions: VerificationQuestion[]
  createdAt: string
  aiProvider?: 'gemini' | 'mock'
  verificationScore?: number
  verificationDecision?: VerificationDecision
  verificationProvider?: 'gemini' | 'mock'
  verificationAttempts?: number
  recoveryStatus?: 'pending' | 'recovered'
  recoveredAt?: string
}

export type PublicMatch = Omit<Match, 'questions'> & {
  questions: Array<{ id: string; prompt: string }>
  pickupInstructions?: string
}

export type PublicStore = Omit<Store, 'matches'> & { matches: PublicMatch[] }

export interface AuditRecord {
  id: string
  entityId: string
  action: string
  actor: string
  detail: string
  at: string
}

export interface Notification {
  id: string
  title: string
  body: string
  unread: boolean
  at: string
}

export interface Store {
  reports: Report[]
  matches: Match[]
  audit: AuditRecord[]
  notifications: Notification[]
}
