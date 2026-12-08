import { useMemo } from 'react'
import type { AppSpec, TierPreset } from '../engine/sizing.ts'
import { formatCores, formatGiB, formatMiB, formatNgn } from '../lib/format.ts'
import type { Catalogue, ComputedPlan, PlanState } from '../lib/planner.ts'
import { computePlan } from '../lib/planner.ts'
import HelpButton from './HelpButton.tsx'

interface VerdictCardProps {
  apps: AppSpec[]
  catalogue: Catalogue
  computed: ComputedPlan
  onApplyTier: (tierId: string) => void
  onRemoveApp: (appId: string) => void
  state: PlanState
  tiers: TierPreset[]
}

export default function VerdictCard({
  apps,
  catalogue,
  computed,
  onApplyTier,
  onRemoveApp,
  state,
  tiers,
}: VerdictCardProps) {
  const { nodeTotals, appTotals, infraTotals, validation } = computed
  const neededGi = appTotals.pvcGi + infraTotals.pvcGi

  // Why not smaller: the smallest tier whose nodes still fit the chosen apps.
  // Trials run the tier's nodes only — the user's own servers are cleared,
  // or every trial would silently include them and the answer would be wrong.
  const smallestFit = useMemo(() => {
    for (const tier of tiers) {
      const trial = computePlan(
        {
          ...state,
          customNodes: [],
          nodes: tier.nodes.map((n) => ({ ...n })),
          replicaCount: tier.defaultReplica,
        },
        catalogue,
      )
      if (trial.validation.fits) return tier
    }
    return null
  }, [tiers, state, catalogue])

  // Rank by the engine's per-app totals: the app's own request times its
  // replicas, plus each component's request times its replicas. (Rana shows
  // 320 Mi here — 2 replicas — not the 160 Mi a replica-blind sum gives.)
  const biggestApps = useMemo(
    () =>
      apps
        .filter((a) => state.apps.includes(a.id))
        .map((a) => ({
          app: a,
          mem:
            (a.memReqMi +
              a.components.reduce((s, c) => s + c.memReqMi * (c.replicas ?? 1), 0)) *
            a.replicas,
        }))
        .sort((x, y) => y.mem - x.mem)
        .slice(0, 3),
    [apps, state.apps],
  )

  const costPct =
    state.budgetNgn > 0 ? Math.min(100, Math.round((computed.hardwareCostNgn / state.budgetNgn) * 100)) : 0
  const overBudget = state.budgetNgn > 0 && computed.hardwareCostNgn > state.budgetNgn

  return (
    <section
      aria-label="Verdict"
      className={`rounded-xl border p-4 ${
        validation.fits
          ? 'border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950'
          : 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950'
      }`}
    >
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
        {validation.fits ? 'This plan fits' : 'This plan does not fit yet'}
      </h2>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-slate-600 dark:text-slate-400">Nodes</dt>
          <dd className="font-semibold text-slate-900 dark:text-white">
            <span key={`${nodeTotals.count}-${nodeTotals.vcpu}-${nodeTotals.ramGi}`} className="flash">
              {nodeTotals.count} · {nodeTotals.vcpu} vCPU · {nodeTotals.ramGi} Gi RAM
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-slate-600 dark:text-slate-400">Apps</dt>
          <dd className="font-semibold text-slate-900 dark:text-white">
            <span
              key={`${appTotals.appCount}-${appTotals.cpuReqM}-${appTotals.memReqMi}`}
              className="flash"
            >
              {appTotals.appCount} · {formatCores(appTotals.cpuReqM)} · {formatMiB(appTotals.memReqMi)}
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-slate-600 dark:text-slate-400">Storage needed</dt>
          <dd className="font-semibold text-slate-900 dark:text-white">
            <span key={`${neededGi}-${state.mediaTi}`} className="flash">
              {neededGi} Gi + {formatGiB(state.mediaTi * 1024)} media
            </span>
          </dd>
        </div>
        <div>
          <dt className="text-slate-600 dark:text-slate-400">Power / month</dt>
          <dd className="font-semibold text-slate-900 dark:text-white">
            <span key={`${computed.avgWatts.toFixed(0)}-${formatNgn(computed.monthly.costInclVatNgn)}`} className="flash">
              ~{computed.avgWatts.toFixed(0)} W avg · {formatNgn(computed.monthly.costInclVatNgn)}
            </span>
          </dd>
        </div>
      </dl>

      <div className="mt-3">
        <div className="flex justify-between text-sm">
          <span className="text-slate-600 dark:text-slate-300">
            Hardware {formatNgn(computed.hardwareCostNgn)}
          </span>
          <span className={overBudget ? 'font-semibold text-red-700 dark:text-red-300' : 'text-slate-600 dark:text-slate-300'}>
            Budget {formatNgn(state.budgetNgn)} · {costPct}%
          </span>
        </div>
        <div
          className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
          role="progressbar"
          aria-valuenow={costPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Hardware cost against budget"
        >
          <div
            className={`h-full ${overBudget ? 'bg-red-600' : 'bg-accent'}`}
            style={{ width: `${costPct}%` }}
          />
        </div>
      </div>

      {validation.errors.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-red-800 dark:text-red-200">
          {validation.errors.map((issue, i) => (
            <li key={i}>✕ {issue.detail}</li>
          ))}
        </ul>
      )}
      {validation.warnings.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm text-amber-800 dark:text-amber-200">
          {validation.warnings.map((issue, i) => (
            <li key={i}>⚠ {issue.detail}</li>
          ))}
        </ul>
      )}

      <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">
        {smallestFit ? (
          <>
            Why not smaller: <strong>{smallestFit.name}</strong> is the smallest tier that still
            fits these apps
            {smallestFit.id !== state.tierId && (
              <>
                {' — '}
                <button
                  type="button"
                  onClick={() => onApplyTier(smallestFit.id)}
                  className="inline-flex min-h-11 items-center font-medium text-accent-ink underline dark:text-accent"
                >
                  switch to {smallestFit.name}
                </button>
              </>
            )}
            .
          </>
        ) : (
          <>
            Why not smaller: no starter tier fits these apps as sized — the errors above are what
            stands in the way. Drop an app or add a node.
          </>
        )}
      </p>

      {!validation.fits && biggestApps.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="font-medium text-slate-700 dark:text-slate-300">
            Biggest memory users — removing one frees room:
          </p>
          <ul className="mt-1 space-y-3">
            {biggestApps.map(({ app, mem }) => (
              <li key={app.id} className="flex items-center justify-between gap-3">
                <span className="inline-flex items-center gap-3 text-slate-600 dark:text-slate-400">
                  {app.name} · {formatMiB(mem)}
                  <HelpButton helpId={`app:${app.id}`} itemName={app.name} />
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveApp(app.id)}
                  className="min-h-11 rounded border border-slate-300 px-3 py-0.5 text-xs dark:border-slate-600"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
