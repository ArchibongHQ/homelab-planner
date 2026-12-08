import type { CustomNode } from '../engine/sizing.ts'
import { formatIsoDate, formatNgn } from '../lib/format.ts'
import HelpButton from './HelpButton.tsx'

interface PriceItem {
  checked: string
  item: string
  lowNgn: number
  priceNgn: number
  source: string
  url: string
}

interface PricesPageProps {
  checked: string
  /** Whole days since `checked`, when known — shown so a stale snapshot never reads as current. */
  checkedAgeDays?: number | null
  customNodes?: CustomNode[]
  items: PriceItem[]
  note: string
}

export default function PricesPage({
  checked,
  checkedAgeDays = null,
  customNodes = [],
  items,
  note,
}: PricesPageProps) {
  return (
    <>
    <section aria-label="Prices" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Prices</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        Nigerian street prices, checked {formatIsoDate(checked)}
        {checkedAgeDays === null
          ? ''
          : ` · ${checkedAgeDays} day${checkedAgeDays === 1 ? '' : 's'} ago`}
        . “Price” is the representative figure the planner sizes from; the range is what you
        will actually see. Tap a row to check the current price before you buy.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left dark:border-slate-700">
              <th className="py-2 pr-2">Item</th>
              <th className="py-2 pr-2">Price</th>
              <th className="py-2 pr-2">Range from</th>
              <th className="py-2">Source</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.item} className="border-b border-slate-100 dark:border-slate-800">
                <td className="py-2 pr-2 font-medium text-slate-900 dark:text-white">
                  <span className="inline-flex items-center gap-3">
                    {item.url ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 items-center text-accent-ink underline dark:text-accent"
                      >
                        {item.item}
                      </a>
                    ) : (
                      item.item
                    )}
                    <HelpButton helpId={`price:${item.item}`} itemName={item.item} />
                  </span>
                </td>
                <td className="py-2 pr-2">{formatNgn(item.priceNgn)}</td>
                <td className="py-2 pr-2">{formatNgn(item.lowNgn)}</td>
                <td className="py-2 text-slate-600 dark:text-slate-400">
                  {item.source} · {item.checked}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{note}</p>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
        The honest Nigerian lesson in this table: a Raspberry Pi 4 board costs about 3× its $100
        global list price here, while a used HP mini PC costs less than a Pi and gives you four
        real x86 cores. If you must buy a Pi, the Pi 5 4 GB costs barely more than the Pi 4 and
        is 2–3× faster.
      </p>
    </section>
    {customNodes.length > 0 && (
      <section aria-label="Your servers" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
        <h2 className="flex items-center gap-1.5 text-lg font-semibold text-slate-900 dark:text-white">
          Your servers
          <HelpButton helpId="feature:custom-server" itemName="Your own servers" />
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Prices you entered — not verified listings, and never mixed into the table above.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left dark:border-slate-700">
                <th className="py-2 pr-2">Server</th>
                <th className="py-2 pr-2">Price</th>
                <th className="py-2 pr-2">Specs</th>
                <th className="py-2">Source</th>
              </tr>
            </thead>
            <tbody>
              {customNodes.map((node) => (
                <tr key={node.id} className="border-b border-slate-100 dark:border-slate-800">
                  <td className="py-2 pr-2 font-medium text-slate-900 dark:text-white">
                    {node.name}
                  </td>
                  <td className="py-2 pr-2">
                    {node.priceNgn === 0 ? 'Already owned' : formatNgn(node.priceNgn)}
                  </td>
                  <td className="py-2 pr-2">
                    {node.arch === 'x86_64' ? 'x86_64' : 'ARM64'} · {node.vcpu} vCPU ·{' '}
                    {node.ramGi} Gi RAM · {node.wattsIdle}–{node.wattsLoad} W
                  </td>
                  <td className="py-2 text-slate-600 dark:text-slate-400">You entered this</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    )}
    </>
  )
}
