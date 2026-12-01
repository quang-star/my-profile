import { afterEach, describe, expect, it, vi } from 'vitest'
import { aiApi, type AiStreamProgress } from '@/services/aiApi'
import { ApiError } from '@/services/api'

function createChunkedSseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
  })
}

describe('aiApi SSE streaming client', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('handles multi-chunk SSE with progress, ping, and CRLF split across chunks', async () => {
    const resultPayload = {
      theme: { pageLayout: 'a4' },
      doc: { type: 'doc', content: [] },
      notes: [],
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createChunkedSseResponse([
        'event: progress\r\ndata: {"stage":"started","chars":0}\r',
        '\n\r\nevent: ping\r\ndata: {"ts":123}\r\n\r\n',
        'event: progress\r\ndata: {"stage":"streaming","chars":240}\r\n\r\n',
        `event: result\r\ndata: ${JSON.stringify(resultPayload)}\r\n\r\n`,
      ]),
    )

    const progressUpdates: AiStreamProgress[] = []
    const res = await aiApi.parseCv(
      { sourceType: 'html', fileName: 'cv.html', rawText: '<p>Test</p>' },
      (p) => progressUpdates.push(p),
    )

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(res).toEqual(resultPayload)
    expect(progressUpdates).toEqual([
      { stage: 'started', chars: 0 },
      { stage: 'streaming', chars: 240 },
    ])
  })

  it('throws ApiError when SSE emits event: error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createChunkedSseResponse([
        'event: progress\ndata: {"stage":"started","chars":0}\n\n',
        'event: error\ndata: {"status":502,"error":"AI Router trả về phản hồi rỗng (0 ký tự)"}\n\n',
      ]),
    )

    const promise = aiApi.parseCv({ sourceType: 'pdf', rawText: 'CV' })
    await expect(promise).rejects.toBeInstanceOf(ApiError)
    await expect(promise).rejects.toMatchObject({
      status: 502,
      message: 'AI Router trả về phản hồi rỗng (0 ký tự)',
    })
  })

  it('throws ApiError when SSE stream ends without result or error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      createChunkedSseResponse([
        'event: progress\ndata: {"stage":"started","chars":0}\n\n',
        'event: ping\ndata: {"ts":1}\n\n',
      ]),
    )

    const promise = aiApi.buildPage({ prompt: 'Hi', language: 'vi' })
    await expect(promise).rejects.toBeInstanceOf(ApiError)
    await expect(promise).rejects.toMatchObject({
      status: 502,
      message: 'AI stream ended unexpectedly.',
    })
  })

  it('throws ApiError with JSON error message on non-OK HTTP status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    const promise = aiApi.translateDoc({
      doc: { type: 'doc', content: [] },
      targetLocale: 'en',
    })
    await expect(promise).rejects.toBeInstanceOf(ApiError)
    await expect(promise).rejects.toMatchObject({
      status: 429,
      message: 'Rate limit exceeded',
    })
  })
})
