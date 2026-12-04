/**
 * Planner state: one object for the whole UI, plus tier presets and the
 * share-link round-trip. No DOM, no React — the App owns rendering.
 */
import type {
  AppTotals,
  Arch,
  CustomNode,
  InfraTotals,
  MonthlyPower,
  NodeTotals,
  NodeType,
  PlanNode,
  PlanValidation,
  TierPreset,
} from '../engine/sizing.ts'
import {
  averageWatts,
  monthlyPower,
  sumApps,
  sumInfra,
  sumNodes,
  switchSize,
  validatePlan,
} from '../engine/sizing.ts'
import type { SharedPlan } from './share.ts'

export interface PlanState {
  apps: string[]
  bandId: string
  budgetNgn: number
  customNodes: CustomNode[]
  customPriceNgn: number | null
  darkMode: boolean
  domain: string
  infra: string[]
  lanCidr: string
  lbIp: string
  mediaTi: number
  monitoringOn: boolean
  nasIp: string
  nasPath: string
  nodePrices: Record<string, number>
  nodes: PlanNode[]
  replicaCount: number
  retentionDays: number
  tierId: string
  upsId: string
}

// --------------------------------------------------------- custom nodes ---

/** A plan holds at most this many user-defined servers (share links stay short). */
export const MAX_CUSTOM_NODES = 4

const CUSTOM_ID_RE = /^custom:[0-9a-f]{8}$/

/** Ranges for user-supplied server numbers (plan §3.1). */
export const CUSTOM_NODE_LIMITS = {
  bootDiskGi: [0, 65536],
  extrasNgn: [0, 100_000_000],
  longhornDiskGi: [0, 65536],
  nameLength: 60,
  notesLength: 200,
  priceNgn: [0, 100_000_000],
  ramGi: [1, 2048],
  vcpu: [1, 128],
  wattsIdle: [1, 2000],
  wattsLoad: [1, 2000],
} as const

/** A fresh id for a user-defined server: `custom:<8 hex>`, stable across edits. */
export function newCustomNodeId(): string {
  return `custom:${Math.floor(Math.random() * 0xffffffff)
    .toString(16)
    .padStart(8, '0')}`
}

/**
 * Clamp a per-plan Longhorn disk override into the §3.1 range; unusable
 * values drop the override (the node's own disk size applies instead).
 * The override travels in PlanNode, outside the node definition, so it
 * needs its own clamp — a hand-crafted link must not fabricate storage.
 */
export function clampLonghornDiskGi(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.max(0, Math.min(65536, Math.round(value)))
}

/**
 * Validate + clamp an unknown value into a CustomNode, or null when it is
 * not a usable server definition (bad id/arch, no name, non-numeric core
 * fields). Numbers outside the ranges are clamped, never trusted raw — a
 * hand-crafted share link cannot smuggle in a 1e9-core server.
 */
export function sanitizeCustomNode(value: unknown): CustomNode | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  if (typeof v.id !== 'string' || !CUSTOM_ID_RE.test(v.id)) return null
  if (v.arch !== 'x86_64' && v.arch !== 'arm64') return null
  if (typeof v.name !== 'string' || v.name.trim().length === 0) return null
  const num = (key: string): number | null =>
    typeof v[key] === 'number' && Number.isFinite(v[key]) ? v[key] : null
  const clamp = (n: number, [min, max]: readonly [number, number]): number =>
    Math.max(min, Math.min(max, Math.round(n)))
  const vcpu = num('vcpu')
  const ramGi = num('ramGi')
  const wattsIdle = num('wattsIdle')
  const wattsLoad = num('wattsLoad')
  if (vcpu === null || ramGi === null || wattsIdle === null || wattsLoad === null) return null
  const idle = clamp(wattsIdle, CUSTOM_NODE_LIMITS.wattsIdle)
  return {
    arch: v.arch,
    bootDiskGi: clamp(num('bootDiskGi') ?? 0, CUSTOM_NODE_LIMITS.bootDiskGi),
    extrasNgn: clamp(num('extrasNgn') ?? 0, CUSTOM_NODE_LIMITS.extrasNgn),
    id: v.id,
    longhornDiskGi: clamp(num('longhornDiskGi') ?? 0, CUSTOM_NODE_LIMITS.longhornDiskGi),
    name: v.name.trim().slice(0, CUSTOM_NODE_LIMITS.nameLength),
    notes:
      typeof v.notes === 'string'
        ? v.notes.trim().slice(0, CUSTOM_NODE_LIMITS.notesLength)
        : '',
    priceNgn: clamp(num('priceNgn') ?? 0, CUSTOM_NODE_LIMITS.priceNgn),
    ramGi: clamp(ramGi, CUSTOM_NODE_LIMITS.ramGi),
    vcpu: clamp(vcpu, CUSTOM_NODE_LIMITS.vcpu),
    wattsIdle: idle,
    // Load below idle is nonsense (the UI prints an idle–load range), so the
    // floor is the idle figure.
    wattsLoad: Math.max(idle, clamp(wattsLoad, CUSTOM_NODE_LIMITS.wattsLoad)),
  }
}

/**
 * A user-defined server is a NodeType: same fields, price range collapsed
 * to the entered price, no guessed noise, source says where it came from.
 */
export function customNodeToNodeType(node: CustomNode): NodeType {
  return {
    arch: node.arch,
    bootDiskGi: node.bootDiskGi,
    extrasNgn: node.extrasNgn,
    id: node.id,
    longhornDiskGi: node.longhornDiskGi,
    name: node.name,
    noise: 0,
    notes: node.notes,
    priceHighNgn: node.priceNgn,
    priceLowNgn: node.priceNgn,
    priceNgn: node.priceNgn,
    ramGi: node.ramGi,
    source: 'You entered this',
    vcpu: node.vcpu,
    wattsIdle: node.wattsIdle,
    wattsLoad: node.wattsLoad,
  }
}

export interface CustomNodePreset {
  arch: Arch
  bootDiskGi: number
  extrasNgn: number
  id: string
  longhornDiskGi: number
  name: string
  priceNgn: number
  ramGi: number
  vcpu: number
  wattsIdle: number
  wattsLoad: number
}

/**
 * Generic starting shapes for the "Add your own server" form. Every field
 * stays editable after applying one; price 0 means "already owned".
 */
export const CUSTOM_NODE_PRESETS: CustomNodePreset[] = [
  {
    arch: 'x86_64',
    bootDiskGi: 250,
    extrasNgn: 0,
    id: 'tower',
    longhornDiskGi: 1000,
    name: 'Tower workstation',
    priceNgn: 0,
    ramGi: 32,
    vcpu: 8,
    wattsIdle: 45,
    wattsLoad: 180,
  },
  {
    arch: 'x86_64',
    bootDiskGi: 250,
    extrasNgn: 0,
    id: 'rack-2u',
    longhornDiskGi: 2000,
    name: '2U rack server',
    priceNgn: 0,
    ramGi: 64,
    vcpu: 16,
    wattsIdle: 80,
    wattsLoad: 300,
  },
  {
    arch: 'x86_64',
    bootDiskGi: 250,
    extrasNgn: 0,
    id: 'mini-other',
    longhornDiskGi: 500,
    name: 'Mini PC (other)',
    priceNgn: 0,
    ramGi: 16,
    vcpu: 4,
    wattsIdle: 8,
    wattsLoad: 25,
  },
  {
    arch: 'arm64',
    bootDiskGi: 32,
    extrasNgn: 0,
    id: 'arm-board',
    longhornDiskGi: 0,
    name: 'ARM board (other)',
    priceNgn: 0,
    ramGi: 4,
    vcpu: 4,
    wattsIdle: 3,
    wattsLoad: 8,
  },
]

export interface UpsOption {
  batteryWh: number
  maxWatts: number
  name: string
  priceNgn: number
  source: string
  va: number
}

/** UPS options with Dec 2026 Nigerian prices (see src/data/prices.json). */
export const UPS_OPTIONS: UpsOption[] = [
  {
    batteryWh: 84,
    maxWatts: 375,
    name: 'Blue Gate 650 VA',
    priceNgn: 63000,
    source: 'Jumia Nigeria, Dec 2026 (₦62,990)',
    va: 650,
  },
  {
    batteryWh: 84,
    maxWatts: 375,
    name: 'APC Easy UPS 650 VA',
    priceNgn: 97000,
    source: 'Jumia Nigeria, Dec 2026 (₦96,990)',
    va: 650,
  },
  {
    batteryWh: 168,
    maxWatts: 900,
    name: 'Blue Gate 1500 VA',
    priceNgn: 133475,
    source: 'Jumia Nigeria, Dec 2026 (₦133,475)',
    va: 1500,
  },
]

/** The default plan: Trio — the smallest honest highly-available lab. */
export function defaultState(tiers: TierPreset[], defaultInfra: string[] = []): PlanState {
  const trio = tiers.find((t) => t.id === 'trio') ?? tiers[0]
  return {
    apps: [...trio.apps],
    bandId: 'A',
    budgetNgn: 2_000_000,
    customNodes: [],
    customPriceNgn: null,
    darkMode: false,
    domain: 'home.example',
    infra: [...defaultInfra],
    lanCidr: '192.168.1.0/24',
    lbIp: '192.168.1.10',
    mediaTi: 4,
    monitoringOn: true,
    nasIp: '192.168.1.2',
    nasPath: '/mnt/tank/media',
    nodePrices: {},
    nodes: trio.nodes.map((n) => ({ ...n })),
    replicaCount: trio.defaultReplica,
    retentionDays: 90,
    tierId: trio.id,
    upsId: 'Blue Gate 650 VA',
  }
}

/** Apply a tier preset: nodes + apps + replica count, nothing else. */
export function applyTier(
  tierId: string,
  tiers: TierPreset[],
): { apps: string[]; nodes: PlanNode[]; replicaCount: number } | null {
  const tier = tiers.find((t) => t.id === tierId)
  if (!tier) return null
  return {
    apps: [...tier.apps],
    nodes: tier.nodes.map((n) => ({ ...n })),
    replicaCount: tier.defaultReplica,
  }
}

export function stateToShared(state: PlanState): SharedPlan {
  return {
    apps: state.apps,
    bandId: state.bandId,
    budgetNgn: state.budgetNgn,
    customNodes: state.customNodes,
    customPriceNgn: state.customPriceNgn,
    darkMode: state.darkMode,
    domain: state.domain,
    infra: state.infra,
    lanCidr: state.lanCidr,
    lbIp: state.lbIp,
    mediaTi: state.mediaTi,
    monitoringOn: state.monitoringOn,
    nasIp: state.nasIp,
    nasPath: state.nasPath,
    nodePrices: state.nodePrices,
    nodes: state.nodes,
    replicaCount: state.replicaCount,
    retentionDays: state.retentionDays,
    tierId: state.tierId,
    upsId: state.upsId,
  }
}

/**
 * Build state from a shared plan, dropping anything the catalogues do not
 * know (an old link may name an app that no longer exists). Unknown node
 * types, apps and infra ids are silently dropped; the numbers then follow
 * from what is left. Numbers are clamped to the ranges the UI itself allows,
 * so a hand-crafted link cannot smuggle in a 1e9-node plan: qty is an
 * integer 1–12, budget 0–₦100m, media 0–40 Ti, retention 7–3650 days,
 * replicas 1–3, roles are the known enum, and lists are de-duplicated.
 */
export function stateFromShared(
  shared: SharedPlan,
  tiers: TierPreset[],
  knownNodeIds: string[],
  knownAppIds: string[],
  knownInfraIds: string[],
  knownBandIds: string[] = [],
): PlanState {
  const base = defaultState(tiers)
  const tier = tiers.find((t) => t.id === shared.tierId)
  const clampInt = (value: number, min: number, max: number): number =>
    Math.max(min, Math.min(max, Math.round(value)))
  const dedupe = (ids: string[]): string[] => [...new Set(ids)]
  // User-defined servers travel in the link itself. Each one is sanitized
  // and a single bad entry is dropped, not fatal; the cap keeps links short.
  // Old links have no field at all and load with an empty list.
  const customNodes: CustomNode[] = []
  const customIds = new Set<string>()
  for (const raw of shared.customNodes ?? []) {
    if (customNodes.length >= MAX_CUSTOM_NODES) break
    const node = sanitizeCustomNode(raw)
    if (node && !customIds.has(node.id)) {
      customIds.add(node.id)
      customNodes.push(node)
    }
  }
  const nodes = dedupe(shared.nodes.map((n) => n.nodeId))
    .map((nodeId) => {
      const entry = shared.nodes.find((n) => n.nodeId === nodeId)!
      const role: PlanNode['role'] =
        entry.role === 'control' || entry.role === 'worker' || entry.role === 'both'
          ? entry.role
          : 'both'
      return {
        longhornDiskGi: clampLonghornDiskGi(entry.longhornDiskGi),
        nodeId,
        qty: clampInt(entry.qty, 1, 12),
        role,
      }
    })
    .filter((n) => knownNodeIds.includes(n.nodeId) || customIds.has(n.nodeId))
  const nodePrices: Record<string, number> = {}
  for (const [id, price] of Object.entries(shared.nodePrices ?? {})) {
    if (knownNodeIds.includes(id) && Number.isFinite(price) && price > 0) {
      // Same ceiling as the budget: a hostile link must not smuggle in a
      // ₦1e15 node price and inflate hardware cost against it.
      nodePrices[id] = Math.max(0, Math.min(100_000_000, Math.round(price)))
    }
  }
  const upsId =
    typeof shared.upsId === 'string' && UPS_OPTIONS.some((u) => u.name === shared.upsId)
      ? shared.upsId
      : ''
  return {
    ...base,
    apps: dedupe(shared.apps).filter((id) => knownAppIds.includes(id)),
    bandId:
      knownBandIds.length > 0 && !knownBandIds.includes(shared.bandId) ? 'A' : shared.bandId,
    budgetNgn: clampInt(shared.budgetNgn, 0, 100_000_000),
    customNodes,
    customPriceNgn:
      shared.customPriceNgn === null || shared.customPriceNgn === undefined
        ? null
        : Number.isFinite(shared.customPriceNgn) && shared.customPriceNgn > 0
          ? shared.customPriceNgn
          : null,
    darkMode: shared.darkMode === true,
    domain: shared.domain,
    infra: dedupe(shared.infra).filter((id) => knownInfraIds.includes(id)),
    lanCidr: shared.lanCidr,
    lbIp: shared.lbIp,
    mediaTi: clampInt(shared.mediaTi, 0, 40),
    monitoringOn: shared.monitoringOn,
    nasIp: shared.nasIp,
    nasPath: shared.nasPath,
    nodePrices,
    nodes,
    replicaCount: clampInt(shared.replicaCount, 1, 3),
    retentionDays: clampInt(shared.retentionDays, 7, 3650),
    tierId: tier ? tier.id : 'custom',
    upsId,
  }
}

// ------------------------------------------------------------ computation ---

/** Switch prices with Dec 2026 Nigerian listings (see src/data/prices.json).
 * Only the 8-port size is priced — larger switches are not in the table, so
 * the planner says so instead of inventing a price. */
export const SWITCH_PRICES_NGN: Record<number, number> = {
  8: 35000,
}

export interface ComputedPlan {
  accessoriesNgn: number
  appTotals: AppTotals
  avgWatts: number
  effectivePrice: number
  hardwareCostNgn: number
  infraTotals: InfraTotals
  monthly: MonthlyPower
  nodeTotals: NodeTotals
  switchPriceNgn: number | null
  validation: PlanValidation
}

export interface Catalogue {
  apps: import('../engine/sizing.ts').AppSpec[]
  bandPrice: number
  infra: import('../engine/sizing.ts').InfraApp[]
  nodes: NodeType[]
}

/** One call that turns state + catalogues into every number the UI shows. */
export function computePlan(state: PlanState, catalogue: Catalogue): ComputedPlan {
  // The effective catalogue is the fixed catalogue (with price overrides)
  // plus the user's own servers as plain node types — the engine never
  // knows the difference, so totals, validation and the export all follow.
  const effectiveNodes = [
    ...catalogue.nodes.map((n) => {
      const override = state.nodePrices[n.id]
      return override !== undefined ? { ...n, priceNgn: override } : n
    }),
    ...state.customNodes.map(customNodeToNodeType),
  ]
  const nodeTotals = sumNodes(state.nodes, effectiveNodes)
  const appTotals = sumApps(state.apps, catalogue.apps, state.retentionDays)
  const infraTotals = sumInfra(state.infra, nodeTotals.count, catalogue.infra)
  const avgWatts = averageWatts(nodeTotals.idleW, nodeTotals.loadW)
  const effectivePrice = state.customPriceNgn ?? catalogue.bandPrice
  const monthly = monthlyPower(avgWatts, effectivePrice)
  const minNodeRamGi = state.nodes
    .filter((entry) => entry.qty > 0)
    .map((entry) => effectiveNodes.find((n) => n.id === entry.nodeId)?.ramGi ?? Infinity)
    .reduce((min, ram) => Math.min(min, ram), Infinity)
  const selectedAppDeps = state.apps
    .map((id) => catalogue.apps.find((a) => a.id === id))
    .filter((a): a is NonNullable<typeof a> => a !== undefined)
    .map((a) => ({ deps: a.deps ?? [], id: a.id, name: a.name }))
  const validation = validatePlan({
    apps: appTotals,
    budgetNgn: state.budgetNgn,
    controlNodes: nodeTotals.controlNodes,
    hardwareCostNgn: nodeTotals.costNgn,
    infra: infraTotals,
    mediaTiGi: state.mediaTi * 1024,
    minNodeRamGi: Number.isFinite(minNodeRamGi) ? minNodeRamGi : undefined,
    monitoringOn: state.monitoringOn,
    nodeRamGi: nodeTotals.ramGi,
    nodeTotals,
    replicaCount: state.replicaCount,
    selectedAppDeps,
    totalNodes: nodeTotals.count,
  })
  // Accessories for the total cost of ownership: the chosen UPS plus the
  // recommended switch where it is priced. The hardware figure itself stays
  // nodes-only (that is what the budget bar measures); TCO adds these on.
  const ups = UPS_OPTIONS.find((u) => u.name === state.upsId)
  const switchPriceNgn = SWITCH_PRICES_NGN[switchSize(nodeTotals.count).recommended] ?? null
  const accessoriesNgn = (ups?.priceNgn ?? 0) + (switchPriceNgn ?? 0)
  return {
    accessoriesNgn,
    appTotals,
    avgWatts,
    effectivePrice,
    hardwareCostNgn: nodeTotals.costNgn,
    infraTotals,
    monthly,
    nodeTotals,
    switchPriceNgn,
    validation,
  }
}
