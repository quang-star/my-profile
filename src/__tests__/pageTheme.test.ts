import { describe, expect, it } from 'vitest'
import {
  buildPageThemeStyle,
  buildSheetStyle,
  deriveAccentTints,
  isDarkColor,
  mixHex,
  normalizeHex,
  resolvePageWidthPx,
} from '@/utils/pageTheme'

describe('pageTheme utilities', () => {
  it('normalizes hex, 8-digit hex with alpha, rgb/rgba, and rejects transparent/invalid', () => {
    expect(normalizeHex('#abc')).toBe('#aabbcc')
    expect(normalizeHex('#1D4ED8')).toBe('#1d4ed8')
    expect(normalizeHex('#1d4ed8ff')).toBe('#1d4ed8')
    expect(normalizeHex('#1d4ed800')).toBeNull()
    expect(normalizeHex('rgb(15, 23, 42)')).toBe('#0f172a')
    expect(normalizeHex('rgba(15, 23, 42, 0.05)')).toBeNull()
    expect(normalizeHex('rgba(15, 23, 42, 0.8)')).toBe('#0f172a')
    expect(normalizeHex('transparent')).toBeNull()
    expect(normalizeHex('not-a-color')).toBeNull()
  })

  it('mixes colors, detects dark luminance, and derives accent tints', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080')
    expect(isDarkColor('#0f172a')).toBe(true)
    expect(isDarkColor('#ffffff')).toBe(false)

    const tints = deriveAccentTints('#1d4ed8')
    expect(tints.primary).toBe('#1d4ed8')
    expect(tints.darkText).toMatch(/^#[0-9a-f]{6}$/)
    expect(tints.softBg).toMatch(/^#[0-9a-f]{6}$/)
    expect(tints.softBorder).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('resolves page widths and builds page/sheet styles correctly', () => {
    expect(resolvePageWidthPx({ pageLayout: 'a4' })).toBe(794)
    expect(resolvePageWidthPx({ pageLayout: 'web' })).toBe(960)
    expect(resolvePageWidthPx({ pageLayout: 'wide' })).toBe(1140)
    expect(resolvePageWidthPx({ pageLayout: 'custom', customWidthPx: 200 })).toBe(480)
    expect(resolvePageWidthPx({ pageLayout: 'custom', customWidthPx: 3000 })).toBe(1600)

    const pageStyle = buildPageThemeStyle({
      primaryColor: '#00b14f',
      bgColor: '#0f172a',
      fontFamily: 'be-vietnam',
    })
    expect(pageStyle.backgroundColor).toBe('#0f172a')
    expect(pageStyle.color).toBe('#f4f4f5')
    expect(pageStyle['--cv-primary']).toBe('#00b14f')
    expect(pageStyle.fontFamily).toContain('Be Vietnam Pro')

    const paperSheet = buildSheetStyle({ sheetMode: 'paper', paperBgColor: '#ffffff', pageLayout: 'a4' })
    expect(paperSheet.backgroundColor).toBe('#ffffff')
    expect(paperSheet.maxWidth).toBe('794px')
    expect(paperSheet.borderRadius).toBe('16px')

    const transparentSheet = buildSheetStyle({ sheetMode: 'transparent', bgColor: '#0f172a' })
    expect(transparentSheet.backgroundColor).toBe('transparent')
    expect(transparentSheet.border).toBe('none')
    expect(transparentSheet.boxShadow).toBe('none')
    expect(transparentSheet.color).toBe('#f4f4f5')
  })
})
