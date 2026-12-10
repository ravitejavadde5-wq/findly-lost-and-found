import { GoogleGenAI, type Schema } from '@google/genai'

export interface GeminiImagePart {
  mimeType: string
  data: string
}

export interface GeminiRequest {
  prompt: string
  schema: Schema
  images?: GeminiImagePart[]
}

export type GeminiTransport = (request: GeminiRequest) => Promise<string>

let client: GoogleGenAI | undefined
let activeApiKey: string | undefined

const sdkTransport: GeminiTransport = async ({ prompt, schema, images = [] }) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) throw new Error('GEMINI_API_KEY is not configured')
  if (!client || activeApiKey !== apiKey) {
    client = new GoogleGenAI({ apiKey })
    activeApiKey = apiKey
  }

  const response = await client.models.generateContent({
    model: process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash',
    contents: {
      role: 'user',
      parts: [
        { text: prompt },
        ...images.map(({ mimeType, data }) => ({ inlineData: { mimeType, data } }))
      ]
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: schema,
      temperature: 0.1,
      maxOutputTokens: 2048
    }
  })

  if (!response.text) throw new Error('Gemini returned an empty response')
  return response.text
}

export class GeminiGateway {
  private readonly transport: GeminiTransport
  private readonly isEnabled: () => boolean

  constructor(
    transport: GeminiTransport = sdkTransport,
    isEnabled: () => boolean = () => Boolean(process.env.GEMINI_API_KEY?.trim())
  ) {
    this.transport = transport
    this.isEnabled = isEnabled
  }

  get enabled(): boolean {
    return this.isEnabled()
  }

  async generateJson(operation: string, request: GeminiRequest): Promise<unknown | undefined> {
    if (!this.enabled) return undefined

    try {
      return JSON.parse(await this.transport(request)) as unknown
    } catch (error) {
      const errorName = error instanceof Error ? error.name : 'UnknownError'
      console.warn(`Gemini ${operation} failed; deterministic fallback will be used (${errorName}).`)
      return undefined
    }
  }
}

export const geminiGateway = new GeminiGateway()
