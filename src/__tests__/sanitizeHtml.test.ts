import { describe, expect, it } from 'vitest'
import { sanitizeRichHtml } from '@/utils/sanitizeHtml'

describe('sanitizeRichHtml', () => {
  it('strips dangerous tags, event handlers, and javascript/data URLs', () => {
    const dirty = `
      <p onclick="alert(1)">Hello <script>alert(2)</script><iframe></iframe></p>
      <svg onload="alert(3)"><circle /></svg>
      <a href="javascript:alert(4)">bad</a>
      <a href="data:text/html,<script>alert(5)</script>">bad2</a>
    `
    const clean = sanitizeRichHtml(dirty)
    expect(clean).not.toContain('<script')
    expect(clean).not.toContain('<iframe')
    expect(clean).not.toContain('<svg')
    expect(clean).not.toContain('onclick')
    expect(clean).not.toContain('onload')
    expect(clean).not.toContain('javascript:')
    expect(clean).not.toContain('data:text/html')
    expect(clean).toContain('<p>Hello </p>')
  })

  it('preserves safe tags, safe inline colors, and strips unsafe CSS declarations', () => {
    const html = `
      <p style="color: #1d4ed8; background-color: rgb(255, 255, 255); position: fixed; background-image: url(https://evil.test)">
        <strong>Bold</strong> and <em>Italic</em>
      </p>
      <ul><li>Item 1</li></ul>
    `
    const clean = sanitizeRichHtml(html)
    expect(clean).toContain('color: #1d4ed8')
    expect(clean).toContain('background-color: rgb(255, 255, 255)')
    expect(clean).not.toContain('position:')
    expect(clean).not.toContain('background-image')
    expect(clean).toContain('<strong>Bold</strong>')
    expect(clean).toContain('<em>Italic</em>')
    expect(clean).toContain('<ul><li>Item 1</li></ul>')
  })

  it('enforces rel=noopener noreferrer for _blank links and filters class/data-color', () => {
    const html = `
      <a href="https://example.com" target="_blank" class="inline-tag evil-class" data-color="emerald">Link</a>
      <span class="evil-only" data-color="evil-color">Span</span>
    `
    const clean = sanitizeRichHtml(html)
    expect(clean).toContain('href="https://example.com"')
    expect(clean).toContain('target="_blank"')
    expect(clean).toContain('rel="noopener noreferrer"')
    expect(clean).toContain('class="inline-tag"')
    expect(clean).not.toContain('evil-class')
    expect(clean).toContain('data-color="emerald"')
    expect(clean).not.toContain('evil-only')
    expect(clean).not.toContain('evil-color')
  })
})
