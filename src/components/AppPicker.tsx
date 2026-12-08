import type { AppSpec } from '../engine/sizing.ts'
import { formatMiB } from '../lib/format.ts'
import HelpButton from './HelpButton.tsx'

interface AppPickerProps {
  apps: AppSpec[]
  onToggle: (appId: string) => void
  selected: string[]
}

// State-style table (research log P-1, D1/D6): arch fit is colour +
// shape + word, never colour alone. Green is reserved for good/fits,
// so the decorative green "Any arch" pill is gone — Any arch is plain
// text. x86 only is a solid amber pill; Slow on ARM is a dashed-outline
// amber pill (same hue, different shape + word).
function archBadge(arch: AppSpec['arch']): { label: string; pill: boolean; style: string } {
  switch (arch) {
    case 'amd64':
      return { label: 'x86 only', pill: true, style: 'bg-accent text-on-accent' }
    case 'arm-degraded':
      return {
        label: 'Slow on ARM',
        pill: true,
        style:
          'border border-dashed border-amber-600 text-amber-800 dark:border-amber-400 dark:text-amber-200',
      }
    default:
      return { label: 'Any arch', pill: false, style: '' }
  }
}

export default function AppPicker({ apps, onToggle, selected }: AppPickerProps) {
  const categories = [...new Set(apps.map((a) => a.category))]
  return (
    <section aria-label="Apps" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">2 · Apps</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        What should the lab run? Requests are what the scheduler reserves; the planner sizes from
        requests, not limits. Apps marked “addition” were not in the reference — the planner
        recommends them because the reference leaves the gap open.
      </p>
      {categories.map((category) => (
        <div key={category} className="mt-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {category}
          </h3>
          <ul className="mt-2 space-y-2">
            {apps
              .filter((a) => a.category === category)
              .map((app) => {
                const checked = selected.includes(app.id)
                const badge = archBadge(app.arch)
                const pvcGi = app.pvcs.reduce((sum, p) => sum + p.gi, 0)
                return (
                  <li key={app.id}>
                    <label
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${
                        checked
                          ? 'border-accent-ink bg-amber-50 dark:border-accent dark:bg-amber-950'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggle(app.id)}
                        className="mt-1 h-4 w-4 accent-accent-ink dark:accent-accent"
                      />
                      <span className="flex-1">
                        <span className="flex flex-wrap items-center gap-3">
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-white">
                            {app.name}
                            <HelpButton helpId={`app:${app.id}`} itemName={app.name} />
                          </span>
                          <span
                            className={
                              badge.pill
                                ? `rounded-full px-2 py-0.5 text-xs font-medium ${badge.style}`
                                : 'text-xs text-slate-600 dark:text-slate-400'
                            }
                          >
                            {badge.label}
                          </span>
                          {!app.inReference && (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                              Recommended addition
                            </span>
                          )}
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            {app.cpuReqM}m CPU · {formatMiB(app.memReqMi)} mem
                            {pvcGi > 0 ? ` · ${pvcGi} Gi storage` : ' · stateless'}
                            {app.mediaMount ? ' · uses media volume' : ''}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-sm text-slate-600 dark:text-slate-400">
                          {app.note}
                        </span>
                      </span>
                    </label>
                  </li>
                )
              })}
          </ul>
        </div>
      ))}
    </section>
  )
}
