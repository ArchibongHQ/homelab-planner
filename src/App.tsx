import { useEffect, useMemo, useState } from 'react'
import AppPicker from './components/AppPicker.tsx'
import { BackupTab, HardwareTab, NetworkTab, PowerTab, PreflightTab } from './components/DetailTabs.tsx'
import HelpButton from './components/HelpButton.tsx'
import NodePicker from './components/NodePicker.tsx'
import PricesPage from './components/PricesPage.tsx'
import VerdictCard from './components/VerdictCard.tsx'
import appsData from './data/apps.json'
import infraData from './data/infra.json'
import nodesData from './data/nodes.json'
import pricesData from './data/prices.json'
import tariffsData from './data/tariffs.json'
import tiersData from './data/tiers.json'
import type { AppSpec, InfraApp, NodeType, PlanNode, TierPreset } from './engine/sizing.ts'
import { daysSinceIso, formatIsoDate } from './lib/format.ts'
import { generateGitops, isValidDomain, isValidIpv4 } from './lib/gitops.ts'
import { buildReportHtml } from './lib/report.ts'
import { decodePlan, parseSharedPlan, planToUrl } from './lib/share.ts'
import type { SharedPlan } from './lib/share.ts'
import { buildZip } from './lib/zip.ts'
import type { Catalogue, PlanState } from './lib/planner.ts'
import {
  MAX_CUSTOM_NODES,
  applyTier,
  computePlan,
  customNodeToNodeType,
  defaultState,
  stateFromShared,
  stateToShared,
} from './lib/planner.ts'

const nodeTypes = nodesData.nodes as NodeType[]
const appSpecs = appsData.apps as AppSpec[]
const infraApps = infraData.apps as InfraApp[]
const tiers = tiersData.tiers as TierPreset[]
const tariffs = tariffsData.bands as { id: string; name: string; hours: string; price: number }[]

const MONITORING_IDS = ['kube-prometheus-stack', 'loki-stack', 'alloy']
const BASE_INFRA_IDS = infraApps.filter((a) => !a.optional).map((a) => a.id)

type Tab = 'plan' | 'hardware' | 'power' | 'network' | 'backup' | 'preflight' | 'prices'

const TABS: { id: Tab; label: string }[] = [
  { id: 'plan', label: 'Planner' },
  { id: 'hardware', label: 'Hardware' },
  { id: 'power', label: 'Power & money' },
  { id: 'network', label: 'Network' },
  { id: 'backup', label: 'Backup' },
  { id: 'preflight', label: 'Pre-flight' },
  { id: 'prices', label: 'Prices' },
]

const STORAGE_KEY = 'homelab-planner-state-v1'

/**
 * The plan saved in this browser, if any. A corrupt saved plan is reported
 * as corrupt (with a notice) instead of silently discarding it for defaults
 * — the same treatment a malformed ?plan= link already gets.
 */
function loadPersisted(): { corrupt: boolean; plan: SharedPlan | null } {
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return { corrupt: false, plan: null }
  }
  if (raw === null) return { corrupt: false, plan: null }
  const plan = parseSharedPlan(raw)
  return plan === null ? { corrupt: true, plan: null } : { corrupt: false, plan }
}

/**
 * Starting plan, in priority order: a ?plan= share link, then the plan
 * saved in this browser, then the Trio default. A present-but-unreadable
 * link and an unknown tariff band each surface a notice instead of failing
 * silently — the user sees defaults and knows why.
 */
function initialPlan(): { notice: string; state: PlanState } {
  const fallback = defaultState(tiers, [...BASE_INFRA_IDS, ...MONITORING_IDS])
  const knownBands = tariffs.map((b) => b.id)
  const params = new URL(window.location.href).searchParams
  const rawParam = params.get('plan')
  const shared = decodePlan(rawParam)
  if (rawParam !== null && !shared) {
    return { notice: 'Share link could not be read — showing defaults.', state: fallback }
  }
  const saved = loadPersisted()
  const source = shared ?? saved.plan
  if (!source) {
    // No usable plan from either source. A corrupt saved plan gets its
    // notice here — the notices below only run when a plan was restored.
    return {
      notice:
        !shared && saved.corrupt ? 'Saved plan could not be read — showing defaults.' : '',
      state: fallback,
    }
  }
  const restored = stateFromShared(
    source,
    tiers,
    nodeTypes.map((n) => n.id),
    appSpecs.map((a) => a.id),
    infraApps.map((a) => a.id),
    knownBands,
  )
  if (restored.infra.length === 0) {
    restored.infra = [...BASE_INFRA_IDS, ...(restored.monitoringOn ? MONITORING_IDS : [])]
  }
  // Notices, not silent corrections: the user sees defaults and knows why.
  const notices: string[] = []
  if (shared && !knownBands.includes(shared.bandId)) {
    notices.push('Share link had an unknown tariff band — using Band A.')
  }
  const droppedCustom = (shared?.customNodes?.length ?? 0) - restored.customNodes.length
  if (shared && droppedCustom > 0) {
    notices.push(
      `Share link had ${droppedCustom} of your own servers the planner could not keep (max ${MAX_CUSTOM_NODES}) — showing the rest.`,
    )
  }
  return { notice: notices.join(' '), state: restored }
}

export default function App() {
  const [initial] = useState(initialPlan)
  const [state, setState] = useState<PlanState>(initial.state)
  const [tab, setTab] = useState<Tab>('plan')
  const [status, setStatus] = useState(initial.notice)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', state.darkMode)
  }, [state.darkMode])

  // Persist the plan in this browser so a refresh keeps it (dark mode,
  // custom prices and UPS choice included — they are part of the share
  // round-trip). A share link always wins over the saved plan on load.
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stateToShared(state)))
    } catch {
      // Private mode / storage full: the plan just is not persisted.
    }
  }, [state])

  const update = (patch: Partial<PlanState>) => {
    setState((prev) => ({ ...prev, ...patch }))
  }

  const catalogue: Catalogue = useMemo(() => {
    const band = tariffs.find((b) => b.id === state.bandId) ?? tariffs[0]
    return { apps: appSpecs, bandPrice: band.price, infra: infraApps, nodes: nodeTypes }
  }, [state.bandId])

  // Catalogue nodes plus the user's own servers, as plain node types — the
  // hardware table and the report look nodes up in this list.
  const mergedNodes = useMemo(
    () => [...nodeTypes, ...state.customNodes.map(customNodeToNodeType)],
    [state.customNodes],
  )

  const computed = useMemo(() => computePlan(state, catalogue), [state, catalogue])

  // Prices freshness (C-3): the checked date's age, shown on the Prices
  // tab and in the footer so a stale snapshot never reads as current.
  const priceAgeDays = daysSinceIso(pricesData.checked)

  const handleTier = (tierId: string) => {
    if (tierId === 'custom') {
      update({ tierId: 'custom' })
      return
    }
    const preset = applyTier(tierId, tiers)
    if (preset) {
      // A tier replaces the whole node list: say so when the user's own
      // servers drop out of the plan (their definitions are kept below).
      const droppedCustom = state.nodes.filter((n) => n.nodeId.startsWith('custom:')).length
      update({
        apps: preset.apps,
        nodes: preset.nodes,
        replicaCount: preset.replicaCount,
        tierId,
      })
      if (droppedCustom > 0) {
        const tierName = tiers.find((t) => t.id === tierId)?.name ?? tierId
        setStatus(
          `Switched to ${tierName} — your own server${droppedCustom > 1 ? 's' : ''} left the plan (their definitions are kept under "Your own servers").`,
        )
      }
    }
  }

  const handleNodes = (nodes: PlanNode[]) => {
    update({ nodes, tierId: 'custom' })
  }

  const toggleApp = (appId: string) => {
    const apps = state.apps.includes(appId)
      ? state.apps.filter((id) => id !== appId)
      : [...state.apps, appId]
    update({ apps, tierId: 'custom' })
  }

  const toggleMonitoring = (on: boolean) => {
    const infra = on
      ? [...new Set([...state.infra, ...MONITORING_IDS])]
      : state.infra.filter((id) => !MONITORING_IDS.includes(id))
    update({ infra, monitoringOn: on })
  }

  const copyLink = async () => {
    const base = window.location.href.split('?')[0]
    const url = planToUrl(base, stateToShared(state))
    // A share link with custom servers is longer; over ~2,000 characters
    // some apps truncate it, so warn instead of producing a silent dud.
    const longLink = url.length > 2000
    try {
      await navigator.clipboard.writeText(url)
      setStatus(
        longLink
          ? `Share link copied — but it is long (${url.length.toLocaleString()} characters), so some apps may truncate it.`
          : 'Share link copied — it restores this exact plan.',
      )
    } catch {
      setStatus('Copy failed in this browser — the link is in the address bar after you share it.')
      window.history.replaceState(null, '', url)
    }
  }

  const downloadZip = () => {
    // Validate before generating: the export sanitizes as a backstop, but a
    // bad value here is a user typo, not an attack — say so and stop.
    if (!isValidDomain(state.domain)) {
      setStatus('Domain does not look valid — check it before exporting (e.g. home.example).')
      return
    }
    if (!isValidIpv4(state.nasIp)) {
      setStatus('NAS IP is not a valid IPv4 address — check it before exporting.')
      return
    }
    if (!isValidIpv4(state.lbIp)) {
      setStatus('Load-balancer IP is not a valid IPv4 address — check it before exporting.')
      return
    }
    try {
      const files = generateGitops({
        appSpecs,
        appTotals: computed.appTotals,
        avgWatts: computed.avgWatts,
        effectiveReplica: computed.validation.effectiveReplica,
        infraApps,
        infraTotals: computed.infraTotals,
        nodeTotals: computed.nodeTotals,
        pricePerKwh: computed.effectivePrice,
        state,
      })
      const zip = buildZip(files)
      const blob = new Blob([zip as unknown as BlobPart], { type: 'application/zip' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'homelab-gitops.zip'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      // Revoking synchronously after click() can cancel the download in
      // some browsers; give it a second.
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setStatus(`GitOps export downloaded — ${files.length} files. Replace the repoURL placeholder before first sync.`)
    } catch (error) {
      setStatus(
        `GitOps export failed: ${error instanceof Error ? error.message : 'unknown error'}. Nothing was downloaded.`,
      )
    }
  }

  const printReport = () => {
    const warnings = [
      ...computed.validation.errors.map((i) => i.detail),
      ...computed.validation.warnings.map((i) => i.detail),
    ]
    const html = buildReportHtml({
      appNames: appSpecs.filter((a) => state.apps.includes(a.id)).map((a) => a.name),
      appTotals: computed.appTotals,
      avgWatts: computed.avgWatts,
      effectiveReplica: computed.validation.effectiveReplica,
      infraTotals: computed.infraTotals,
      nodeTotals: computed.nodeTotals,
      nodeTypes: mergedNodes,
      pricePerKwh: computed.effectivePrice,
      state,
      warnings,
    })
    const win = window.open('', '_blank')
    if (!win) {
      setStatus('Pop-up blocked — allow pop-ups for this site, then try again.')
      return
    }
    win.document.write(html)
    win.document.close()
    win.focus()
    win.print()
    setStatus('Report opened — use your browser’s “Save as PDF” destination.')
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <a
        href="#planner-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:text-slate-900"
      >
        Skip to main content
      </a>
      <header className="no-print border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Homelab Planner</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              by ArchibongHQ · Pick nodes and apps, get the hardware, storage, power and cost —
              plus a GitOps repo to build it from.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => update({ darkMode: !state.darkMode })}
              aria-label={state.darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex min-h-11 items-center rounded border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-600"
            >
              {state.darkMode ? 'Light' : 'Dark'}
            </button>
            <button
              type="button"
              onClick={() => void copyLink()}
              className="inline-flex min-h-11 items-center rounded bg-slate-800 px-3 py-1.5 text-sm font-medium text-white dark:bg-slate-200 dark:text-slate-900"
            >
              Copy share link
            </button>
            <button
              type="button"
              onClick={downloadZip}
              className="inline-flex min-h-11 items-center rounded bg-accent px-3 py-1.5 text-sm font-medium text-on-accent"
            >
              GitOps ZIP
            </button>
            <button
              type="button"
              onClick={printReport}
              className="inline-flex min-h-11 items-center rounded bg-accent px-3 py-1.5 text-sm font-medium text-on-accent"
            >
              PDF report
            </button>
          </div>
        </div>
        {status && (
          <p className="mx-auto max-w-6xl px-4 pb-3 text-sm text-accent-ink dark:text-accent" role="status">
            {status}
          </p>
        )}
      </header>

      <main id="planner-main" tabIndex={-1} className="mx-auto max-w-6xl space-y-4 px-4 py-4">
        <VerdictCard
          apps={appSpecs}
          catalogue={catalogue}
          computed={computed}
          onApplyTier={handleTier}
          onRemoveApp={toggleApp}
          state={state}
          tiers={tiers}
        />

      <div className="no-print relative">
        <nav className="planner-tabs pb-1" aria-label="Sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium ${
                tab === t.id
                  ? 'bg-accent text-on-accent'
                  : 'bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div aria-hidden="true" className="planner-tabs-fade absolute top-0 right-0 h-full w-4" />
      </div>

        {tab === 'plan' && (
          <div className="space-y-4">
            <NodePicker
              nodes={nodeTypes}
              onCustomNodesChange={(customNodes) => update({ customNodes })}
              onNodesChange={handleNodes}
              onPriceChange={(nodeId, price) => {
                const nodePrices = { ...state.nodePrices }
                if (price === null) delete nodePrices[nodeId]
                else nodePrices[nodeId] = price
                update({ nodePrices })
              }}
              onTier={handleTier}
              state={state}
              tiers={tiers}
            />
            <AppPicker apps={appSpecs} onToggle={toggleApp} selected={state.apps} />

            <section className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
              <h2 className="text-lg font-semibold">3 · Settings</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  Domain
                  <input
                    type="text"
                    value={state.domain}
                    onChange={(e) => update({ domain: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                  />
                  <span className="text-xs text-slate-500 dark:text-slate-400">Hostnames become app.{state.domain || '…'}</span>
                </label>
                <label className="text-sm">
                  Budget (₦)
                  <input
                    type="number"
                    min={0}
                    step={100000}
                    value={state.budgetNgn}
                    onChange={(e) => update({ budgetNgn: Math.max(0, Number(e.target.value) || 0) })}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                  />
                </label>
                <label className="text-sm">
                  LAN (CIDR)
                  <input
                    type="text"
                    value={state.lanCidr}
                    onChange={(e) => update({ lanCidr: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                  />
                </label>
                <label className="text-sm">
                  Load-balancer IP
                  <input
                    type="text"
                    value={state.lbIp}
                    onChange={(e) => update({ lbIp: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                  />
                </label>
                <label className="text-sm">
                  NAS IP
                  <input
                    type="text"
                    value={state.nasIp}
                    onChange={(e) => update({ nasIp: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                  />
                </label>
                <label className="text-sm">
                  NAS media path
                  <input
                    type="text"
                    value={state.nasPath}
                    onChange={(e) => update({ nasPath: e.target.value })}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                  />
                </label>
                <label className="text-sm">
                  Shared media volume (Ti)
                  <input
                    type="range"
                    min={1}
                    max={40}
                    step={1}
                    value={state.mediaTi}
                    onChange={(e) => update({ mediaTi: Number(e.target.value) })}
                    className="mt-1 w-full"
                  />
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {state.mediaTi} Ti — the reference runs 20 Ti on a NAS
                  </span>
                </label>
                <label className="text-sm">
                  Storage replicas
                  <select
                    value={state.replicaCount}
                    onChange={(e) => update({ replicaCount: Number(e.target.value) })}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                  >
                    <option value={1}>1 — no redundancy</option>
                    <option value={2}>2 — survives one storage node</option>
                    <option value={3}>3 — survives two storage nodes</option>
                  </select>
                </label>
                <label className="text-sm">
                  InfluxDB retention (days)
                  <input
                    type="number"
                    min={7}
                    max={3650}
                    step={30}
                    value={state.retentionDays}
                    onChange={(e) => update({ retentionDays: Math.max(7, Number(e.target.value) || 90) })}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                  />
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    The raw solar bucket grows without bound unless you set this.
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={state.monitoringOn}
                    onChange={(e) => toggleMonitoring(e.target.checked)}
                    className="mt-1 h-4 w-4 accent-accent-ink dark:accent-accent"
                  />
                  <span>
                    Monitoring (Prometheus + Loki + log collector)
                    <HelpButton helpId="feature:monitoring" itemName="Monitoring" />
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      Heavy: Prometheus alone asks for 2 Gi RAM. Drop it on a 1-node or Pi-only lab.
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400">
                      {infraApps.find((a) => a.id === 'kube-prometheus-stack')?.optionalNote}
                    </span>
                  </span>
                </label>
              </div>
            </section>
          </div>
        )}

        {tab === 'hardware' && (
          <HardwareTab computed={computed} infra={infraApps} nodeTypes={mergedNodes} state={state} />
        )}
        {tab === 'power' && (
          <PowerTab
            computed={computed}
            onBand={(bandId) => update({ bandId })}
            onCustomPrice={(price) => update({ customPriceNgn: price })}
            onUps={(upsId) => update({ upsId })}
            state={state}
            tariffs={tariffs}
          />
        )}
        {tab === 'network' && <NetworkTab appSpecs={appSpecs} computed={computed} state={state} />}
        {tab === 'backup' && <BackupTab computed={computed} state={state} />}
        {tab === 'preflight' && <PreflightTab />}
        {tab === 'prices' && (
          <PricesPage
            checked={pricesData.checked}
            checkedAgeDays={priceAgeDays}
            customNodes={state.customNodes}
            items={pricesData.items}
            note={pricesData.note}
          />
        )}
      </main>

      <footer className="planner-footer no-print mx-auto max-w-6xl px-4 text-center text-xs text-slate-500 dark:text-slate-400">
        Homelab Planner by ArchibongHQ · No account, no tracking — everything runs on your
        device. Prices checked {formatIsoDate(pricesData.checked)}
        {priceAgeDays === null ? '' : ` · ${priceAgeDays} day${priceAgeDays === 1 ? '' : 's'} ago`}{' '}
        from Nigerian listings; they move, so check before you buy. The GitOps export is a
        skeleton: fill in each app&apos;s container image from its upstream docs before you sync
        it.
      </footer>
    </div>
  )
}
