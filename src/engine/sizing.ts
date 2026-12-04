/**
 * Homelab sizing engine — pure functions, zero UI imports.
 *
 * Everything in here takes plain data in and returns plain numbers out, so it
 * can be unit-tested on its own. All catalogue data (nodes, apps, infra) lives
 * in src/data/*.json and is passed in by the caller; the engine never imports
 * it, so a test can feed it a two-node toy catalogue as easily as the real one.
 *
 * Money is in whole naira. Memory is in MiB unless a name says Gi. CPU is in
 * millicores (1000m = 1 core). Power is in watts; energy in kWh.
 */

// ---------------------------------------------------------------- types ---

export type Arch = 'x86_64' | 'arm64'
export type NodeRole = 'control' | 'worker' | 'both'

export interface NodeType {
  arch: Arch
  bootDiskGi: number
  extrasNgn: number
  hostWattsIdle?: number
  hostWattsLoad?: number
  id: string
  longhornDiskGi: number
  name: string
  noise: number
  notes: string
  priceHighNgn: number
  priceLowNgn: number
  priceNgn: number
  ramGi: number
  source: string
  vcpu: number
  wattsIdle: number
  wattsLoad: number
}

export interface PlanNode {
  longhornDiskGi?: number
  nodeId: string
  qty: number
  role: NodeRole
}

/**
 * A server the user defined themselves, not in the catalogue. Same numbers
 * as a NodeType minus catalogue-only fields (price range, noise, source):
 * lib/planner.ts converts it with customNodeToNodeType. The id is
 * `custom:<8 hex>`, generated once and stable across edits.
 */
export interface CustomNode {
  arch: Arch
  bootDiskGi: number
  extrasNgn: number
  id: string
  longhornDiskGi: number
  name: string
  notes: string
  priceNgn: number
  ramGi: number
  vcpu: number
  wattsIdle: number
  wattsLoad: number
}

export interface AppComponent {
  cpuLimM: number | null
  cpuReqM: number
  memLimMi: number | null
  memReqMi: number
  name: string
  pvcGi: number
  replicas?: number
}

export interface AppPvc {
  gi: number
  name: string
}

export interface AppSpec {
  arch: 'any' | 'amd64' | 'arm-degraded'
  category: string
  components: AppComponent[]
  cpuLimM: number | null
  cpuReqM: number
  deps?: string[]
  id: string
  inReference: boolean
  mediaMount: boolean
  mediaMountMode?: string
  memLimMi: number | null
  memReqMi: number
  name: string
  note: string
  pvcs: AppPvc[]
  replicas: number
  retentionDaysDefault?: number
  wave: number
}

export interface InfraComponent {
  cpuLimM: number | null
  cpuReqM: number
  memLimMi: number | null
  memReqMi: number
  name: string
  pvcGi: number
  replicas: number
}

export interface InfraApp {
  chart: string
  chartName?: string
  components: InfraComponent[]
  cpuLimM: number | null
  cpuReqM: number | null
  id: string
  memLimMi: number | null
  memReqMi: number | null
  name: string
  note: string
  optional: boolean
  optionalNote?: string
  perNode?: boolean
  pvcGi: number
  replicas: number
  source: string
  version: string
  wave: number
}

export interface TierPreset {
  apps: string[]
  blurb: string
  defaultReplica: number
  id: string
  name: string
  nodes: PlanNode[]
}

// ------------------------------------------------------------- constants ---

/** Longhorn keeps this share of each disk unusable as a safety reserve. */
export const LONGHORN_RESERVE = 0.3
/** A month is 720 hours for electricity maths. */
export const HOURS_PER_MONTH = 720
/** Diesel generation, naira per kWh (Dec 2026 guide figure). */
export const DIESEL_PER_KWH = 429
/** Lead-acid UPS batteries only deliver about half their rated Wh. */
export const UPS_USABLE_FRACTION = 0.5
/** A homelab idles most of the time: average draw sits this far from idle toward full load. */
export const AVERAGE_LOAD_FACTOR = 0.25
/** NAS backup size: 7 nightly + 4 weekly full copies is the worst case; dedup typically lands near this share of that. */
export const BACKUP_DEDUP_FACTOR = 0.3

// ------------------------------------------------------------ node sums ---

export interface NodeTotals {
  amd64Nodes: number
  armNodes: number
  controlNodes: number
  costHighNgn: number
  costLowNgn: number
  costNgn: number
  count: number
  idleW: number
  loadW: number
  ramGi: number
  storageNodes: number
  storageRawGi: number
  vcpu: number
  workerNodes: number
}

export function sumNodes(plan: PlanNode[], catalogue: NodeType[]): NodeTotals {
  const totals: NodeTotals = {
    amd64Nodes: 0,
    armNodes: 0,
    controlNodes: 0,
    costHighNgn: 0,
    costLowNgn: 0,
    costNgn: 0,
    count: 0,
    idleW: 0,
    loadW: 0,
    ramGi: 0,
    storageNodes: 0,
    storageRawGi: 0,
    vcpu: 0,
    workerNodes: 0,
  }
  for (const entry of plan) {
    if (entry.qty <= 0) continue
    const node = catalogue.find((n) => n.id === entry.nodeId)
    if (!node) continue
    const qty = entry.qty
    totals.count += qty
    totals.vcpu += node.vcpu * qty
    totals.ramGi += node.ramGi * qty
    totals.idleW += (node.wattsIdle + (node.hostWattsIdle ?? 0)) * qty
    totals.loadW += (node.wattsLoad + (node.hostWattsLoad ?? 0)) * qty
    totals.costNgn += (node.priceNgn + node.extrasNgn) * qty
    totals.costLowNgn += (node.priceLowNgn + node.extrasNgn) * qty
    totals.costHighNgn += (node.priceHighNgn + node.extrasNgn) * qty
    if (entry.role === 'control' || entry.role === 'both') totals.controlNodes += qty
    if (entry.role === 'worker' || entry.role === 'both') totals.workerNodes += qty
    if (node.arch === 'x86_64') totals.amd64Nodes += qty
    else totals.armNodes += qty
    const diskGi = entry.longhornDiskGi ?? node.longhornDiskGi
    if (diskGi > 0) {
      totals.storageNodes += qty
      totals.storageRawGi += diskGi * qty
    }
  }
  return totals
}

// ------------------------------------------------------------- app sums ---

export interface AppTotals {
  amd64Only: string[]
  appCount: number
  armDegraded: string[]
  cpuLimM: number
  cpuReqM: number
  mediaMounts: boolean
  memLimMi: number
  memReqMi: number
  pvcGi: number
  statefulCount: number
}

/**
 * An app's PVCs at a retention setting. Apps with a retentionDaysDefault
 * (InfluxDB: the raw time-series bucket grows with retention) scale linearly
 * from their default: 20 Gi at 90 days, ~2 Gi at 7 days, ~811 Gi at 3650.
 * Every other app's PVCs are fixed. The export reuses this so the plan and
 * the generated repo never disagree about storage.
 */
export function scaledPvcs(app: AppSpec, retentionDays: number): AppPvc[] {
  if (app.retentionDaysDefault === undefined) return app.pvcs
  const factor = Math.max(retentionDays, 1) / app.retentionDaysDefault
  return app.pvcs.map((p) => ({ gi: Math.max(1, Math.round(p.gi * factor)), name: p.name }))
}

export function sumApps(
  appIds: string[],
  catalogue: AppSpec[],
  retentionDays: number = 90,
): AppTotals {
  const totals: AppTotals = {
    amd64Only: [],
    appCount: 0,
    armDegraded: [],
    cpuLimM: 0,
    cpuReqM: 0,
    mediaMounts: false,
    memLimMi: 0,
    memReqMi: 0,
    pvcGi: 0,
    statefulCount: 0,
  }
  for (const id of appIds) {
    const app = catalogue.find((a) => a.id === id)
    if (!app) continue
    totals.appCount += 1
    const reps = app.replicas
    totals.cpuReqM += app.cpuReqM * reps
    totals.cpuLimM += (app.cpuLimM ?? 0) * reps
    totals.memReqMi += app.memReqMi * reps
    totals.memLimMi += (app.memLimMi ?? 0) * reps
    const appPvc = scaledPvcs(app, retentionDays).reduce((sum, p) => sum + p.gi, 0)
    totals.pvcGi += appPvc * reps
    if (appPvc > 0) totals.statefulCount += 1
    if (app.mediaMount) totals.mediaMounts = true
    if (app.arch === 'amd64') totals.amd64Only.push(app.name)
    if (app.arch === 'arm-degraded') totals.armDegraded.push(app.name)
    for (const comp of app.components) {
      const compReps = comp.replicas ?? 1
      totals.cpuReqM += comp.cpuReqM * compReps
      totals.cpuLimM += (comp.cpuLimM ?? 0) * compReps
      totals.memReqMi += comp.memReqMi * compReps
      totals.memLimMi += (comp.memLimMi ?? 0) * compReps
      totals.pvcGi += comp.pvcGi * compReps
      // Stateful is counted per app, not per component: MySQL is part of
      // the Ghost app, so Ghost counts once even though it carries two PVCs.
    }
  }
  return totals
}

// ------------------------------------------------------------ infra sums ---

export interface InfraTotals {
  appCount: number
  cpuLimM: number
  cpuReqM: number
  memLimMi: number
  memReqMi: number
  pvcGi: number
}

export function sumInfra(
  infraIds: string[],
  nodeCount: number,
  catalogue: InfraApp[],
): InfraTotals {
  const totals: InfraTotals = {
    appCount: 0,
    cpuLimM: 0,
    cpuReqM: 0,
    memLimMi: 0,
    memReqMi: 0,
    pvcGi: 0,
  }
  for (const id of infraIds) {
    const app = catalogue.find((a) => a.id === id)
    if (!app) continue
    totals.appCount += 1
    // Per-node apps (the log collector) run once on every node: top-level
    // resources, components and PVCs all scale with the node count.
    const reps = app.perNode ? Math.max(nodeCount, 1) : app.replicas
    totals.cpuReqM += (app.cpuReqM ?? 0) * reps
    totals.cpuLimM += (app.cpuLimM ?? 0) * reps
    totals.memReqMi += (app.memReqMi ?? 0) * reps
    totals.memLimMi += (app.memLimMi ?? 0) * reps
    totals.pvcGi += app.pvcGi * reps
    for (const comp of app.components) {
      const compReps = comp.replicas * (app.perNode ? reps : 1)
      totals.cpuReqM += comp.cpuReqM * compReps
      totals.cpuLimM += (comp.cpuLimM ?? 0) * compReps
      totals.memReqMi += comp.memReqMi * compReps
      totals.memLimMi += (comp.memLimMi ?? 0) * compReps
      totals.pvcGi += comp.pvcGi * compReps
    }
  }
  return totals
}

// -------------------------------------------------------- storage & power ---

/** Usable distributed-storage space for a raw disk total at a replica count. */
export function longhornUsable(
  rawGi: number,
  replicas: number,
  reserve: number = LONGHORN_RESERVE,
): { nominalGi: number; practicalGi: number } {
  const safeReplicas = Math.max(replicas, 1)
  const nominalGi = rawGi / safeReplicas
  return { nominalGi, practicalGi: nominalGi * (1 - reserve) }
}

/** A homelab idles most of the time: average draw sits a quarter of the way from idle to full load. */
export function averageWatts(idleW: number, loadW: number): number {
  return idleW + (loadW - idleW) * AVERAGE_LOAD_FACTOR
}

export interface MonthlyPower {
  costInclVatNgn: number
  costPreVatNgn: number
  kwhPerMonth: number
}

export function monthlyPower(
  avgW: number,
  pricePerKwh: number,
  vat: number = 0.075,
): MonthlyPower {
  const kwhPerMonth = (avgW * HOURS_PER_MONTH) / 1000
  const costPreVatNgn = kwhPerMonth * pricePerKwh
  return { costInclVatNgn: costPreVatNgn * (1 + vat), costPreVatNgn, kwhPerMonth }
}

/** Minutes a UPS keeps a load up. Battery Wh is the rated figure; only about half is usable. */
export function upsRuntimeMin(
  loadW: number,
  batteryWh: number,
  usableFraction: number = UPS_USABLE_FRACTION,
): number {
  if (loadW <= 0) return Number.POSITIVE_INFINITY
  return (batteryWh * usableFraction * 60) / loadW
}

/** NAS space for the backup schedule: 7 nightly + 4 weekly full copies is the worst case; dedup typically lands near 30% of that. */
export function backupSize(
  pvcGi: number,
  nightlyRetain: number = 7,
  weeklyRetain: number = 4,
): { typicalGi: number; worstCaseGi: number } {
  const worstCaseGi = pvcGi * (nightlyRetain + weeklyRetain)
  return { typicalGi: Math.round(worstCaseGi * BACKUP_DEDUP_FACTOR), worstCaseGi }
}

/** Switch size for a node count: one port per node, plus router, NAS, and two spares. */
export function switchSize(nodeCount: number): { portsNeeded: number; recommended: number } {
  const portsNeeded = nodeCount + 4
  const recommended =
    portsNeeded <= 8
      ? 8
      : portsNeeded <= 16
        ? 16
        : portsNeeded <= 24
          ? 24
          : portsNeeded <= 32
            ? 32
            : portsNeeded <= 48
              ? 48
              : 64
  return { portsNeeded, recommended }
}

/** Load-balancer pool: one address per load-balanced service, rounded up to a CIDR block. */
export function metallbPool(serviceCount: number): { addresses: number; cidr: string } {
  const addresses = Math.max(serviceCount, 1)
  const cidr = addresses <= 6 ? '/29 (6 usable)' : addresses <= 14 ? '/28 (14 usable)' : '/27 (30 usable)'
  return { addresses, cidr }
}

/** Three-year total cost of ownership: hardware once, accessories once, electricity every month. */
export function threeYearTco(
  hardwareNgn: number,
  monthlyNgn: number,
  accessoriesNgn: number = 0,
): number {
  return hardwareNgn + accessoriesNgn + monthlyNgn * 36
}

// -------------------------------------------------------------- validation ---

export interface ValidationIssue {
  detail: string
  level: 'error' | 'warning'
}

export interface PlanValidation {
  effectiveReplica: number
  errors: ValidationIssue[]
  fits: boolean
  warnings: ValidationIssue[]
}

export interface ValidateInput {
  apps: AppTotals
  budgetNgn: number
  controlNodes: number
  hardwareCostNgn: number
  infra: InfraTotals
  mediaTiGi: number
  minNodeRamGi?: number
  monitoringOn: boolean
  nodeRamGi: number
  nodeTotals: NodeTotals
  replicaCount: number
  selectedAppDeps?: { deps: string[]; id: string; name: string }[]
  totalNodes: number
}

/**
 * Checks a plan and returns every problem, worst first. Nothing here throws:
 * a plan with no nodes at all still returns a readable list of errors.
 * The caller decides the verdict from `fits` (no errors) and the warnings.
 */
export function validatePlan(input: ValidateInput): PlanValidation {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []
  const { nodeTotals } = input
  let effectiveReplica = input.replicaCount

  if (input.totalNodes === 0) {
    errors.push({ detail: 'No nodes in the plan. Pick at least one node.', level: 'error' })
    return { effectiveReplica, errors, fits: false, warnings }
  }

  // --- control plane / quorum ---
  if (input.controlNodes === 0) {
    errors.push({
      detail: 'No control-plane node. A Kubernetes cluster needs at least one node running the control plane.',
      level: 'error',
    })
  } else if (input.controlNodes === 1) {
    warnings.push({
      detail: 'One control node is a single point of failure. If it dies, nothing can be scheduled or changed until it comes back. Three control nodes survive losing one.',
      level: 'warning',
    })
  } else if (input.controlNodes === 2) {
    warnings.push({
      detail: 'Two control nodes buy no fault tolerance: etcd still needs 2 of 2 to agree, so losing either one stops the control plane. Use 1 (cheap) or 3 (survives one failure).',
      level: 'warning',
    })
  }

  // --- workers: something has to run the workloads ---
  // Scheduling model: only nodes with role worker/both run workloads.
  // A plan of control-only nodes schedules nothing.
  if (input.totalNodes > 0 && nodeTotals.workerNodes === 0) {
    errors.push({
      detail: 'No worker nodes. Every node is control-plane only, so nothing can run — give at least one node the worker (or control + worker) role.',
      level: 'error',
    })
  }

  // --- app dependencies: a chain is only as good as its first link ---
  if (input.selectedAppDeps) {
    const selected = new Set(input.selectedAppDeps.map((a) => a.id))
    const names = new Map(input.selectedAppDeps.map((a) => [a.id, a.name]))
    for (const app of input.selectedAppDeps) {
      for (const dep of app.deps) {
        if (!selected.has(dep)) {
          errors.push({
            detail: `${app.name} needs ${names.get(dep) ?? dep} — add it, or drop ${app.name}.`,
            level: 'error',
          })
        }
      }
    }
  }

  // --- replicas vs storage nodes ---
  if (input.totalNodes === 1 && effectiveReplica > 1) {
    effectiveReplica = 1
    warnings.push({
      detail: 'One node cannot hold two copies of anything, so the replica count is forced to 1. Storage has no redundancy on a Solo plan — back it up.',
      level: 'warning',
    })
  }
  if (input.apps.pvcGi > 0 && nodeTotals.storageNodes === 0) {
    errors.push({
      detail: 'The chosen apps need distributed storage, but no node carries a storage disk. Add a storage node (a mini PC with an NVMe) or drop the stateful apps.',
      level: 'error',
    })
  } else if (effectiveReplica > nodeTotals.storageNodes && nodeTotals.storageNodes > 0) {
    errors.push({
      detail: `Replica count ${effectiveReplica} needs ${effectiveReplica} storage nodes, but the plan has ${nodeTotals.storageNodes}. Add storage nodes or lower the replica count.`,
      level: 'error',
    })
  }

  // --- storage fits? ---
  if (nodeTotals.storageNodes > 0) {
    const usable = longhornUsable(nodeTotals.storageRawGi, effectiveReplica)
    const neededGi = input.apps.pvcGi + input.infra.pvcGi
    if (neededGi > usable.practicalGi) {
      errors.push({
        detail: `Storage does not fit: apps and monitoring need ${neededGi} Gi, but the cluster only offers about ${Math.round(usable.practicalGi)} Gi usable (raw ${nodeTotals.storageRawGi} Gi at ${effectiveReplica} replicas, less the reserve). Add storage disks or drop apps.`,
        level: 'error',
      })
    }
  }

  // --- architecture fit ---
  if (input.apps.amd64Only.length > 0 && nodeTotals.amd64Nodes === 0) {
    errors.push({
      detail: `These apps only run on x86_64 and the plan has no x86 node: ${input.apps.amd64Only.join(', ')}. Add an x86 mini PC or drop them.`,
      level: 'error',
    })
  }
  if (input.apps.armDegraded.length > 0 && nodeTotals.amd64Nodes === 0 && nodeTotals.armNodes > 0) {
    warnings.push({
      detail: `${input.apps.armDegraded.join(', ')} run on ARM, but slowly — year-long queries take several times longer on a Pi. Prefer an x86 node for them.`,
      level: 'warning',
    })
  }

  // --- CPU / memory headroom ---
  const totalCpuReqM = input.apps.cpuReqM + input.infra.cpuReqM
  const totalMemReqMi = input.apps.memReqMi + input.infra.memReqMi
  const totalCpuM = nodeTotals.vcpu * 1000
  const totalMemMi = input.nodeRamGi * 1024
  if (totalCpuReqM > totalCpuM) {
    errors.push({
      detail: `CPU is over-reserved: apps ask for ${(totalCpuReqM / 1000).toFixed(2)} cores but the cluster has ${nodeTotals.vcpu} cores. Pods whose requests exceed capacity stay Pending — add vCPU or drop apps.`,
      level: 'error',
    })
  }
  if (totalMemReqMi > totalMemMi) {
    errors.push({
      detail: `Memory does not fit: apps ask for ${(totalMemReqMi / 1024).toFixed(2)} Gi but the cluster has ${input.nodeRamGi} Gi. Add RAM or drop apps.`,
      level: 'error',
    })
  } else if (totalMemReqMi > totalMemMi * 0.85) {
    warnings.push({
      detail: `Memory is tight: apps reserve ${(totalMemReqMi / 1024).toFixed(2)} Gi of ${input.nodeRamGi} Gi (over 85%). One greedy app can starve the rest.`,
      level: 'warning',
    })
  }
  // Limits are not reservations — a pod can burst past them only until it is
  // throttled or OOM-killed — but limits above capacity mean the plan leans
  // on overcommit, so say so instead of staying silent.
  const totalCpuLimM = input.apps.cpuLimM + input.infra.cpuLimM
  const totalMemLimMi = input.apps.memLimMi + input.infra.memLimMi
  if (totalCpuLimM > totalCpuM) {
    warnings.push({
      detail: `CPU limits exceed capacity: apps may burst to ${(totalCpuLimM / 1000).toFixed(2)} cores on a ${nodeTotals.vcpu}-core cluster. Limits are not reservations, so this only bites under load — expect throttling when everything is busy at once.`,
      level: 'warning',
    })
  }
  if (totalMemLimMi > totalMemMi) {
    warnings.push({
      detail: `Memory limits exceed capacity: apps may claim ${(totalMemLimMi / 1024).toFixed(2)} Gi on ${input.nodeRamGi} Gi of RAM. A pod that actually uses its limit gets OOM-killed — keep an eye on the biggest apps.`,
      level: 'warning',
    })
  }

  // --- monitoring weight on small nodes ---
  // Judge the smallest node class that would actually run monitoring, not
  // the cluster average: a 10-node lab averaging 5.6 Gi still has 4 Gi Pis
  // each running the log collector.
  if (input.monitoringOn && nodeTotals.count > 0) {
    const smallestRamGi =
      input.minNodeRamGi ?? input.nodeRamGi / Math.max(input.totalNodes, 1)
    if (smallestRamGi <= 4) {
      warnings.push({
        detail: 'Monitoring is heavy for small nodes: Prometheus alone asks for 2 Gi RAM and the log collector runs on every node. On 4 GB nodes, consider dropping monitoring until the lab grows.',
        level: 'warning',
      })
    }
  }

  // --- media volume ---
  if (input.apps.mediaMounts && input.mediaTiGi <= 0) {
    warnings.push({
      detail: 'Media apps are selected but no shared media volume is sized. Set the media library size (the reference runs 20 Ti on a NAS) or the *arr apps have nowhere to put anything.',
      level: 'warning',
    })
  }

  // --- budget ---
  if (input.budgetNgn > 0 && input.hardwareCostNgn > input.budgetNgn) {
    warnings.push({
      detail: `Over budget: hardware is ₦${input.hardwareCostNgn.toLocaleString('en-NG')} against a ₦${input.budgetNgn.toLocaleString('en-NG')} budget. Drop a node or an app, or pick the cheaper node class.`,
      level: 'warning',
    })
  }

  return { effectiveReplica, errors, fits: errors.length === 0, warnings }
}

// ------------------------------------------------------------ failure notes ---

/** Plain-language failure tolerance for a node count / replica count pair. */
export function failureTolerance(
  controlNodes: number,
  storageNodes: number,
  replicas: number,
): string[] {
  const notes: string[] = []
  if (controlNodes === 0) {
    notes.push('No control node: there is no cluster to lose a node from — add a control-plane node first.')
  } else if (controlNodes >= 3) {
    notes.push('Lose 1 control node: the cluster keeps working (etcd quorum 2 of 3). Lose 2: the API stops answering until one returns.')
  } else if (controlNodes === 1) {
    notes.push('Lose the control node: it is a single point of failure — the whole control plane is down until it comes back. Running pods keep running, but nothing can be scheduled or changed.')
  } else if (controlNodes === 2) {
    notes.push('Lose 1 control node: the control plane stops (etcd needs both). Two control nodes are no safer than one.')
  }
  if (storageNodes >= 2 && replicas >= 2) {
    notes.push(`Lose 1 storage node: every volume survives (${replicas} copies, one left) and rebuilds onto the remaining nodes if space allows. Lose 2: volumes go degraded with a single copy each.`)
  } else if (replicas <= 1) {
    notes.push('Lose the storage node: every volume on it is gone. Replica 1 means no redundancy — the backup is the only copy that matters.')
  }
  return notes
}
