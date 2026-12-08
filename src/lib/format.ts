/** Small formatting helpers — pure, no DOM. */

export function formatNgn(n: number): string {
  return `₦${Math.round(n).toLocaleString('en-NG')}`
}

export function formatGiB(gi: number): string {
  if (gi >= 1024) return `${(gi / 1024).toFixed(gi % 1024 === 0 ? 0 : 1)} Ti`
  return `${Math.round(gi)} Gi`
}

export function formatCores(millicores: number): string {
  return `${(millicores / 1000).toFixed(2).replace(/\.?0+$/, '')} cores`
}

export function formatMiB(mi: number): string {
  if (mi >= 1024) return `${(mi / 1024).toFixed(mi % 1024 === 0 ? 0 : 1)} Gi`
  return `${Math.round(mi)} Mi`
}

/** Parse a strict YYYY-MM-DD date; null when the shape is wrong or the
 * calendar date does not exist. Plain `new Date()` silently rolls
 * impossible dates over (2026-02-30 becomes 2 Mar 2026), so the
 * components are checked back against the input. */
function parseIsoDate(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!match) return null
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  if (m < 1 || m > 12 || d < 1 || d > 31) return null
  const probe = new Date(Date.UTC(y, m - 1, d))
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) {
    return null
  }
  return { y, m, d }
}

/** Whole calendar days from an ISO date (YYYY-MM-DD) to today. Null
 * when the date does not parse, does not exist, or is in the future.
 * Calendar days, not 24-hour periods: UTC midnights of the two LOCAL
 * calendar dates are compared, so DST days and timezone offsets cannot
 * shift the count by one. */
export function daysSinceIso(iso: string): number | null {
  const parsed = parseIsoDate(iso)
  if (!parsed) return null
  const now = new Date()
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const thenUtc = Date.UTC(parsed.y, parsed.m - 1, parsed.d)
  const days = Math.floor((todayUtc - thenUtc) / 86400000)
  return days < 0 ? null : days
}

/** An ISO date (YYYY-MM-DD) as "4 Dec 2026"; the input back when it
 * does not parse or does not exist. */
export function formatIsoDate(iso: string): string {
  const parsed = parseIsoDate(iso)
  if (!parsed) return iso
  const d = new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d))
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** Escape text for insertion into generated HTML (report, export README). */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
