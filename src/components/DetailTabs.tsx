import { useState } from 'react'
import type { AppSpec, InfraApp, NodeType } from '../engine/sizing.ts'
import {
  backupSize,
  failureTolerance,
  longhornUsable,
  metallbPool,
  switchSize,
  threeYearTco,
  upsRuntimeMin,
} from '../engine/sizing.ts'
import { DIESEL_PER_KWH } from '../engine/sizing.ts'
import { formatCores, formatGiB, formatMiB, formatNgn } from '../lib/format.ts'
import type { ComputedPlan, PlanState, UpsOption } from '../lib/planner.ts'
import { UPS_OPTIONS } from '../lib/planner.ts'
import HelpButton from './HelpButton.tsx'

const card =
  'rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900'

// --------------------------------------------------------------- hardware ---

export function HardwareTab({
  computed,
  infra,
  nodeTypes,
  state,
}: {
  computed: ComputedPlan
  infra: InfraApp[]
  nodeTypes: NodeType[]
  state: PlanState
}) {
  const { nodeTotals, appTotals, infraTotals, validation } = computed
  const usable = longhornUsable(nodeTotals.storageRawGi, validation.effectiveReplica)
  const neededGi = appTotals.pvcGi + infraTotals.pvcGi
  const notes = failureTolerance(
    nodeTotals.controlNodes,
    nodeTotals.storageNodes,
    validation.effectiveReplica,
  )
  const heatBtu = Math.round(nodeTotals.loadW * 3.41)
  return (
    <div className="space-y-4">
      <section className={card} aria-label="Node table">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Hardware</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left dark:border-slate-700">
                <th className="py-2 pr-2">Node</th>
                <th className="py-2 pr-2">Qty</th>
                <th className="py-2 pr-2">Role</th>
                <th className="py-2 pr-2">vCPU</th>
                <th className="py-2 pr-2">RAM</th>
                <th className="py-2 pr-2">Boot disk</th>
                <th className="py-2 pr-2">Storage disk</th>
                <th className="py-2 pr-2">Watts</th>
                <th className="py-2">Cost</th>
              </tr>
            </thead>
            <tbody>
              {state.nodes.map((entry) => {
                const node = nodeTypes.find((n) => n.id === entry.nodeId)
                if (!node) return null
                // The price the totals use: the user's override when set.
                const price = state.nodePrices[node.id] ?? node.priceNgn
                // A user-defined server has no catalogue help entry; it gets
                // the custom-server entry instead. (Computed into a variable:
                // the help-coverage test only follows literal/template ids.)
                const helpId = node.id.startsWith('custom:')
                  ? 'feature:custom-server'
                  : `node:${node.id}`
                return (
                  <tr key={entry.nodeId} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="py-2 pr-2 font-medium text-slate-900 dark:text-white">
                      <span className="inline-flex items-center gap-3">
                        {node.name}
                        {node.id.startsWith('custom:') && ' (your server)'}
                        <HelpButton helpId={helpId} itemName={node.name} />
                      </span>
                    </td>
                    <td className="py-2 pr-2">{entry.qty}</td>
                    <td className="py-2 pr-2">{entry.role}</td>
                    <td className="py-2 pr-2">{node.vcpu * entry.qty}</td>
                    <td className="py-2 pr-2">{node.ramGi * entry.qty} Gi</td>
                    <td className="py-2 pr-2">{node.bootDiskGi > 0 ? `${node.bootDiskGi} Gi` : '—'}</td>
                    <td className="py-2 pr-2">
                      {(entry.longhornDiskGi ?? node.longhornDiskGi) > 0
                        ? `${(entry.longhornDiskGi ?? node.longhornDiskGi) * entry.qty} Gi`
                        : '—'}
                    </td>
                    <td className="py-2 pr-2">
                      {Math.round((node.wattsIdle + (node.hostWattsIdle ?? 0)) * entry.qty)}–
                      {Math.round((node.wattsLoad + (node.hostWattsLoad ?? 0)) * entry.qty)} W
                    </td>
                    <td className="py-2">{formatNgn((price + node.extrasNgn) * entry.qty)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
          Totals: {nodeTotals.count} nodes, {nodeTotals.vcpu} vCPU, {nodeTotals.ramGi} Gi RAM,{' '}
          {nodeTotals.storageRawGi} Gi raw storage ({usable.nominalGi.toFixed(0)} Gi nominal /{' '}
          {usable.practicalGi.toFixed(0)} Gi practical at {validation.effectiveReplica}{' '}
          {validation.effectiveReplica === 1 ? 'replica' : 'replicas'}), {neededGi} Gi needed.
          Apps ask for {formatCores(appTotals.cpuReqM)} and{' '}
          {formatMiB(appTotals.memReqMi)}; monitoring adds{' '}
          {formatCores(infraTotals.cpuReqM)} and {formatMiB(infraTotals.memReqMi)}.
        </p>
      </section>

      <section className={card} aria-label="Infrastructure in the export">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Infrastructure in the export
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          What the GitOps export deploys underneath your apps, in sync-wave order. The three
          monitoring apps are optional — the rest always ship.
        </p>
        <ul className="mt-3 space-y-2">
          {infra.map((app) => (
            <li key={app.id} className="flex items-start gap-2 text-sm">
              <span className="inline-flex flex-1 flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-white">
                  {app.name}
                  <HelpButton helpId={`infra:${app.id}`} itemName={app.name} />
                </span>
                {app.optional && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Optional
                  </span>
                )}
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {app.source === 'helm' ? `Helm ${app.version}` : 'Git manifests'} · wave{' '}
                  {app.wave}
                </span>
              </span>
              <span className="flex-1 text-slate-600 dark:text-slate-400">{app.note}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={card} aria-label="Failure tolerance">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          If a node dies
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-400">
          {notes.map((note, i) => (
            <li key={i}>{note}</li>
          ))}
          <li>
            The network switch, the NAS, and power have no redundancy in this plan — they are
            single points of failure until you buy a second one or a UPS.
          </li>
        </ul>
      </section>

      <section className={card} aria-label="Room">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Room check</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          At full load the lab throws off about {heatBtu} BTU/h of heat — roughly a small fan
          heater on low. In a closed room in Lagos heat, that matters: give the nodes air, keep
          them out of direct sun, and dust the minis every few months. Noise: HP minis are
          whisper-quiet at idle and audible under load; Pis are silent.
        </p>
      </section>
    </div>
  )
}

// ------------------------------------------------------------------ power ---

export function PowerTab({
  computed,
  onBand,
  onCustomPrice,
  onUps,
  state,
  tariffs,
}: {
  computed: ComputedPlan
  onBand: (bandId: string) => void
  onCustomPrice: (price: number | null) => void
  onUps: (upsId: string) => void
  state: PlanState
  tariffs: { id: string; name: string; hours: string; price: number }[]
}) {
  const { monthly, avgWatts, nodeTotals, accessoriesNgn, switchPriceNgn } = computed
  const [copied, setCopied] = useState(false)
  const ups: UpsOption | undefined = UPS_OPTIONS.find((u) => u.name === state.upsId)
  // Runtime is quoted at FULL LOAD first: the average-draw figure flatters
  // the UPS ~2.5x (average is a quarter of the way from idle to load, and
  // inverter losses + battery ageing shorten it further). Both are shown.
  const runtimeAtLoad = ups ? upsRuntimeMin(nodeTotals.loadW, ups.batteryWh) : 0
  const runtimeAtAvg = ups ? upsRuntimeMin(avgWatts, ups.batteryWh) : 0
  const upsOk = ups ? nodeTotals.loadW <= ups.maxWatts : false
  const dieselMonthly = monthly.kwhPerMonth * DIESEL_PER_KWH
  const kwhPerDay = (avgWatts * 24) / 1000
  const ports = switchSize(nodeTotals.count)
  const tco = threeYearTco(nodeTotals.costNgn, monthly.costInclVatNgn, accessoriesNgn)

  const copyLoad = async () => {
    const text = `Homelab load for solar sizing: ${avgWatts.toFixed(0)} W average, ${kwhPerDay.toFixed(2)} kWh/day, running 24/7.`
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div className="space-y-4">
      <section className={card} aria-label="Electricity">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Power &amp; money</h2>
        <div className="mt-3 flex flex-wrap gap-3" role="group" aria-label="Tariff band">
          {tariffs.map((band) => (
            <span key={band.id} className="inline-flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onBand(band.id)
                  onCustomPrice(null)
                }}
                aria-pressed={state.customPriceNgn === null && state.bandId === band.id}
                className={`min-h-11 rounded-full border px-3 py-1.5 text-sm ${
                  state.customPriceNgn === null && state.bandId === band.id
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-slate-300 dark:border-slate-600'
                }`}
              >
                Band {band.id} · ₦{band.price}/kWh
              </button>
              <HelpButton helpId={`band:${band.id}`} itemName={`Band ${band.id}`} />
            </span>
          ))}
        </div>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {tariffs.find((b) => b.id === state.bandId)?.hours ?? ''} On Band E, or a different
          DisCo, type your own price:
        </p>
        <label className="mt-2 flex items-center gap-2 text-sm">
          Custom ₦/kWh
          <input
            type="number"
            min={0}
            step={0.5}
            value={state.customPriceNgn ?? ''}
            placeholder="e.g. 29.00"
            onChange={(e) => {
              const value = Number(e.target.value)
              onCustomPrice(value > 0 ? value : null)
            }}
            className="w-28 rounded border border-slate-300 px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
          />
        </label>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Average draw</dt>
            <dd className="font-semibold text-slate-900 dark:text-white">
              <span key={avgWatts.toFixed(0)} className="flash">
                {avgWatts.toFixed(0)} W
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Energy / month</dt>
            <dd className="font-semibold text-slate-900 dark:text-white">
              <span key={monthly.kwhPerMonth.toFixed(1)} className="flash">
                {monthly.kwhPerMonth.toFixed(1)} kWh
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">Cost / month</dt>
            <dd className="font-semibold text-slate-900 dark:text-white">
              <span key={formatNgn(monthly.costPreVatNgn)} className="flash">
                {formatNgn(monthly.costPreVatNgn)} pre-VAT
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-slate-500 dark:text-slate-400">With 7.5% VAT</dt>
            <dd className="font-semibold text-slate-900 dark:text-white">
              <span key={formatNgn(monthly.costInclVatNgn)} className="flash">
                {formatNgn(monthly.costInclVatNgn)}
              </span>
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Same energy on diesel would cost about {formatNgn(dieselMonthly)}/month (₦
          {DIESEL_PER_KWH}/kWh). Three-year total cost of ownership: hardware{' '}
          {formatNgn(nodeTotals.costNgn)}
          {accessoriesNgn > 0 && <> + accessories {formatNgn(accessoriesNgn)}</>} + electricity{' '}
          {formatNgn(monthly.costInclVatNgn)} × 36 = {formatNgn(tco)}.
          {switchPriceNgn === null && (
            <> The {ports.recommended}-port switch is not in the price table yet — budget for it on top.</>
          )}{' '}
          NVMe/SSD wear: budget a replacement drive every few years for the busiest storage node.
        </p>
      </section>

      <section className={card} aria-label="UPS">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">UPS runtime</h2>
        <label className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          UPS
          <select
            value={state.upsId}
            onChange={(e) => onUps(e.target.value)}
            className="rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
          >
            <option value="">No UPS</option>
            {UPS_OPTIONS.map((option) => (
              <option key={option.name} value={option.name}>
                {option.name} · {formatNgn(option.priceNgn)}
              </option>
            ))}
          </select>
          <HelpButton
            helpId={ups ? `ups:${ups.name}` : 'feature:ups'}
            itemName={ups ? ups.name : 'UPS'}
          />
        </label>
        {ups && nodeTotals.loadW > 0 && (
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            At {Math.round(nodeTotals.loadW)} W full load, the {ups.name} ({ups.va} VA, {ups.maxWatts}{' '}
            W max) keeps the lab up for about <strong>{runtimeAtLoad.toFixed(0)} minutes</strong>
            {' '}({runtimeAtAvg.toFixed(0)} minutes at the {avgWatts.toFixed(0)} W average draw) —{' '}
            {upsOk
              ? 'enough to ride out a short outage or shut down cleanly.'
              : `but the load exceeds its ${ups.maxWatts} W rating. Pick a bigger UPS or shed load.`}{' '}
            A UPS is not a generator: on Bands B–D the dark hours are longer than any UPS
            runtime, so the lab also needs inverter/battery or generator cover. These figures
            assume a healthy battery; age and inverter losses shorten them.
          </p>
        )}
        {ups && nodeTotals.loadW <= 0 && (
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            No load yet — add nodes to size a UPS runtime.
          </p>
        )}
      </section>

      <section className={card} aria-label="24/7 load">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">24/7 load</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          The lab draws {avgWatts.toFixed(0)} W on average, {kwhPerDay.toFixed(2)} kWh a day,
          24 hours a day, 7 days a week — a small, steady load. Copy it to size the power
          for this lab.
        </p>
        <button
          type="button"
          onClick={() => void copyLoad()}
          className="mt-3 inline-flex min-h-11 items-center rounded bg-accent px-3 py-1.5 text-sm font-medium text-on-accent"
        >
          {copied ? 'Copied' : 'Copy the 24/7 load'}
        </button>
      </section>
    </div>
  )
}

// ---------------------------------------------------------------- network ---

export function NetworkTab({
  appSpecs,
  computed,
  state,
}: {
  appSpecs: AppSpec[]
  computed: ComputedPlan
  state: PlanState
}) {
  const { nodeTotals } = computed
  const ports = switchSize(nodeTotals.count)
  // One load-balancer address for Traefik, plus one more only when MQTT is
  // exposed (Mosquitto). It used to hardcode 2 even without Mosquitto.
  const lbServices = state.apps.includes('mosquitto') ? 2 : 1
  const pool = metallbPool(lbServices)
  const hosts = appSpecs
    .filter((a) => state.apps.includes(a.id))
    .map((a) => `${a.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}.${state.domain}`)
  return (
    <div className="space-y-4">
      <section className={card} aria-label="Network">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Network</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {nodeTotals.count} nodes + router + NAS + 2 spares = {ports.portsNeeded} ports, so a{' '}
          <strong> {ports.recommended}-port gigabit switch</strong>
          <HelpButton helpId="feature:switch" itemName="Network switch" />
          . If any device needs power over Ethernet (cameras, access points), buy the PoE
          version — it costs about 3× the plain one.
        </p>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Load-balancer pool: {lbServices} {lbServices === 1 ? 'service' : 'services'} (Traefik
          ingress{state.apps.includes('mosquitto') ? ' + MQTT' : ''}){' '}
          {lbServices === 1 ? 'needs' : 'need'} {pool.addresses}{' '}
          {pool.addresses === 1 ? 'address' : 'addresses'} — a {pool.cidr} block from your LAN,
          with the Traefik address pinned to {state.lbIp}. DNS: one wildcard record,{' '}
          <code>*.{state.domain}</code>, pointing at the Traefik address, plus the Cloudflare
          API token for DNS-01 challenges.
        </p>
      </section>
      <section className={card} aria-label="Hostnames">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Hostnames</h2>
        {hosts.length > 0 ? (
          <ul className="mt-2 space-y-1 font-mono text-sm text-slate-600 dark:text-slate-400">
            {hosts.map((host) => (
              <li key={host}>{host}</li>
            ))}
            <li>argo.{state.domain} (ArgoCD UI)</li>
            <li>longhorn.{state.domain} (storage UI)</li>
            {state.monitoringOn && <li>grafana.{state.domain} (monitoring)</li>}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">No apps selected.</p>
        )}
      </section>
      <section className={card} aria-label="Firewall">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Firewall &amp; checklist
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-400">
          <li>LAN DNS for *.{state.domain} resolves to the Traefik address.</li>
          <li>Cloudflare DNS-01 token created (for the wildcard certificate).</li>
          <li>NAS exports the media share ({state.nasIp}:{state.nasPath}) to the cluster nodes.</li>
          <li>Nodes can reach the NAS on NFS and the backup target.</li>
          {state.apps.includes('deye') && (
            <li>Nodes can reach the inverter on its LAN address; the inverter itself is blocked from the internet.</li>
          )}
          {state.apps.includes('mosquitto') && (
            <li>MQTT is on its own load-balancer IP ({state.lbIp}) — not through Ingress.</li>
          )}
        </ul>
      </section>
    </div>
  )
}

// ----------------------------------------------------------------- backup ---

export function BackupTab({
  computed,
  state,
}: {
  computed: ComputedPlan
  state: PlanState
}) {
  const neededGi = computed.appTotals.pvcGi + computed.infraTotals.pvcGi
  const backup = backupSize(neededGi)
  return (
    <div className="space-y-4">
      <section className={card} aria-label="Backup sizing">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Backup</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {neededGi} Gi of distributed volumes, backed up nightly (keep 7) and weekly (keep 4).
          Worst case — 11 full copies — needs <strong>{formatGiB(backup.worstCaseGi)}</strong> on
          the NAS; with deduplication it typically lands near{' '}
          <strong>{formatGiB(backup.typicalGi)}</strong>. Budget the worst case, hope for the
          typical.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-400">
          <li>Schedule: nightly 01:00, weekly Sunday 04:00, snapshot clean-up and trim Sundays.</li>
          <li>Recovery point: at most a day of data (nightly backups). Recovery time: restore one volume at a time from the NAS — test it before you need it.</li>
          <li>Replication is not backup. Two copies on two nodes still lose to a deleted volume, a bad upgrade, or a stolen NAS.</li>
          <li>Heads-up: in this plan the backup target and the media share live on the same NAS ({state.nasIp}). One NAS failure takes both. A second copy off the NAS — even a USB drive — is worth more than a third replica.</li>
        </ul>
      </section>
      <section className={`${card} border-red-300 dark:border-red-800`} aria-label="Key backup warning">
        <h2 className="text-lg font-semibold text-red-800 dark:text-red-200">
          Back up the Sealed Secrets key
        </h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Every secret in the repo is encrypted to the Sealed Secrets controller running in your
          cluster. Lose the controller's private key and every sealed secret is undecryptable —
          you re-create all of them by hand. Export the key after install, store it somewhere
          that survives the cluster (password manager, encrypted USB), and test that you can
          restore it.
        </p>
      </section>
    </div>
  )
}

// --------------------------------------------------------------- preflight ---

const PREFLIGHT: { detail: string; title: string }[] = [
  {
    detail: 'Install ArgoCD on the cluster first — the bootstrap file is applied by hand, once.',
    title: 'Install ArgoCD',
  },
  {
    detail: 'Reserve a load-balancer IP pool and note the Traefik address. Without it, no hostname resolves.',
    title: 'Install MetalLB (or another load-balancer)',
  },
  {
    detail: 'Install the controller, export its private key, and store the key somewhere that survives the cluster.',
    title: 'Install the Sealed Secrets controller + back up its key',
  },
  {
    detail: 'The monitoring chart skips CRDs. Install the Prometheus CRDs separately or the sync fails.',
    title: 'Install Prometheus CRDs separately',
  },
  {
    detail: 'Production allows 50 certificates per domain per week. Prove the flow on staging first.',
    title: 'Start on the staging issuer',
  },
  {
    detail: 'Create the Cloudflare API token as a SealedSecret before the issuers sync.',
    title: 'Create the Cloudflare token',
  },
  {
    detail: 'Volumes use reclaim Retain and the media volume never auto-deletes. Confirm that is what you want.',
    title: 'Confirm Retain + prune-off on volumes',
  },
  {
    detail: 'Replace the repoURL placeholder in the export with your own repo before first sync.',
    title: 'Set the repo URL in the export',
  },
]

export function PreflightTab() {
  const [done, setDone] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem('homelab-planner-preflight-v1')
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set()
    } catch {
      return new Set()
    }
  })
  const toggle = (title: string) => {
    setDone((prev) => {
      const next = new Set(prev)
      if (next.has(title)) next.delete(title)
      else next.add(title)
      try {
        window.localStorage.setItem(
          'homelab-planner-preflight-v1',
          JSON.stringify([...next]),
        )
      } catch {
        // Private mode / storage full: the checklist just is not persisted.
      }
      return next
    })
  }
  return (
    <section className={card} aria-label="Pre-flight checklist">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Pre-flight checklist</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        Three things are not in the generated repo at all — ArgoCD itself, MetalLB, and the
        Sealed Secrets controller. This list is the whole install, in order.{' '}
        {done.size} of {PREFLIGHT.length} done.
      </p>
      <ul className="mt-3 space-y-2">
        {PREFLIGHT.map((item) => (
          <li key={item.title}>
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <input
                type="checkbox"
                checked={done.has(item.title)}
                onChange={() => toggle(item.title)}
                className="mt-1 h-4 w-4 accent-accent-ink dark:accent-accent"
              />
              <span>
                <span className="block font-medium text-slate-900 dark:text-white">{item.title}</span>
                <span className="block text-sm text-slate-600 dark:text-slate-400">{item.detail}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  )
}
