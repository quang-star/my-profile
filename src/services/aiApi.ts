import { apiRequest } from '@/services/api'
import type { AiStatusResponse, PageTheme } from '@/types/saas'
import type { JSONContent } from '@tiptap/core'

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

export const aiApi = {
  getStatus: () => apiRequest<AiStatusResponse>('/api/ai/status'),

  parseCv: (payload: ParseCvAiPayload) =>
    apiRequest<ParseCvAiResponse>('/api/ai/parse-cv', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  translateDoc: (payload: TranslateDocPayload) =>
    apiRequest<TranslateDocResponse>('/api/ai/translate-doc', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  buildPage: (payload: BuildPagePayload) =>
    apiRequest<BuildPageResponse>('/api/ai/build-page', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
}
