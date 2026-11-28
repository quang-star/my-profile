export function getInitials(name?: string | null, fallback?: string | null): string {
  const source = (name || fallback || '').trim()
  if (!source) return '?'
  const parts = source.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    const first = Array.from(parts[0]!)[0] ?? ''
    const last = Array.from(parts[parts.length - 1]!)[0] ?? ''
    return `${first}${last}`.toLocaleUpperCase('vi-VN')
  }
  return Array.from(parts[0]!).slice(0, 2).join('').toLocaleUpperCase('vi-VN')
}
