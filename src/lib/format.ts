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

/** Whole days from an ISO date (YYYY-MM-DD) to today. Null when the
 * date does not parse or is in the future. */
export function daysSinceIso(iso: string): number | null {
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return null
  const days = Math.floor((Date.now() - d.getTime()) / 86400000)
  return days < 0 ? null : days
}

/** An ISO date (YYYY-MM-DD) as "4 Dec 2026"; the input back when it
 * does not parse. */
export function formatIsoDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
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
