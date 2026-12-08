import { useState } from 'react'
import type { ReactNode } from 'react'
import type { CustomNode, NodeType, PlanNode, TierPreset } from '../engine/sizing.ts'
import { formatNgn } from '../lib/format.ts'
import type { PlanState } from '../lib/planner.ts'
import {
  CUSTOM_NODE_LIMITS,
  CUSTOM_NODE_PRESETS,
  MAX_CUSTOM_NODES,
  clampLonghornDiskGi,
  newCustomNodeId,
} from '../lib/planner.ts'
import HelpButton from './HelpButton.tsx'

interface NodePickerProps {
  nodes: NodeType[]
  onCustomNodesChange: (customNodes: CustomNode[]) => void
  onNodesChange: (nodes: PlanNode[]) => void
  onPriceChange: (nodeId: string, price: number | null) => void
  onTier: (tierId: string) => void
  state: PlanState
  tiers: TierPreset[]
}

function defaultRole(nodeId: string): PlanNode['role'] {
  if (nodeId === 'proxmox-vm') return 'control'
  if (nodeId.startsWith('pi')) return 'worker'
  return 'both'
}

/** Form draft: strings, so an empty field is empty (not 0) until saved. */
interface CustomDraft {
  arch: 'x86_64' | 'arm64'
  bootDiskGi: string
  extrasNgn: string
  longhornDiskGi: string
  name: string
  notes: string
  priceNgn: string
  ramGi: string
  vcpu: string
  wattsIdle: string
  wattsLoad: string
}

const EMPTY_DRAFT: CustomDraft = {
  arch: 'x86_64',
  bootDiskGi: '250',
  extrasNgn: '0',
  longhornDiskGi: '500',
  name: '',
  notes: '',
  priceNgn: '0',
  ramGi: '16',
  vcpu: '4',
  wattsIdle: '8',
  wattsLoad: '25',
}

function draftFromNode(node: CustomNode): CustomDraft {
  return {
    arch: node.arch,
    bootDiskGi: String(node.bootDiskGi),
    extrasNgn: String(node.extrasNgn),
    longhornDiskGi: String(node.longhornDiskGi),
    name: node.name,
    notes: node.notes,
    priceNgn: String(node.priceNgn),
    ramGi: String(node.ramGi),
    vcpu: String(node.vcpu),
    wattsIdle: String(node.wattsIdle),
    wattsLoad: String(node.wattsLoad),
  }
}

/**
 * Validate a draft. Invalid fields are listed, never silently clamped —
 * the user sees what is wrong and fixes it before the server is saved.
 */
function validateDraft(draft: CustomDraft): string[] {
  const errors: string[] = []
  const limits = CUSTOM_NODE_LIMITS
  if (draft.name.trim().length === 0) errors.push('Give the server a name.')
  if (draft.name.trim().length > limits.nameLength)
    errors.push(`Name must be ${limits.nameLength} characters or fewer.`)
  if (draft.notes.length > limits.notesLength)
    errors.push(`Notes must be ${limits.notesLength} characters or fewer.`)
  const checkInt = (
    raw: string,
    label: string,
    [min, max]: readonly [number, number],
  ): number | null => {
    const value = Number(raw)
    if (raw.trim() === '' || !Number.isInteger(value) || value < min || value > max) {
      errors.push(`${label} must be a whole number from ${min.toLocaleString()} to ${max.toLocaleString()}.`)
      return null
    }
    return value
  }
  const idle = checkInt(draft.wattsIdle, 'Idle watts', limits.wattsIdle)
  const load = checkInt(draft.wattsLoad, 'Load watts', limits.wattsLoad)
  checkInt(draft.vcpu, 'vCPU', limits.vcpu)
  checkInt(draft.ramGi, 'RAM (Gi)', limits.ramGi)
  checkInt(draft.longhornDiskGi, 'Storage disk (Gi)', limits.longhornDiskGi)
  checkInt(draft.bootDiskGi, 'Boot disk (Gi)', limits.bootDiskGi)
  checkInt(draft.priceNgn, 'Price (₦)', limits.priceNgn)
  checkInt(draft.extrasNgn, 'Extras (₦)', limits.extrasNgn)
  if (idle !== null && load !== null && load < idle) {
    errors.push('Load watts must be at least the idle watts.')
  }
  return errors
}

function CustomField({
  helpId,
  itemName,
  label,
  children,
}: {
  helpId: string
  itemName: string
  label: string
  children: ReactNode
}) {
  return (
    <label className="text-sm">
      <span className="inline-flex items-center gap-3">
        {label}
        <HelpButton helpId={helpId} itemName={itemName} />
      </span>
      {children}
    </label>
  )
}

export default function NodePicker({
  nodes,
  onCustomNodesChange,
  onNodesChange,
  onPriceChange,
  onTier,
  state,
  tiers,
}: NodePickerProps) {
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [draft, setDraft] = useState<CustomDraft>(EMPTY_DRAFT)
  const [formErrors, setFormErrors] = useState<string[]>([])

  const setQty = (nodeId: string, qty: number) => {
    const existing = state.nodes.find((n) => n.nodeId === nodeId)
    const next = state.nodes.filter((n) => n.nodeId !== nodeId)
    if (qty > 0) {
      // Keep the entry's role and storage disk: only the quantity changes.
      next.push({
        longhornDiskGi: existing?.longhornDiskGi,
        nodeId,
        qty,
        role: existing?.role ?? defaultRole(nodeId),
      })
    }
    onNodesChange(next)
  }

  const setRole = (nodeId: string, role: PlanNode['role']) => {
    onNodesChange(state.nodes.map((n) => (n.nodeId === nodeId ? { ...n, role } : n)))
  }

  const setDisk = (nodeId: string, diskGi: number) => {
    // Clamped to the plan's disk range: the input's max is a hint, not a
    // guard — a typed value past it must not fabricate storage.
    const disk = clampLonghornDiskGi(diskGi) ?? 0
    onNodesChange(
      state.nodes.map((n) => (n.nodeId === nodeId ? { ...n, longhornDiskGi: disk } : n)),
    )
  }

  const qtyOf = (nodeId: string): number =>
    state.nodes.find((n) => n.nodeId === nodeId)?.qty ?? 0

  const openAddForm = () => {
    setDraft(EMPTY_DRAFT)
    setEditingId(null)
    setFormErrors([])
    setFormOpen(true)
  }

  const openEditForm = (node: CustomNode) => {
    setDraft(draftFromNode(node))
    setEditingId(node.id)
    setFormErrors([])
    setFormOpen(true)
  }

  const saveForm = () => {
    const errors = validateDraft(draft)
    setFormErrors(errors)
    if (errors.length > 0) return
    const isEdit = editingId !== null
    // ids come from Math.random: loop until unused, so two definitions can
    // never share one id.
    const nodeId = (() => {
      if (editingId !== null) return editingId
      let fresh = newCustomNodeId()
      while (state.customNodes.some((n) => n.id === fresh)) fresh = newCustomNodeId()
      return fresh
    })()
    const node: CustomNode = {
      arch: draft.arch,
      bootDiskGi: Number(draft.bootDiskGi),
      extrasNgn: Number(draft.extrasNgn),
      id: nodeId,
      longhornDiskGi: Number(draft.longhornDiskGi),
      name: draft.name.trim(),
      notes: draft.notes.trim(),
      priceNgn: Number(draft.priceNgn),
      ramGi: Number(draft.ramGi),
      vcpu: Number(draft.vcpu),
      wattsIdle: Number(draft.wattsIdle),
      wattsLoad: Number(draft.wattsLoad),
    }
    const nextCustom = isEdit
      ? state.customNodes.map((n) => (n.id === node.id ? node : n))
      : [...state.customNodes, node]
    onCustomNodesChange(nextCustom)
    if (isEdit) {
      // The row's disk override was calibrated to the old definition: if
      // the definition's disk changed, the override must not keep shadowing
      // the new value, or the edit is a dead control.
      const old = state.customNodes.find((n) => n.id === node.id)
      if (old && old.longhornDiskGi !== node.longhornDiskGi) {
        onNodesChange(
          state.nodes.map((n) =>
            n.nodeId === node.id ? { ...n, longhornDiskGi: undefined } : n,
          ),
        )
      }
    } else {
      // A new server joins the plan at quantity 1, like picking a node.
      onNodesChange([...state.nodes, { nodeId: node.id, qty: 1, role: 'both' }])
    }
    setFormOpen(false)
    setEditingId(null)
    setFormErrors([])
  }

  const removeCustom = (nodeId: string) => {
    onCustomNodesChange(state.customNodes.filter((n) => n.id !== nodeId))
    onNodesChange(state.nodes.filter((n) => n.nodeId !== nodeId))
    if (editingId === nodeId) {
      setFormOpen(false)
      setEditingId(null)
    }
    setConfirmRemoveId(null)
  }

  const setCustomPrice = (nodeId: string, price: number) => {
    // Clamped like the add/edit form: an unclamped row price would be
    // silently repriced on the next reload or share, and the shown hardware
    // cost would drop with no notice.
    const clamped = Math.max(
      CUSTOM_NODE_LIMITS.priceNgn[0],
      Math.min(CUSTOM_NODE_LIMITS.priceNgn[1], Math.round(price)),
    )
    onCustomNodesChange(
      state.customNodes.map((n) => (n.id === nodeId ? { ...n, priceNgn: clamped } : n)),
    )
  }

  const inputCls =
    'mt-1 w-full rounded border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800'

  return (
    <section aria-label="Nodes and tiers" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">1 · Nodes</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        Pick a starter tier, then adjust. A node is one machine (or one Proxmox VM) in the cluster.
      </p>

      <div className="mt-3 flex flex-wrap gap-3" role="group" aria-label="Starter tier">
        {tiers.map((tier) => (
          <span key={tier.id} className="inline-flex items-center gap-3">
            <button
              type="button"
              onClick={() => onTier(tier.id)}
              aria-pressed={state.tierId === tier.id}
              className={`min-h-11 rounded-full border px-3 py-1.5 text-sm font-medium ${
                state.tierId === tier.id
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-slate-300 text-slate-700 hover:border-accent-ink dark:border-slate-600 dark:text-slate-200'
              }`}
            >
              {tier.name}
            </button>
            <HelpButton helpId={`tier:${tier.id}`} itemName={`${tier.name} tier`} />
          </span>
        ))}
        <span className="inline-flex items-center gap-3">
          <button
            type="button"
            onClick={() => onTier('custom')}
            aria-pressed={state.tierId === 'custom'}
            className={`min-h-11 rounded-full border px-3 py-1.5 text-sm font-medium ${
              state.tierId === 'custom'
                ? 'border-accent bg-accent text-on-accent'
                : 'border-slate-300 text-slate-700 hover:border-accent-ink dark:border-slate-600 dark:text-slate-200'
            }`}
          >
            Custom
          </button>
          <HelpButton helpId="tier:custom" itemName="Custom tier" />
        </span>
      </div>
      {state.tierId !== 'custom' && (
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          {tiers.find((t) => t.id === state.tierId)?.blurb}
        </p>
      )}

      <ul className="mt-4 space-y-3">
        {nodes.map((node) => {
          const qty = qtyOf(node.id)
          const entry = state.nodes.find((n) => n.nodeId === node.id)
          const price = state.nodePrices[node.id] ?? node.priceNgn
          return (
            <li
              key={node.id}
              className="rounded-lg border border-slate-200 p-3 dark:border-slate-700"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="flex items-center gap-3 font-medium text-slate-900 dark:text-white">
                    {node.name}
                    <HelpButton helpId={`node:${node.id}`} itemName={node.name} />
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {node.arch === 'x86_64' ? 'x86_64' : 'ARM64'} · {node.vcpu} vCPU ·{' '}
                    {node.ramGi} Gi RAM · {node.wattsIdle}–{node.wattsLoad} W ·{' '}
                    {node.noise === 0 ? 'silent' : node.noise === 1 ? 'quiet' : 'audible'}
                  </p>
                </div>
                <div className="flex items-center gap-1" aria-label={`${node.name} quantity`}>
                  <button
                    type="button"
                    aria-label={`Remove one ${node.name}`}
                    onClick={() => setQty(node.id, Math.max(0, qty - 1))}
                    className="h-11 w-11 rounded border border-slate-300 text-lg leading-none dark:border-slate-600"
                  >
                    −
                  </button>
                  <span className="w-6 text-center font-medium" aria-live="polite">
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label={`Add one ${node.name}`}
                    onClick={() => setQty(node.id, Math.min(12, qty + 1))}
                    className="h-11 w-11 rounded border border-slate-300 text-lg leading-none dark:border-slate-600"
                  >
                    +
                  </button>
                </div>
              </div>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{node.notes}</p>
              {qty > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                  <label className="flex items-center gap-1">
                    Role
                    <select
                      value={entry?.role ?? 'both'}
                      onChange={(e) => setRole(node.id, e.target.value as PlanNode['role'])}
                      className="rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                    >
                      <option value="control">Control plane</option>
                      <option value="worker">Worker</option>
                      <option value="both">Control + worker</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-1">
                    Storage disk (Gi)
                    <input
                      type="number"
                      min={0}
                      max={4000}
                      step={100}
                      aria-label={`Storage disk for ${node.name}`}
                      value={entry?.longhornDiskGi ?? node.longhornDiskGi}
                      onChange={(e) => setDisk(node.id, Math.max(0, Number(e.target.value) || 0))}
                      className="w-24 rounded border border-slate-300 px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    Price (₦)
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      aria-label={`Price for ${node.name}`}
                      value={price}
                      onChange={(e) => {
                        const value = Number(e.target.value)
                        onPriceChange(node.id, value > 0 ? value : null)
                      }}
                      className="w-28 rounded border border-slate-300 px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                    />
                  </label>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    List {formatNgn(node.priceNgn)}
                    {node.priceLowNgn !== node.priceHighNgn &&
                      ` (seen ${formatNgn(node.priceLowNgn)}–${formatNgn(node.priceHighNgn)})`}
                    {node.extrasNgn > 0 && ` + ${formatNgn(node.extrasNgn)} extras`}
                  </span>
                </div>
              )}
            </li>
          )
        })}
      </ul>

      <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-700">
        <h3 className="flex items-center gap-3 font-medium text-slate-900 dark:text-white">
          Your own servers
          <HelpButton helpId="feature:custom-server" itemName="Your own server" />
        </h3>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Already own a server? Add it here and the planner sizes the lab around it — same
          totals, validation, and export as a catalogue node. Up to {MAX_CUSTOM_NODES} per plan.
        </p>

        {state.customNodes.length > 0 && (
          <ul className="mt-3 space-y-3">
            {state.customNodes.map((node) => {
              const qty = qtyOf(node.id)
              const entry = state.nodes.find((n) => n.nodeId === node.id)
              return (
                <li
                  key={node.id}
                  className="rounded-lg border border-slate-200 p-3 dark:border-slate-700"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="flex items-center gap-3 font-medium text-slate-900 dark:text-white">
                        {node.name}
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                          Your server
                        </span>
                        <HelpButton helpId="feature:custom-server" itemName={node.name} />
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {node.arch === 'x86_64' ? 'x86_64' : 'ARM64'} · {node.vcpu} vCPU ·{' '}
                        {node.ramGi} Gi RAM · {node.wattsIdle}–{node.wattsLoad} W
                      </p>
                    </div>
                    <div className="flex items-center gap-1" aria-label={`${node.name} quantity`}>
                      <button
                        type="button"
                        aria-label={`Remove one ${node.name}`}
                        onClick={() => setQty(node.id, Math.max(0, qty - 1))}
                        className="h-11 w-11 rounded border border-slate-300 text-lg leading-none dark:border-slate-600"
                      >
                        −
                      </button>
                      <span className="w-6 text-center font-medium" aria-live="polite">
                        {qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Add one ${node.name}`}
                        onClick={() => setQty(node.id, Math.min(12, qty + 1))}
                        className="h-11 w-11 rounded border border-slate-300 text-lg leading-none dark:border-slate-600"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                    {node.notes || 'Price you entered — not a verified listing.'}
                  </p>
                  {qty > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                      <label className="flex items-center gap-1">
                        Role
                        <select
                          value={entry?.role ?? 'both'}
                          onChange={(e) => setRole(node.id, e.target.value as PlanNode['role'])}
                          className="rounded border border-slate-300 bg-white px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                        >
                          <option value="control">Control plane</option>
                          <option value="worker">Worker</option>
                          <option value="both">Control + worker</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-1">
                        Storage disk (Gi)
                        <input
                          type="number"
                          min={0}
                          max={4000}
                          step={100}
                          aria-label={`Storage disk for ${node.name}`}
                          value={entry?.longhornDiskGi ?? node.longhornDiskGi}
                          onChange={(e) => setDisk(node.id, Math.max(0, Number(e.target.value) || 0))}
                          className="w-24 rounded border border-slate-300 px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                        />
                      </label>
                      <label className="flex items-center gap-1">
                        Price (₦)
                        <input
                          type="number"
                          min={0}
                          step={5000}
                          aria-label={`Price for ${node.name}`}
                          value={node.priceNgn}
                          onChange={(e) =>
                            setCustomPrice(node.id, Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-28 rounded border border-slate-300 px-2 py-1 dark:border-slate-600 dark:bg-slate-800"
                        />
                      </label>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {node.priceNgn === 0
                          ? 'Already owned — ₦0 against the budget'
                          : `Price you entered: ${formatNgn(node.priceNgn)}`}
                        {node.extrasNgn > 0 && ` + ${formatNgn(node.extrasNgn)} extras`}
                      </span>
                    </div>
                  )}
                  <div className="mt-2 flex gap-3 text-sm">
                    <button
                      type="button"
                      onClick={() => openEditForm(node)}
                      className="min-h-11 rounded border border-slate-300 px-3 py-1 dark:border-slate-600"
                    >
                      Edit
                    </button>
                    {confirmRemoveId === node.id ? (
                      <button
                        type="button"
                        onClick={() => removeCustom(node.id)}
                        className="min-h-11 rounded border border-red-600 bg-red-600 px-3 py-1 font-medium text-white"
                      >
                        Confirm remove — also drops it from the plan
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRemoveId(node.id)}
                        className="min-h-11 rounded border border-slate-300 px-3 py-1 dark:border-slate-600"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}

        {state.customNodes.length < MAX_CUSTOM_NODES && !formOpen && (
          <button
            type="button"
            onClick={openAddForm}
            className="mt-3 inline-flex min-h-11 items-center rounded bg-accent px-3 py-1.5 text-sm font-medium text-on-accent"
          >
            Add your own server
          </button>
        )}
        {state.customNodes.length >= MAX_CUSTOM_NODES && (
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            Up to {MAX_CUSTOM_NODES} of your own servers per plan — remove one to add another.
          </p>
        )}

        {formOpen && (
          <div className="mt-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              {editingId ? 'Edit your server' : 'Add your own server'}
            </p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Start from a shape, then change any field:
            </p>
            <div className="mt-2 flex flex-wrap gap-3" role="group" aria-label="Start from a shape">
              {CUSTOM_NODE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    setDraft({
                      arch: preset.arch,
                      bootDiskGi: String(preset.bootDiskGi),
                      extrasNgn: String(preset.extrasNgn),
                      longhornDiskGi: String(preset.longhornDiskGi),
                      name: preset.name,
                      notes: '',
                      priceNgn: String(preset.priceNgn),
                      ramGi: String(preset.ramGi),
                      vcpu: String(preset.vcpu),
                      wattsIdle: String(preset.wattsIdle),
                      wattsLoad: String(preset.wattsLoad),
                    })
                  }
                  className="min-h-11 rounded-full border border-slate-300 px-3 py-1 text-sm dark:border-slate-600"
                >
                  {preset.name}
                </button>
              ))}
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <CustomField helpId="customfield:name" itemName="Server name" label="Name">
                <input
                  type="text"
                  value={draft.name}
                  aria-label="Server name"
                  maxLength={CUSTOM_NODE_LIMITS.nameLength + 10}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className={inputCls}
                  placeholder="e.g. Tower (mine)"
                />
              </CustomField>
              <CustomField helpId="customfield:arch" itemName="Architecture" label="Architecture">
                <select
                  value={draft.arch}
                  aria-label="Architecture"
                  onChange={(e) =>
                    setDraft({ ...draft, arch: e.target.value as CustomDraft['arch'] })
                  }
                  className={inputCls}
                >
                  <option value="x86_64">x86_64 (Intel / AMD)</option>
                  <option value="arm64">ARM64</option>
                </select>
              </CustomField>
              <CustomField helpId="customfield:vcpu" itemName="vCPU" label="vCPU">
                <input
                  type="number"
                  min={CUSTOM_NODE_LIMITS.vcpu[0]}
                  max={CUSTOM_NODE_LIMITS.vcpu[1]}
                  step={1}
                  aria-label="vCPU"
                  value={draft.vcpu}
                  onChange={(e) => setDraft({ ...draft, vcpu: e.target.value })}
                  className={inputCls}
                />
              </CustomField>
              <CustomField helpId="customfield:ram" itemName="RAM" label="RAM (Gi)">
                <input
                  type="number"
                  min={CUSTOM_NODE_LIMITS.ramGi[0]}
                  max={CUSTOM_NODE_LIMITS.ramGi[1]}
                  step={1}
                  aria-label="RAM (Gi)"
                  value={draft.ramGi}
                  onChange={(e) => setDraft({ ...draft, ramGi: e.target.value })}
                  className={inputCls}
                />
              </CustomField>
              <CustomField helpId="customfield:power" itemName="Power draw" label="Idle watts">
                <input
                  type="number"
                  min={CUSTOM_NODE_LIMITS.wattsIdle[0]}
                  max={CUSTOM_NODE_LIMITS.wattsIdle[1]}
                  step={1}
                  aria-label="Idle watts"
                  value={draft.wattsIdle}
                  onChange={(e) => setDraft({ ...draft, wattsIdle: e.target.value })}
                  className={inputCls}
                />
              </CustomField>
              <CustomField helpId="customfield:power" itemName="Power draw" label="Load watts">
                <input
                  type="number"
                  min={CUSTOM_NODE_LIMITS.wattsLoad[0]}
                  max={CUSTOM_NODE_LIMITS.wattsLoad[1]}
                  step={1}
                  aria-label="Load watts"
                  value={draft.wattsLoad}
                  onChange={(e) => setDraft({ ...draft, wattsLoad: e.target.value })}
                  className={inputCls}
                />
              </CustomField>
              <CustomField helpId="customfield:disk" itemName="Storage disk" label="Storage disk (Gi, 0 = none)">
                <input
                  type="number"
                  min={CUSTOM_NODE_LIMITS.longhornDiskGi[0]}
                  max={CUSTOM_NODE_LIMITS.longhornDiskGi[1]}
                  step={100}
                  aria-label="Storage disk (Gi, 0 = none)"
                  value={draft.longhornDiskGi}
                  onChange={(e) => setDraft({ ...draft, longhornDiskGi: e.target.value })}
                  className={inputCls}
                />
              </CustomField>
              <CustomField helpId="customfield:disk" itemName="Boot disk" label="Boot disk (Gi)">
                <input
                  type="number"
                  min={CUSTOM_NODE_LIMITS.bootDiskGi[0]}
                  max={CUSTOM_NODE_LIMITS.bootDiskGi[1]}
                  step={10}
                  aria-label="Boot disk (Gi)"
                  value={draft.bootDiskGi}
                  onChange={(e) => setDraft({ ...draft, bootDiskGi: e.target.value })}
                  className={inputCls}
                />
              </CustomField>
              <CustomField helpId="customfield:price" itemName="Price" label="Price (₦, 0 = already owned)">
                <input
                  type="number"
                  min={CUSTOM_NODE_LIMITS.priceNgn[0]}
                  max={CUSTOM_NODE_LIMITS.priceNgn[1]}
                  step={5000}
                  aria-label="Price (₦, 0 = already owned)"
                  value={draft.priceNgn}
                  onChange={(e) => setDraft({ ...draft, priceNgn: e.target.value })}
                  className={inputCls}
                />
              </CustomField>
              <CustomField helpId="customfield:price" itemName="Extras" label="Extras (₦)">
                <input
                  type="number"
                  min={CUSTOM_NODE_LIMITS.extrasNgn[0]}
                  max={CUSTOM_NODE_LIMITS.extrasNgn[1]}
                  step={5000}
                  aria-label="Extras (₦)"
                  value={draft.extrasNgn}
                  onChange={(e) => setDraft({ ...draft, extrasNgn: e.target.value })}
                  className={inputCls}
                />
              </CustomField>
              <CustomField helpId="customfield:notes" itemName="Notes" label="Notes">
                <input
                  type="text"
                  value={draft.notes}
                  aria-label="Notes"
                  maxLength={CUSTOM_NODE_LIMITS.notesLength + 10}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                  className={inputCls}
                  placeholder="Where it lives, what is fitted…"
                />
              </CustomField>
            </div>
            {formErrors.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm text-red-800 dark:text-red-200" role="alert">
                {formErrors.map((error) => (
                  <li key={error}>✕ {error}</li>
                ))}
              </ul>
            )}
            <div className="mt-3 flex gap-3">
              <button
                type="button"
                onClick={saveForm}
                className="inline-flex min-h-11 items-center rounded bg-accent px-3 py-1.5 text-sm font-medium text-on-accent"
              >
                {editingId ? 'Save changes' : 'Add server'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false)
                  setEditingId(null)
                  setFormErrors([])
                }}
                className="inline-flex min-h-11 items-center rounded border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-600"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
