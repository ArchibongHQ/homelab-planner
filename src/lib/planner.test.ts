import { describe, expect, it } from 'vitest'
import appsData from '../data/apps.json'
import infraData from '../data/infra.json'
import nodesData from '../data/nodes.json'
import tiersData from '../data/tiers.json'
import type { AppSpec, CustomNode, InfraApp, NodeType, TierPreset } from '../engine/sizing.ts'
import {
  MAX_CUSTOM_NODES,
  clampLonghornDiskGi,
  computePlan,
  customNodeToNodeType,
  defaultState,
  sanitizeCustomNode,
  stateFromShared,
  stateToShared,
} from './planner.ts'
import type { Catalogue } from './planner.ts'
import type { SharedPlan } from './share.ts'

const apps = appsData.apps as AppSpec[]
const infra = infraData.apps as InfraApp[]
const nodes = nodesData.nodes as NodeType[]
const tiers = tiersData.tiers as TierPreset[]
const nodeIds = nodes.map((n) => n.id)
const appIds = apps.map((a) => a.id)
const infraIds = infra.map((a) => a.id)
const fromShared = (shared: SharedPlan, bands: string[] = []) =>
  stateFromShared(shared, tiers, nodeIds, appIds, infraIds, bands)

function trioState() {
  const state = defaultState(tiers, infra.map((a) => a.id))
  return state
}

describe('stateFromShared clamps and validation (I2, I8)', () => {
  it('clamps absurd numbers into range', () => {
    const shared: SharedPlan = {
      apps: ['ghost'],
      bandId: 'A',
      budgetNgn: -1,
      domain: 'home.example',
      infra: [],
      lanCidr: '192.168.1.0/24',
      lbIp: '192.168.1.250',
      mediaTi: 1e6,
      monitoringOn: true,
      nasIp: '192.168.1.2',
      nasPath: '/mnt/tank/media',
      nodes: [{ nodeId: 'hp-g2-mini-storage', qty: 1e9, role: 'both' }],
      replicaCount: 9,
      retentionDays: 1e9,
      tierId: 'custom',
    }
    const state = fromShared(shared)
    expect(state.budgetNgn).toBe(0)
    expect(state.mediaTi).toBe(40)
    expect(state.replicaCount).toBe(3)
    expect(state.retentionDays).toBe(3650)
    expect(state.nodes[0].qty).toBe(12)
  })

  it('rounds non-integer quantities to integers and drops unknown ids', () => {
    const shared: SharedPlan = {
      apps: ['ghost', 'ghost', 'no-such-app'],
      bandId: 'A',
      budgetNgn: 100000,
      domain: 'home.example',
      infra: ['longhorn', 'longhorn', 'no-such-infra'],
      lanCidr: '192.168.1.0/24',
      lbIp: '192.168.1.250',
      mediaTi: 4,
      monitoringOn: true,
      nasIp: '192.168.1.2',
      nasPath: '/mnt/tank/media',
      nodes: [
        { nodeId: 'hp-g2-mini-storage', qty: 2.5, role: 'both' },
        { nodeId: 'no-such-node', qty: 3, role: 'worker' },
      ],
      replicaCount: 2,
      retentionDays: 90,
      tierId: 'custom',
    }
    const state = fromShared(shared)
    expect(state.nodes).toEqual([
      { longhornDiskGi: undefined, nodeId: 'hp-g2-mini-storage', qty: 3, role: 'both' },
    ])
    expect(state.apps).toEqual(['ghost'])
    expect(state.infra).toEqual(['longhorn'])
  })

  it('falls back an invalid role to both', () => {
    const shared: SharedPlan = {
      apps: [],
      bandId: 'A',
      budgetNgn: 0,
      domain: 'home.example',
      infra: [],
      lanCidr: '192.168.1.0/24',
      lbIp: '192.168.1.250',
      mediaTi: 0,
      monitoringOn: false,
      nasIp: '192.168.1.2',
      nasPath: '/mnt/tank/media',
      nodes: [{ nodeId: 'hp-g2-mini-storage', qty: 1, role: 'banana' as 'worker' }],
      replicaCount: 1,
      retentionDays: 90,
      tierId: 'custom',
    }
    expect(fromShared(shared).nodes[0].role).toBe('both')
  })

  it('falls back an unknown band to A when band ids are known', () => {
    const shared: SharedPlan = {
      apps: [],
      bandId: 'Z',
      budgetNgn: 0,
      domain: 'home.example',
      infra: [],
      lanCidr: '192.168.1.0/24',
      lbIp: '192.168.1.250',
      mediaTi: 0,
      monitoringOn: false,
      nasIp: '192.168.1.2',
      nasPath: '/mnt/tank/media',
      nodes: [],
      replicaCount: 1,
      retentionDays: 90,
      tierId: 'custom',
    }
    const state = fromShared(shared, ['A', 'B', 'C', 'D', 'E'])
    expect(state.bandId).toBe('A')
  })

  it('round-trips the new shared fields (I7)', () => {
    const state = trioState()
    state.nodePrices = { 'hp-g2-mini-storage': 123456 }
    state.customPriceNgn = 777777
    state.upsId = 'Blue Gate 650 VA'
    state.darkMode = true
    const back = fromShared(stateToShared(state))
    expect(back.nodePrices).toEqual({ 'hp-g2-mini-storage': 123456 })
    expect(back.customPriceNgn).toBe(777777)
    expect(back.upsId).toBe('Blue Gate 650 VA')
    expect(back.darkMode).toBe(true)
  })

  it('drops node prices for unknown nodes and an invalid UPS id', () => {
    const shared: SharedPlan = {
      ...stateToShared(trioState()),
      nodePrices: { 'no-such-node': 100, 'hp-g2-mini-storage': -5 },
      upsId: 'Not A Real UPS',
    }
    const state = fromShared(shared)
    expect(state.nodePrices).toEqual({})
    expect(state.upsId).toBe('')
  })
})

describe('custom nodes (server-agnostic)', () => {
  const catalogue: Catalogue = { apps, bandPrice: 209.5, infra, nodes }

  function customServer(overrides: Partial<CustomNode> = {}): CustomNode {
    return {
      arch: 'x86_64',
      bootDiskGi: 250,
      extrasNgn: 50_000,
      id: 'custom:abcdef01',
      longhornDiskGi: 2000,
      name: 'Tower (mine)',
      notes: '',
      priceNgn: 500_000,
      ramGi: 256,
      vcpu: 22,
      wattsIdle: 115,
      wattsLoad: 610,
      ...overrides,
    }
  }

  function customOnlyState(server: CustomNode, patch: Partial<ReturnType<typeof trioState>> = {}) {
    const state = defaultState(tiers, [])
    return {
      ...state,
      apps: [],
      customNodes: [server],
      infra: [],
      monitoringOn: false,
      nodes: [{ nodeId: server.id, qty: 1, role: 'both' as const }],
      replicaCount: 1,
      ...patch,
    }
  }

  it('sanitizes a valid server unchanged', () => {
    expect(sanitizeCustomNode(customServer())).toEqual(customServer())
  })

  it('rejects a bad id, bad arch, empty name, or non-numeric core field', () => {
    expect(sanitizeCustomNode(customServer({ id: 'custom:xyz' }))).toBeNull()
    expect(sanitizeCustomNode(customServer({ id: 'hp-g2-mini' }))).toBeNull()
    expect(sanitizeCustomNode({ ...customServer(), arch: 'mips' } as unknown)).toBeNull()
    expect(sanitizeCustomNode(customServer({ name: '   ' }))).toBeNull()
    expect(sanitizeCustomNode({ ...customServer(), vcpu: 'lots' } as unknown)).toBeNull()
    expect(sanitizeCustomNode(null)).toBeNull()
    expect(sanitizeCustomNode('tower')).toBeNull()
  })

  it('clamps out-of-range numbers instead of trusting them', () => {
    const cleaned = sanitizeCustomNode(
      customServer({ vcpu: 999, ramGi: 0, priceNgn: -5, wattsIdle: 115, wattsLoad: 50 }),
    )
    expect(cleaned?.vcpu).toBe(128)
    expect(cleaned?.ramGi).toBe(1)
    expect(cleaned?.priceNgn).toBe(0)
    // Load below idle is floored to idle.
    expect(cleaned?.wattsLoad).toBe(115)
  })

  it('trims and caps name and notes', () => {
    const cleaned = sanitizeCustomNode(
      customServer({ name: '  Tower  ', notes: `x`.repeat(250) }),
    )
    expect(cleaned?.name).toBe('Tower')
    expect(cleaned?.notes.length).toBe(200)
  })

  it('converts to a node type with the entered price and no guessed noise', () => {
    const type = customNodeToNodeType(customServer())
    expect(type.id).toBe('custom:abcdef01')
    expect(type.vcpu).toBe(22)
    expect(type.ramGi).toBe(256)
    expect(type.priceNgn).toBe(500_000)
    expect(type.priceLowNgn).toBe(500_000)
    expect(type.priceHighNgn).toBe(500_000)
    expect(type.noise).toBe(0)
    expect(type.source).toBe('You entered this')
  })

  it('round-trips custom servers and their plan entries through a share link', () => {
    const server = customServer()
    const state = {
      ...trioState(),
      customNodes: [server],
      nodes: [{ nodeId: server.id, qty: 2, role: 'both' as const }],
    }
    const back = fromShared(stateToShared(state))
    expect(back.customNodes).toEqual([server])
    expect(back.nodes).toEqual([{ longhornDiskGi: undefined, nodeId: server.id, qty: 2, role: 'both' }])
  })

  it('loads old links without the field as an empty list', () => {
    const shared = stateToShared(trioState())
    delete shared.customNodes
    expect(fromShared(shared).customNodes).toEqual([])
  })

  it('drops a bad entry, dedupes ids, and enforces the cap of 4', () => {
    const good = customServer()
    const bad = { ...customServer({ id: 'custom:bad' }), arch: 'mips' } as unknown as CustomNode
    const many = [0, 1, 2, 3, 4].map((i) =>
      customServer({ id: `custom:0000000${i}` }),
    )
    const shared = { ...stateToShared(trioState()), customNodes: [bad, good, good] }
    expect(fromShared(shared).customNodes).toEqual([good])
    const capped = fromShared({ ...stateToShared(trioState()), customNodes: many })
    expect(capped.customNodes).toHaveLength(MAX_CUSTOM_NODES)
  })

  it('drops plan entries that reference an unknown custom server', () => {
    const shared = {
      ...stateToShared(trioState()),
      customNodes: [customServer()],
      nodes: [
        { nodeId: 'custom:abcdef01', qty: 1, role: 'both' as const },
        { nodeId: 'custom:deadbeef', qty: 1, role: 'both' as const },
      ],
    }
    expect(fromShared(shared).nodes.map((n) => n.nodeId)).toEqual(['custom:abcdef01'])
  })

  it('sums a custom server into the same totals as a catalogue node', () => {
    const server = customServer()
    const state = customOnlyState(server, {
      nodes: [{ nodeId: server.id, qty: 2, role: 'both' as const }],
    })
    const { nodeTotals } = computePlan(state, catalogue)
    expect(nodeTotals.count).toBe(2)
    expect(nodeTotals.vcpu).toBe(44)
    expect(nodeTotals.ramGi).toBe(512)
    expect(nodeTotals.idleW).toBe(230)
    expect(nodeTotals.loadW).toBe(1220)
    expect(nodeTotals.costNgn).toBe(1_100_000)
    expect(nodeTotals.storageNodes).toBe(2)
    expect(nodeTotals.storageRawGi).toBe(4000)
  })

  it('counts no storage nodes when the custom server has no Longhorn disk', () => {
    const server = customServer({ longhornDiskGi: 0 })
    const { nodeTotals } = computePlan(customOnlyState(server), catalogue)
    expect(nodeTotals.storageNodes).toBe(0)
    expect(nodeTotals.storageRawGi).toBe(0)
  })

  it('fires the monitoring warning from a small custom node (minNodeRamGi)', () => {
    const small = customServer({ ramGi: 4, vcpu: 4, wattsIdle: 3, wattsLoad: 8 })
    const state = customOnlyState(small, { monitoringOn: true })
    const { validation } = computePlan(state, catalogue)
    expect(validation.warnings.some((w) => w.detail.includes('Monitoring is heavy'))).toBe(true)
  })

  it('errors when an x86-only app sits on an ARM-only custom plan', () => {
    const arm = customServer({ arch: 'arm64', ramGi: 8, vcpu: 4, wattsIdle: 3, wattsLoad: 8 })
    const state = customOnlyState(arm, { apps: ['ghost'] })
    const { validation } = computePlan(state, catalogue)
    expect(validation.fits).toBe(false)
    expect(validation.errors.some((e) => e.detail.includes('only run on x86_64'))).toBe(true)
  })

  it('forces replica 1 with a warning on a 1-node custom plan', () => {
    const state = customOnlyState(customServer(), { replicaCount: 2 })
    const { validation } = computePlan(state, catalogue)
    expect(validation.effectiveReplica).toBe(1)
    expect(validation.warnings.some((w) => w.detail.includes('forced to 1'))).toBe(true)
  })

  it('clamps the per-plan Longhorn disk override (red-team C1)', () => {
    expect(clampLonghornDiskGi(1e12)).toBe(65536)
    expect(clampLonghornDiskGi(-5)).toBe(0)
    expect(clampLonghornDiskGi(500)).toBe(500)
    expect(clampLonghornDiskGi(Number.NaN)).toBeUndefined()
    expect(clampLonghornDiskGi('huge')).toBeUndefined()
    expect(clampLonghornDiskGi(undefined)).toBeUndefined()
    const shared = {
      ...stateToShared(trioState()),
      nodes: [{ nodeId: 'hp-g2-mini-storage', qty: 1, role: 'both' as const, longhornDiskGi: 1e12 }],
    }
    expect(fromShared(shared).nodes[0].longhornDiskGi).toBe(65536)
  })

  it('clamps node prices to the budget ceiling (red-team I2)', () => {
    const shared = {
      ...stateToShared(trioState()),
      nodePrices: { 'hp-g2-mini-storage': 1e15 },
    }
    expect(fromShared(shared).nodePrices).toEqual({ 'hp-g2-mini-storage': 100_000_000 })
  })

  it('drops non-object custom node entries instead of failing (red-team I1)', () => {
    const good = customServer()
    const shared = {
      ...stateToShared(trioState()),
      customNodes: [42, null, good] as unknown as CustomNode[],
    }
    expect(fromShared(shared).customNodes).toEqual([good])
  })
})
