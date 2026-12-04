/**
 * Share links: the whole plan fits in one `?plan=` URL parameter.
 *
 * Decoding is deliberately defensive: a malformed, truncated or hostile
 * parameter returns null and the planner falls back to its defaults instead
 * of crashing to a blank page. (A past review found exactly
 * that crash; this planner is built not to repeat it.)
 */
import type { CustomNode, PlanNode } from '../engine/sizing.ts'

export interface SharedPlan {
  apps: string[]
  bandId: string
  budgetNgn: number
  customNodes?: CustomNode[]
  customPriceNgn?: number | null
  darkMode?: boolean
  domain: string
  infra: string[]
  lanCidr: string
  lbIp: string
  mediaTi: number
  monitoringOn: boolean
  nasIp: string
  nasPath: string
  nodePrices?: Record<string, number>
  nodes: PlanNode[]
  replicaCount: number
  retentionDays: number
  tierId: string
  upsId?: string
}

const PARAM = 'plan'

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function fromBase64Url(encoded: string): string | null {
  try {
    const padded = encoded.replaceAll('-', '+').replaceAll('_', '/')
    const binary = atob(padded)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return new TextDecoder().decode(bytes)
  } catch {
    return null
  }
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string')
}

function isPlanNodeArray(value: unknown): value is PlanNode[] {
  if (!Array.isArray(value)) return false
  return value.every(
    (v) =>
      typeof v === 'object' &&
      v !== null &&
      typeof (v as PlanNode).nodeId === 'string' &&
      typeof (v as PlanNode).qty === 'number' &&
      Number.isFinite((v as PlanNode).qty) &&
      typeof (v as PlanNode).role === 'string',
  )
}

function isNodePriceMap(value: unknown): value is Record<string, number> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  return Object.values(value as Record<string, unknown>).every(
    (v) => typeof v === 'number' && Number.isFinite(v),
  )
}

/** Validate a decoded object loosely: right shapes, sane numbers, nothing else trusted. */
export function parseSharedPlan(text: string | null): SharedPlan | null {
  if (!text) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const p = parsed as Record<string, unknown>
  if (
    !isPlanNodeArray(p.nodes) ||
    !isStringArray(p.apps) ||
    !isStringArray(p.infra) ||
    typeof p.tierId !== 'string' ||
    typeof p.bandId !== 'string' ||
    typeof p.domain !== 'string' ||
    typeof p.lanCidr !== 'string' ||
    typeof p.nasIp !== 'string' ||
    typeof p.nasPath !== 'string' ||
    typeof p.lbIp !== 'string' ||
    typeof p.budgetNgn !== 'number' ||
    typeof p.mediaTi !== 'number' ||
    typeof p.replicaCount !== 'number' ||
    typeof p.retentionDays !== 'number' ||
    typeof p.monitoringOn !== 'boolean' ||
    !Number.isFinite(p.budgetNgn) ||
    !Number.isFinite(p.mediaTi) ||
    !Number.isFinite(p.replicaCount) ||
    !Number.isFinite(p.retentionDays) ||
    (p.nodePrices !== undefined && !isNodePriceMap(p.nodePrices)) ||
    (p.customPriceNgn !== undefined &&
      p.customPriceNgn !== null &&
      (typeof p.customPriceNgn !== 'number' || !Number.isFinite(p.customPriceNgn))) ||
    (p.customNodes !== undefined && !Array.isArray(p.customNodes)) ||
    (p.upsId !== undefined && typeof p.upsId !== 'string') ||
    (p.darkMode !== undefined && typeof p.darkMode !== 'boolean')
  ) {
    return null
  }
  return parsed as SharedPlan
}

export function encodePlan(plan: SharedPlan): string {
  return toBase64Url(JSON.stringify(plan))
}

export function decodePlan(encoded: string | null): SharedPlan | null {
  if (!encoded) return null
  const text = fromBase64Url(encoded)
  if (text === null) return null
  return parseSharedPlan(text)
}

/** Read `?plan=` from a URL string (works without a browser). */
export function planFromUrl(url: string): SharedPlan | null {
  try {
    const params = new URL(url).searchParams
    return decodePlan(params.get(PARAM))
  } catch {
    return null
  }
}

export function planToUrl(baseUrl: string, plan: SharedPlan): string {
  const url = new URL(baseUrl)
  url.searchParams.set(PARAM, encodePlan(plan))
  return url.toString()
}
