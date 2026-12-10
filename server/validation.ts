import type { ContactPreference, PrivateDetails, ReportKind } from './types'

const reportKeys = new Set([
  'kind', 'title', 'category', 'description', 'zone', 'date', 'time', 'ownerName', 'imageUrls', 'privateDetails'
])
const privateDetailKeys = new Set([
  'serial', 'hiddenMark', 'chargingPortSide', 'phone', 'email', 'contactPreference', 'custodyLocation'
])
const isContactPreference = (value: unknown): value is ContactPreference =>
  value === 'in_app' || value === 'phone_after_verification' || value === 'email_after_verification'
const maxImageBytes = 2 * 1024 * 1024
const maxBase64Length = Math.ceil(maxImageBytes / 3) * 4
const base64Pattern = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/

export const sanitizePlainText = (value: string, maxLength: number) => value
  .normalize('NFKC')
  .replace(/<\s*(script|style|iframe|object|svg)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ')
  .replace(/<[^>]*>/g, ' ')
  .replace(/\p{Cc}/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, maxLength)
  .trim()

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const hasOnlyKeys = (value: Record<string, unknown>, allowed: Set<string>) =>
  Object.keys(value).every((key) => allowed.has(key))

const parseImage = (value: unknown): string | undefined => {
  if (typeof value !== 'string') return undefined
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value)
  if (!match || match[2].length > maxBase64Length || !base64Pattern.test(match[2])) return undefined

  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length > maxImageBytes || bytes.toString('base64').replace(/=+$/, '') !== match[2].replace(/=+$/, '')) {
    return undefined
  }

  const mimeType = match[1]
  const validSignature = mimeType === 'image/jpeg'
    ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
    : mimeType === 'image/png'
      ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'

  return validSignature ? value : undefined
}

const readText = (
  value: unknown,
  field: string,
  maxLength: number,
  required = false
): { value?: string; error?: string } => {
  if (value === undefined && !required) return {}
  if (typeof value !== 'string') return { error: `${field} must be text.` }
  const clean = sanitizePlainText(value, maxLength)
  if (required && !clean) return { error: `${field} is required.` }
  return { value: clean || undefined }
}

const isValidDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = Date.parse(`${value}T00:00:00.000Z`)
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value
}

export interface ValidatedReportInput {
  kind: ReportKind
  title: string
  category: string
  description: string
  zone: string
  date?: string
  time?: string
  ownerName?: string
  imageUrls: string[]
  privateDetails: PrivateDetails
}

export type ReportValidation =
  | { ok: true; value: ValidatedReportInput }
  | { ok: false; error: string }

export const validateReportPayload = (input: unknown): ReportValidation => {
  if (!isRecord(input) || !hasOnlyKeys(input, reportKeys)) {
    return { ok: false, error: 'Report payload must be a JSON object with supported fields.' }
  }

  const kind = input.kind === undefined ? 'lost' : input.kind
  if (kind !== 'lost' && kind !== 'found') return { ok: false, error: 'Report type must be lost or found.' }

  const title = readText(input.title, 'Title', 160, true)
  const category = readText(input.category, 'Category', 80, true)
  const description = readText(input.description, 'Description', 1200, true)
  const zone = readText(input.zone, 'Zone', 120, true)
  const ownerName = readText(input.ownerName, 'Reporter name', 120)
  for (const result of [title, category, description, zone, ownerName]) {
    if (result.error) return { ok: false, error: result.error }
  }

  const date = readText(input.date, 'Date', 10)
  const time = readText(input.time, 'Time', 5)
  if (date.error || (date.value && !isValidDate(date.value))) {
    return { ok: false, error: 'Date must be a valid YYYY-MM-DD date.' }
  }
  if (time.error || (time.value && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time.value))) {
    return { ok: false, error: 'Time must be a valid 24-hour HH:MM time.' }
  }

  if (input.imageUrls !== undefined && !Array.isArray(input.imageUrls)) {
    return { ok: false, error: 'Images must be provided as a list.' }
  }
  const rawImages: unknown[] = Array.isArray(input.imageUrls) ? input.imageUrls : []
  if (rawImages.length > 1) return { ok: false, error: 'Upload one image at most.' }
  const images = rawImages.map(parseImage)
  const validImages = images.filter((image): image is string => image !== undefined)
  if (validImages.length !== images.length) {
    return { ok: false, error: 'Upload a valid JPEG, PNG, or WebP image up to 2 MB.' }
  }

  if (input.privateDetails !== undefined && !isRecord(input.privateDetails)) {
    return { ok: false, error: 'Private details must be a JSON object.' }
  }
  const privateInput = input.privateDetails === undefined ? {} : input.privateDetails
  if (!hasOnlyKeys(privateInput, privateDetailKeys)) {
    return { ok: false, error: 'Private details contain unsupported fields.' }
  }
  const privateDetails: PrivateDetails = {}
  for (const field of ['serial', 'hiddenMark', 'chargingPortSide', 'phone', 'email', 'custodyLocation'] as const) {
    const result = readText(privateInput[field], field, field === 'phone' ? 32 : field === 'email' ? 254 : 300)
    if (result.error) return { ok: false, error: result.error }
    if (result.value) privateDetails[field] = result.value
  }
  const preference = privateInput.contactPreference
  if (preference !== undefined && !isContactPreference(preference)) {
    return { ok: false, error: 'Contact preference is invalid.' }
  }
  privateDetails.contactPreference = preference || 'in_app'

  if (privateDetails.phone && !/^[+()0-9 .-]{6,32}$/.test(privateDetails.phone)) {
    return { ok: false, error: 'Phone number format is invalid.' }
  }
  if (privateDetails.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(privateDetails.email)) {
    return { ok: false, error: 'Email format is invalid.' }
  }
  if (kind === 'lost' && privateDetails.contactPreference === 'phone_after_verification' && !privateDetails.phone) {
    return { ok: false, error: 'Provide a phone number for the selected contact preference.' }
  }
  if (kind === 'lost' && privateDetails.contactPreference === 'email_after_verification' && !privateDetails.email) {
    return { ok: false, error: 'Provide an email address for the selected contact preference.' }
  }

  return {
    ok: true,
    value: {
      kind,
      title: title.value!,
      category: category.value!,
      description: description.value!,
      zone: zone.value!,
      date: date.value,
      time: time.value,
      ownerName: ownerName.value,
      imageUrls: validImages,
      privateDetails
    }
  }
}

export type AnswersValidation =
  | { ok: true; value: Record<string, string> }
  | { ok: false; error: string }

export const validateAnswersPayload = (input: unknown, questionIds: string[]): AnswersValidation => {
  if (!isRecord(input) || !hasOnlyKeys(input, new Set(['answers'])) || !isRecord(input.answers)) {
    return { ok: false, error: 'Submit answers keyed by question ID.' }
  }
  const entries = Object.entries(input.answers)
  if (entries.length !== questionIds.length || entries.some(([id]) => !questionIds.includes(id))) {
    return { ok: false, error: 'Submit an answer for each verification question.' }
  }
  const answers: Record<string, string> = {}
  for (const [id, value] of entries) {
    if (typeof value !== 'string' || value.length > 300) {
      return { ok: false, error: 'Each answer must be text under 300 characters.' }
    }
    answers[id] = sanitizePlainText(value, 300)
  }
  return { ok: true, value: answers }
}
