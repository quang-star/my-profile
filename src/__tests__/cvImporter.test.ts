import { describe, expect, it } from 'vitest'
import { classifySectionKind, extractContactLinks, inferFontFromName } from '@/utils/cvImporter'

describe('cvImporter utilities', () => {
  it('classifies Vietnamese and English section headings', () => {
    expect(classifySectionKind('Kinh nghiệm làm việc')).toBe('experience')
    expect(classifySectionKind('Work Experience')).toBe('experience')
    expect(classifySectionKind('Học vấn')).toBe('education')
    expect(classifySectionKind('Education')).toBe('education')
    expect(classifySectionKind('Kỹ năng chuyên môn')).toBe('skills')
    expect(classifySectionKind('Kỹ năng')).toBe('skills')
    expect(classifySectionKind('Technical Skills')).toBe('skills')
    expect(classifySectionKind('Dự án nổi bật')).toBe('projects')
    expect(classifySectionKind('Key Projects')).toBe('projects')
    expect(classifySectionKind('Mục tiêu nghề nghiệp')).toBe('summary')
    expect(classifySectionKind('Mục tiêu')).toBe('summary')
    expect(classifySectionKind('Thông tin liên hệ')).toBe('contact')
    expect(classifySectionKind('Liên hệ')).toBe('contact')
    expect(classifySectionKind('Contact Information')).toBe('contact')
    expect(classifySectionKind('Chứng chỉ')).toBe('certificates')
    expect(classifySectionKind('Sở thích')).toBe('certificates')
    expect(classifySectionKind('Certifications')).toBe('certificates')
    expect(classifySectionKind('Random Custom Heading')).toBe('generic')
  })

  it('extracts emails, GitHub/LinkedIn/web URLs, and Vietnamese phone numbers', () => {
    const text = 'Contact: dev@example.com | +84 912 345 678 | https://github.com/quang | https://linkedin.com/in/quang'
    const links = extractContactLinks(text)
    expect(links.some((l) => l.href === 'mailto:dev@example.com' && l.icon === 'mail')).toBe(true)
    expect(links.some((l) => l.href === 'tel:+84912345678' && l.icon === 'phone')).toBe(true)
    expect(links.some((l) => l.href === 'https://github.com/quang' && l.icon === 'github')).toBe(true)
    expect(links.some((l) => l.href === 'https://linkedin.com/in/quang' && l.icon === 'linkedin')).toBe(true)
  })

  it('infers supported font families from CSS font-family names', () => {
    expect(inferFontFromName('"Be Vietnam Pro", sans-serif')).toBe('be-vietnam')
    expect(inferFontFromName('Roboto, Arial')).toBe('roboto')
    expect(inferFontFromName('Times New Roman, serif')).toBe('times')
    expect(inferFontFromName('JetBrains Mono, monospace')).toBe('jetbrains')
    expect(inferFontFromName('Georgia, serif')).toBe('lora')
    expect(inferFontFromName('Inter, sans-serif')).toBe('inter')
    expect(inferFontFromName('UnknownFont')).toBeUndefined()
  })
})
