import { describe, expect, it } from 'vitest'
import appsData from '../data/apps.json'
import infraData from '../data/infra.json'
import nodesData from '../data/nodes.json'
import tiersData from '../data/tiers.json'
import {
  averageWatts,
  backupSize,
  failureTolerance,
  longhornUsable,
  metallbPool,
  monthlyPower,
  sumApps,
  sumInfra,
  sumNodes,
  switchSize,
  threeYearTco,
  upsRuntimeMin,
  validatePlan,
} from './sizing.ts'
import type { AppSpec, InfraApp, NodeType, PlanNode, TierPreset } from './sizing.ts'

const nodes = nodesData.nodes as NodeType[]
const apps = appsData.apps as AppSpec[]
const infra = infraData.apps as InfraApp[]
const tiers = tiersData.tiers as TierPreset[]

const REFERENCE_APPS = [
  'ghost',
  'actual',
  'mosquitto',
  'influxdb',
  'telegraf',
  'rana',
  'deye',
  'prowlarr',
  'jellyseerr',
  'searxng',
  'checkrr',
  'kavita',
  'lidarr',
  'radarr',
  'sonarr',
]

function krakenNodes(): PlanNode[] {
  const tier = tiers.find((t) => t.id === 'kraken-class')!
  return tier.nodes
}

describe('reference cluster reproduction (plan §1 / §4)', () => {
  it('sums the 10-node reference cluster: 36 vCPU, 56 GiB RAM', () => {
    const totals = sumNodes(krakenNodes(), nodes)
    expect(totals.count).toBe(10)
    expect(totals.vcpu).toBe(36)
    expect(totals.ramGi).toBe(56)
    expect(totals.controlNodes).toBe(3)
    expect(totals.workerNodes).toBe(7)
    expect(totals.amd64Nodes).toBe(6)
    expect(totals.armNodes).toBe(4)
    expect(totals.storageNodes).toBe(3)
    expect(totals.storageRawGi).toBe(1500)
  })

  it('lands inside the plan power bands: ~70–110 W idle, ~200–280 W load', () => {
    const totals = sumNodes(krakenNodes(), nodes)
    expect(totals.idleW).toBeGreaterThanOrEqual(70)
    expect(totals.idleW).toBeLessThanOrEqual(110)
    expect(totals.loadW).toBeGreaterThanOrEqual(200)
    expect(totals.loadW).toBeLessThanOrEqual(280)
    expect(totals.idleW).toBe(92)
    expect(totals.loadW).toBe(228)
  })

  it('rebuilds the reference for ₦1.8–2.2m (nodes + storage, hosts excluded)', () => {
    const totals = sumNodes(krakenNodes(), nodes)
    expect(totals.costNgn).toBeGreaterThanOrEqual(1_800_000)
    expect(totals.costNgn).toBeLessThanOrEqual(2_200_000)
    expect(totals.costNgn).toBe(2_052_400)
  })

  it('gives Longhorn ~750 Gi nominal / ~525 Gi practical at replica 2', () => {
    const usable = longhornUsable(1500, 2)
    expect(usable.nominalGi).toBe(750)
    expect(usable.practicalGi).toBe(525)
  })

  it('sums the 15 reference apps: ~1.47 cores req, 9.1 cores lim, 102 Gi PVC', () => {
    const totals = sumApps(REFERENCE_APPS, apps)
    expect(totals.appCount).toBe(15)
    // Plan quotes ~1.47 cores / ~6.08 Gi from the REA slice's rounded per-app
    // figures; the engine's exact sum from the same numbers is 1.46 / 5.91.
    expect(totals.cpuReqM).toBe(1460)
    expect(Math.abs(totals.cpuReqM - 1470)).toBeLessThanOrEqual(50)
    expect(totals.cpuLimM).toBe(9100)
    expect(totals.memReqMi).toBe(6048)
    expect(Math.abs(totals.memReqMi - 6226)).toBeLessThanOrEqual(205)
    expect(totals.memLimMi).toBe(20288)
    expect(totals.pvcGi).toBe(102)
    expect(totals.statefulCount).toBe(12)
    expect(totals.mediaMounts).toBe(true)
    expect(totals.amd64Only).toEqual(['Ghost', 'InfluxDB', 'Checkrr'])
    expect(totals.armDegraded).toEqual(['Rana'])
  })

  it('sums the 17 infra apps (monitoring is the heavy part)', () => {
    const totals = sumInfra(
      infra.map((a) => a.id),
      10,
      infra,
    )
    expect(totals.appCount).toBe(17)
    expect(totals.cpuReqM).toBe(1630)
    expect(totals.memReqMi).toBe(4704)
    expect(totals.pvcGi).toBe(120)
  })

  it('prices 100 W average at Band A: 72 kWh/mo, ~₦15,100 pre-VAT', () => {
    const power = monthlyPower(100, 209.5)
    expect(power.kwhPerMonth).toBe(72)
    expect(power.costPreVatNgn).toBeCloseTo(15084, 0)
    expect(power.costInclVatNgn).toBeCloseTo(16215.3, 1)
  })

  it('validates the full reference plan as fitting (warnings allowed)', () => {
    const nodeTotals = sumNodes(krakenNodes(), nodes)
    const appTotals = sumApps(REFERENCE_APPS, apps)
    const infraTotals = sumInfra(
      infra.map((a) => a.id),
      nodeTotals.count,
      infra,
    )
    const result = validatePlan({
      apps: appTotals,
      budgetNgn: 5_000_000,
      controlNodes: nodeTotals.controlNodes,
      hardwareCostNgn: nodeTotals.costNgn,
      infra: infraTotals,
      mediaTiGi: 20 * 1024,
      monitoringOn: true,
      nodeRamGi: nodeTotals.ramGi,
      nodeTotals,
      replicaCount: 2,
      totalNodes: nodeTotals.count,
    })
    expect(result.fits).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.effectiveReplica).toBe(2)
  })
})

describe('tiers', () => {
  it('solo is one node, replica 1', () => {
    const tier = tiers.find((t) => t.id === 'solo')!
    expect(sumNodes(tier.nodes, nodes).count).toBe(1)
    expect(tier.defaultReplica).toBe(1)
  })

  it('trio is three storage nodes, replica 2', () => {
    const tier = tiers.find((t) => t.id === 'trio')!
    const totals = sumNodes(tier.nodes, nodes)
    expect(totals.count).toBe(3)
    expect(totals.storageNodes).toBe(3)
    expect(totals.storageRawGi).toBe(1500)
    expect(tier.defaultReplica).toBe(2)
  })
})

describe('validation edge cases', () => {
  function baseInput(overrides: Record<string, unknown> = {}) {
    const nodeTotals = sumNodes(
      [{ longhornDiskGi: 500, nodeId: 'hp-g2-mini-storage', qty: 3, role: 'both' }],
      nodes,
    )
    return {
      apps: sumApps(['actual'], apps),
      budgetNgn: 0,
      controlNodes: 3,
      hardwareCostNgn: nodeTotals.costNgn,
      infra: sumInfra([], 3, infra),
      mediaTiGi: 0,
      monitoringOn: false,
      nodeRamGi: nodeTotals.ramGi,
      nodeTotals,
      replicaCount: 2,
      totalNodes: 3,
      ...overrides,
    }
  }

  it('a 1-node plan forces replica 1 and warns', () => {
    const nodeTotals = sumNodes([{ nodeId: 'hp-g2-mini', qty: 1, role: 'both' }], nodes)
    const result = validatePlan({
      ...baseInput({ nodeTotals, totalNodes: 1, controlNodes: 1, nodeRamGi: 8, replicaCount: 2 }),
      apps: sumApps(['actual'], apps),
    })
    expect(result.effectiveReplica).toBe(1)
    expect(result.warnings.some((w) => w.detail.includes('forced to 1'))).toBe(true)
    expect(result.warnings.some((w) => w.detail.includes('single point of failure'))).toBe(true)
  })

  it('a Pi-only plan refuses amd64-pinned apps', () => {
    const nodeTotals = sumNodes([{ nodeId: 'pi4-4gb', qty: 3, role: 'both' }], nodes)
    const result = validatePlan({
      ...baseInput({ nodeTotals, totalNodes: 3, controlNodes: 3, nodeRamGi: 12 }),
      apps: sumApps(['ghost', 'actual'], apps),
    })
    expect(result.fits).toBe(false)
    expect(result.errors.some((e) => e.detail.includes('Ghost'))).toBe(true)
  })

  it('two control nodes warn about quorum', () => {
    const result = validatePlan(baseInput({ controlNodes: 2 }))
    expect(result.warnings.some((w) => w.detail.includes('Two control nodes'))).toBe(true)
  })

  it('no nodes is an error, not a crash', () => {
    const empty = sumNodes([], nodes)
    const result = validatePlan({
      ...baseInput({ nodeTotals: empty, totalNodes: 0, controlNodes: 0, nodeRamGi: 0 }),
      apps: sumApps([], apps),
    })
    expect(result.fits).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
  })

  it('storage that does not fit is an error', () => {
    const nodeTotals = sumNodes(
      [{ longhornDiskGi: 100, nodeId: 'hp-g2-mini-storage', qty: 2, role: 'both' }],
      nodes,
    )
    const result = validatePlan({
      ...baseInput({ nodeTotals, totalNodes: 2, controlNodes: 2, nodeRamGi: 16 }),
      apps: sumApps(REFERENCE_APPS, apps),
    })
    expect(result.errors.some((e) => e.detail.includes('Storage does not fit'))).toBe(true)
  })

  it('memory that does not fit is an error', () => {
    const nodeTotals = sumNodes([{ nodeId: 'pi4-4gb', qty: 1, role: 'both' }], nodes)
    const result = validatePlan({
      ...baseInput({ nodeTotals, totalNodes: 1, controlNodes: 1, nodeRamGi: 4, replicaCount: 1 }),
      apps: sumApps(REFERENCE_APPS, apps),
    })
    expect(result.errors.some((e) => e.detail.includes('Memory does not fit'))).toBe(true)
  })

  it('media apps with no media volume warn', () => {
    const result = validatePlan({
      ...baseInput(),
      apps: sumApps(['sonarr', 'radarr'], apps),
      mediaTiGi: 0,
    })
    expect(result.warnings.some((w) => w.detail.includes('no shared media volume'))).toBe(true)
  })

  it('over budget warns', () => {
    const result = validatePlan(baseInput({ budgetNgn: 1000, hardwareCostNgn: 615900 }))
    expect(result.warnings.some((w) => w.detail.includes('Over budget'))).toBe(true)
  })

  it('monitoring on 4 GB nodes warns', () => {
    // 3 Pi nodes carrying storage (disk override) average 4 Gi RAM each.
    const piTotals = sumNodes(
      [{ longhornDiskGi: 500, nodeId: 'pi4-4gb', qty: 3, role: 'both' }],
      nodes,
    )
    const result = validatePlan(
      baseInput({
        infra: sumInfra(['kube-prometheus-stack'], 3, infra),
        monitoringOn: true,
        nodeRamGi: piTotals.ramGi,
        nodeTotals: piTotals,
      }),
    )
    expect(result.warnings.some((w) => w.detail.includes('Monitoring is heavy'))).toBe(true)
  })

  it('replicas beyond storage nodes is an error', () => {
    const nodeTotals = sumNodes(
      [{ longhornDiskGi: 500, nodeId: 'hp-g2-mini-storage', qty: 1, role: 'both' }],
      nodes,
    )
    const result = validatePlan({
      ...baseInput({ nodeTotals, totalNodes: 1, controlNodes: 1, nodeRamGi: 8, replicaCount: 2 }),
      apps: sumApps(['actual'], apps),
    })
    // 1-node forces replica 1 first, so this plan fits on replicas — but a
    // 3-node plan with 1 storage node and replica 2 must fail:
    expect(result.fits).toBe(true)
    const three = sumNodes(
      [
        { longhornDiskGi: 500, nodeId: 'hp-g2-mini-storage', qty: 1, role: 'both' },
        { nodeId: 'hp-g2-mini', qty: 2, role: 'both' },
      ],
      nodes,
    )
    const bad = validatePlan({
      ...baseInput({ nodeTotals: three, totalNodes: 3, controlNodes: 3, nodeRamGi: 24, replicaCount: 2 }),
      apps: sumApps(['actual'], apps),
    })
    expect(bad.fits).toBe(false)
    expect(bad.errors.some((e) => e.detail.includes('needs 2 storage nodes'))).toBe(true)
  })
})

describe('power, network, backup helpers', () => {
  it('averages watts a quarter of the way from idle to load', () => {
    expect(averageWatts(92, 228)).toBe(126)
  })

  it('sizes a switch: 10 nodes need 14 ports, so a 16-port switch', () => {
    expect(switchSize(10)).toEqual({ portsNeeded: 14, recommended: 16 })
    expect(switchSize(3)).toEqual({ portsNeeded: 7, recommended: 8 })
  })

  it('sizes a MetalLB pool for 2 services as a /29', () => {
    expect(metallbPool(2)).toEqual({ addresses: 2, cidr: '/29 (6 usable)' })
  })

  it('sizes backups: 102 Gi of volumes needs ~1,122 Gi worst case', () => {
    const backup = backupSize(102)
    expect(backup.worstCaseGi).toBe(1122)
    expect(backup.typicalGi).toBe(337)
  })

  it('runs a 100 W load for ~25 minutes on a 650 VA UPS (84 Wh)', () => {
    expect(upsRuntimeMin(100, 84)).toBeCloseTo(25.2, 1)
  })

  it('computes 3-year TCO', () => {
    expect(threeYearTco(2_052_400, 20000)).toBe(2_772_400)
  })

  it('describes failure tolerance for 3 control nodes', () => {
    const notes = failureTolerance(3, 3, 2)
    expect(notes.length).toBe(2)
    expect(notes[0]).toContain('quorum 2 of 3')
  })

  it('describes failure tolerance for a solo node', () => {
    const notes = failureTolerance(1, 1, 1)
    expect(notes[0]).toContain('single point of failure')
    expect(notes[1]).toContain('no redundancy')
  })
})

describe('validatePlan branches (H2, H3, I14, I18)', () => {
  function baseInput(overrides: Record<string, unknown> = {}) {
    const nodeTotals = sumNodes(
      [{ longhornDiskGi: 500, nodeId: 'hp-g2-mini-storage', qty: 3, role: 'both' }],
      nodes,
    )
    return {
      apps: sumApps(['actual'], apps),
      budgetNgn: 0,
      controlNodes: 3,
      hardwareCostNgn: nodeTotals.costNgn,
      infra: sumInfra([], 3, infra),
      mediaTiGi: 0,
      monitoringOn: false,
      nodeRamGi: nodeTotals.ramGi,
      nodeTotals,
      replicaCount: 2,
      totalNodes: 3,
      ...overrides,
    }
  }

  it('errors when every node is control-plane only (no workers)', () => {
    const nodeTotals = sumNodes(
      [{ longhornDiskGi: 500, nodeId: 'hp-g2-mini-storage', qty: 2, role: 'control' }],
      nodes,
    )
    const result = validatePlan({
      ...baseInput({ nodeTotals, totalNodes: 2, controlNodes: 2, nodeRamGi: 16 }),
      apps: sumApps(['actual'], apps),
    })
    expect(result.fits).toBe(false)
    expect(result.errors.some((e) => e.detail.includes('No worker nodes'))).toBe(true)
  })

  it('errors when a selected app misses a dependency (H2)', () => {
    const result = validatePlan({
      ...baseInput(),
      apps: sumApps(['rana'], apps),
      selectedAppDeps: [{ deps: ['influxdb'], id: 'rana', name: 'Rana' }],
    })
    expect(result.fits).toBe(false)
    expect(result.errors.some((e) => e.detail.includes('Rana needs influxdb'))).toBe(true)
  })

  it('passes when the dependency is present', () => {
    const result = validatePlan({
      ...baseInput(),
      apps: sumApps(['rana', 'influxdb'], apps),
      selectedAppDeps: [
        { deps: ['influxdb'], id: 'rana', name: 'Rana' },
        { deps: [], id: 'influxdb', name: 'InfluxDB' },
      ],
    })
    expect(result.errors.some((e) => e.detail.includes('needs'))).toBe(false)
  })

  it('CPU over-reservation is an error, not a warning (H3)', () => {
    const result = validatePlan({
      ...baseInput(),
      apps: { ...sumApps(['actual'], apps), cpuReqM: 999_999 },
    })
    expect(result.fits).toBe(false)
    expect(result.errors.some((e) => e.detail.includes('CPU is over-reserved'))).toBe(true)
    expect(result.errors.some((e) => e.detail.includes('stay Pending'))).toBe(true)
  })

  it('warns on memory over 85% and on limits above capacity (I18)', () => {
    const tight = validatePlan({
      ...baseInput(),
      apps: { ...sumApps(['actual'], apps), memReqMi: 22_000 },
    })
    expect(tight.warnings.some((w) => w.detail.includes('Memory is tight'))).toBe(true)
    const overLimit = validatePlan({
      ...baseInput(),
      apps: { ...sumApps(['actual'], apps), cpuLimM: 99_000, memLimMi: 99_000 },
    })
    expect(overLimit.warnings.some((w) => w.detail.includes('CPU limits exceed capacity'))).toBe(true)
    expect(overLimit.warnings.some((w) => w.detail.includes('Memory limits exceed capacity'))).toBe(true)
  })

  it('judges monitoring weight on the smallest node class (I14)', () => {
    const krakenTotals = sumNodes(
      [
        { nodeId: 'hp-g2-mini-storage', qty: 3, role: 'both' },
        { longhornDiskGi: 500, nodeId: 'pi4-4gb', qty: 4, role: 'both' },
      ],
      nodes,
    )
    const warn = validatePlan({
      ...baseInput({
        infra: sumInfra(['kube-prometheus-stack'], 7, infra),
        minNodeRamGi: 4,
        monitoringOn: true,
        nodeRamGi: krakenTotals.ramGi,
        nodeTotals: krakenTotals,
        totalNodes: 7,
      }),
      apps: sumApps(['actual'], apps),
    })
    expect(warn.warnings.some((w) => w.detail.includes('Monitoring is heavy'))).toBe(true)
    const ok = validatePlan({
      ...baseInput({
        infra: sumInfra(['kube-prometheus-stack'], 3, infra),
        minNodeRamGi: 16,
        monitoringOn: true,
      }),
      apps: sumApps(['actual'], apps),
    })
    expect(ok.warnings.some((w) => w.detail.includes('Monitoring is heavy'))).toBe(false)
  })

  it('notes zero control nodes instead of staying silent (I18)', () => {
    expect(failureTolerance(0, 3, 2)[0]).toContain('No control node')
  })
})

describe('retention scaling (I3)', () => {
  it('scales the InfluxDB PVC with retention days', () => {
    expect(sumApps(['influxdb'], apps, 90).pvcGi).toBe(20)
    expect(sumApps(['influxdb'], apps, 30).pvcGi).toBe(7)
    expect(sumApps(['influxdb'], apps, 3650).pvcGi).toBe(811)
    expect(sumApps(['ghost'], apps, 3650).pvcGi).toBe(sumApps(['ghost'], apps, 90).pvcGi)
  })
})

describe('per-node infra scaling (I22)', () => {
  it('scales a per-node app by node count', () => {
    const synthetic: InfraApp = {
      chart: 'x',
      chartName: 'x',
      components: [{ cpuLimM: null, cpuReqM: 50, memLimMi: null, memReqMi: 64, name: 'collector', pvcGi: 2, replicas: 1 }],
      cpuLimM: null,
      cpuReqM: 100,
      id: 'x',
      memLimMi: null,
      memReqMi: null,
      name: 'X',
      note: 'Test app.',
      optional: false,
      perNode: true,
      pvcGi: 5,
      replicas: 1,
      source: 'helm',
      version: '1.0.0',
      wave: 1,
    }
    const totals = sumInfra(['x'], 3, [synthetic])
    expect(totals.cpuReqM).toBe(450)
    expect(totals.memReqMi).toBe(192)
    expect(totals.pvcGi).toBe(21)
    const single = sumInfra(['x'], 1, [synthetic])
    expect(single.cpuReqM).toBe(150)
    expect(single.pvcGi).toBe(7)
  })
})

describe('switch sizing (I6)', () => {
  it('21 nodes need 25 ports, so a 32-port switch', () => {
    expect(switchSize(21)).toEqual({ portsNeeded: 25, recommended: 32 })
  })
})

describe('validatePlan negative branches (I4)', () => {
  function baseInput(overrides: Record<string, unknown> = {}) {
    const nodeTotals = sumNodes(
      [{ longhornDiskGi: 500, nodeId: 'hp-g2-mini-storage', qty: 3, role: 'both' }],
      nodes,
    )
    return {
      apps: sumApps(['actual'], apps),
      budgetNgn: 0,
      controlNodes: 3,
      hardwareCostNgn: nodeTotals.costNgn,
      infra: sumInfra([], 3, infra),
      mediaTiGi: 0,
      monitoringOn: false,
      nodeRamGi: nodeTotals.ramGi,
      nodeTotals,
      replicaCount: 2,
      totalNodes: 3,
      ...overrides,
    }
  }

  it('errors when no node runs the control plane', () => {
    const nodeTotals = sumNodes(
      [{ longhornDiskGi: 500, nodeId: 'hp-g2-mini-storage', qty: 3, role: 'worker' }],
      nodes,
    )
    const result = validatePlan({
      ...baseInput({ controlNodes: 0, nodeTotals }),
      apps: sumApps(['actual'], apps),
    })
    expect(result.fits).toBe(false)
    expect(result.errors.some((e) => e.detail.includes('No control-plane node'))).toBe(true)
  })

  it('errors when stateful apps have no storage node', () => {
    const nodeTotals = sumNodes([{ nodeId: 'hp-g2-mini', qty: 3, role: 'both' }], nodes)
    const result = validatePlan({
      ...baseInput({ nodeTotals }),
      apps: sumApps(['actual'], apps),
    })
    expect(result.fits).toBe(false)
    expect(result.errors.some((e) => e.detail.includes('need distributed storage'))).toBe(true)
  })

  it('warns that Rana runs slowly on Pi-only nodes', () => {
    const nodeTotals = sumNodes(
      [{ longhornDiskGi: 500, nodeId: 'pi4-4gb', qty: 3, role: 'both' }],
      nodes,
    )
    const result = validatePlan({
      ...baseInput({ nodeTotals, nodeRamGi: nodeTotals.ramGi }),
      apps: sumApps(['rana'], apps),
    })
    expect(result.warnings.some((w) => w.detail.includes('run on ARM, but slowly'))).toBe(true)
  })
})
