import { ApiError, apiRequest, getStoredToken } from '@/services/api'
import type { AiStatusResponse, PageTheme } from '@/types/saas'
import type { JSONContent } from '@tiptap/core'

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')

export interface AiStreamProgress {
  stage?: string
  chars: number
}

export interface ParseCvAiPayload {
  sourceType: 'pdf' | 'image' | 'html'
  fileName?: string
  pageImages?: string[]
  rawText?: string
  colorHints?: Record<string, unknown>
}

export interface ParseCvAiResponse {
  theme: Partial<PageTheme>
  doc: JSONContent
  notes: string[]
}

export interface TranslateDocPayload {
  doc: JSONContent
  targetLocale: 'vi' | 'en'
}

export interface TranslateDocResponse {
  doc: JSONContent
  translatedCount: number
}

export interface AiChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface BuildPagePayload {
  prompt: string
  mode?: 'auto' | 'generate' | 'refine'
  pageType?: 'auto' | 'cv' | 'portfolio' | 'bio'
  language: 'vi' | 'en'
  currentDoc?: JSONContent
  currentTheme?: Partial<PageTheme>
  history?: AiChatMessage[]
}

export interface BuildPageResponse {
  action: 'chat' | 'apply'
  reply: string
  theme: Partial<PageTheme>
  doc: JSONContent | null
  notes: string[]
}

async function apiSseRequest<T>(
  path: string,
  payload: unknown,
  onProgress?: (progress: AiStreamProgress) => void,
): Promise<T> {
  const token = getStoredToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  })

  if (!response.ok) {
    let errorMessage = `HTTP ${response.status}`
    try {
      const data = (await response.json()) as { error?: string; message?: string }
      errorMessage = data.error || data.message || errorMessage
    } catch {
      // Ignore non-JSON error body
    }
    throw new ApiError(response.status, errorMessage)
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase()
  if (!contentType.includes('text/event-stream') || !response.body) {
    return (await response.json()) as T
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  let result: T | undefined

  const handleFrame = (rawFrame: string) => {
    const trimmed = rawFrame.trim()
    if (!trimmed) return

    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of trimmed.split('\n')) {
      if (line.startsWith(':')) continue
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart())
      }
    }

    const dataStr = dataLines.join('\n').trim()
    if (!dataStr) return

    if (eventName === 'ping') {
      return
    }
    if (eventName === 'progress') {
      try {
        const parsed = JSON.parse(dataStr) as { stage?: string; chars?: number }
        onProgress?.({ stage: parsed.stage, chars: Number(parsed.chars) || 0 })
      } catch {
        // Ignore malformed progress payload
      }
      return
    }
    if (eventName === 'error') {
      let status = 502
      let message = 'AI request failed'
      try {
        const parsed = JSON.parse(dataStr) as { status?: number; error?: string }
        if (typeof parsed.status === 'number') status = parsed.status
        if (parsed.error) message = parsed.error
      } catch {
        message = dataStr
      }
      throw new ApiError(status, message)
    }
    if (eventName === 'result') {
      result = JSON.parse(dataStr) as T
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break

      buffer = (buffer + decoder.decode(value, { stream: true })).replace(/\r\n/g, '\n')
      let boundaryIndex = buffer.indexOf('\n\n')
      while (boundaryIndex !== -1) {
        const frame = buffer.slice(0, boundaryIndex)
        buffer = buffer.slice(boundaryIndex + 2)
        handleFrame(frame)
        boundaryIndex = buffer.indexOf('\n\n')
      }
    }

    buffer = (buffer + decoder.decode()).replace(/\r\n/g, '\n')
    if (buffer.trim()) {
      for (const frame of buffer.split('\n\n')) {
        handleFrame(frame)
      }
    }
  } finally {
    reader.releaseLock()
  }

  if (result === undefined) {
    throw new ApiError(502, 'AI stream ended unexpectedly.')
  }
  return result
}

export const aiApi = {
  getStatus: () => apiRequest<AiStatusResponse>('/api/ai/status'),

  parseCv: (payload: ParseCvAiPayload, onProgress?: (progress: AiStreamProgress) => void) =>
    apiSseRequest<ParseCvAiResponse>('/api/ai/parse-cv/stream', payload, onProgress),

  translateDoc: (payload: TranslateDocPayload, onProgress?: (progress: AiStreamProgress) => void) =>
    apiSseRequest<TranslateDocResponse>('/api/ai/translate-doc/stream', payload, onProgress),

  buildPage: (payload: BuildPagePayload, onProgress?: (progress: AiStreamProgress) => void) =>
    apiSseRequest<BuildPageResponse>('/api/ai/build-page/stream', payload, onProgress),
}
