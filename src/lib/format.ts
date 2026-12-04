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

/** Escape text for insertion into generated HTML (report, export README). */
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}
