// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import tiersData from '../data/tiers.json'
import type { CustomNode, TierPreset } from '../engine/sizing.ts'
import { defaultState, type PlanState } from '../lib/planner.ts'
import NodePicker from './NodePicker.tsx'

const tiers = tiersData.tiers as TierPreset[]

let root: Root | null = null
let container: HTMLDivElement | null = null

function server(overrides: Partial<CustomNode> = {}): CustomNode {
  return {
    arch: 'x86_64',
    bootDiskGi: 250,
    extrasNgn: 0,
    id: 'custom:abcdef01',
    longhornDiskGi: 2000,
    name: 'Tower (mine)',
    notes: '',
    priceNgn: 500_000,
    ramGi: 32,
    vcpu: 8,
    wattsIdle: 45,
    wattsLoad: 180,
    ...overrides,
  }
}

function pickerState(node: CustomNode, entryOverride?: number): PlanState {
  const state = defaultState(tiers, [])
  return {
    ...state,
    apps: [],
    customNodes: [node],
    infra: [],
    monitoringOn: false,
    nodes: [
      {
        longhornDiskGi: entryOverride,
        nodeId: node.id,
        qty: 1,
        role: 'both' as const,
      },
    ],
    replicaCount: 1,
  }
}

function renderPicker(state: PlanState) {
  const onCustomNodesChange = vi.fn()
  const onNodesChange = vi.fn()
  const onPriceChange = vi.fn()
  const onTier = vi.fn()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  act(() => {
    root?.render(
      <NodePicker
        nodes={[]}
        onCustomNodesChange={onCustomNodesChange}
        onNodesChange={onNodesChange}
        onPriceChange={onPriceChange}
        onTier={onTier}
        state={state}
        tiers={tiers}
      />,
    )
  })
  return { onCustomNodesChange, onNodesChange, onPriceChange, onTier }
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  )?.set
  act(() => {
    setter?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function clickButton(label: string) {
  const button = [...(container?.querySelectorAll('button') ?? [])].find(
    (b) => b.textContent?.trim() === label,
  )
  expect(button, `button "${label}" must exist`).toBeDefined()
  act(() => {
    button?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

function inputByLabel(label: string): HTMLInputElement {
  const input = container?.querySelector(`input[aria-label="${label}"]`)
  expect(input, `input "${label}" must exist`).toBeDefined()
  return input as HTMLInputElement
}

beforeEach(() => {
  root = null
  container = null
})

afterEach(() => {
  act(() => {
    root?.unmount()
  })
  container?.remove()
  vi.restoreAllMocks()
})

describe('NodePicker custom servers', () => {
  it('clamps the row price input to the ₦100m ceiling (adversarial C1)', () => {
    const { onCustomNodesChange } = renderPicker(pickerState(server()))
    setInputValue(inputByLabel('Price for Tower (mine)'), '999999999999')
    expect(onCustomNodesChange).toHaveBeenCalled()
    const next = onCustomNodesChange.mock.calls[0][0] as CustomNode[]
    expect(next[0].priceNgn).toBe(100_000_000)
  })

  it('clears the stale disk override when an edit changes the definition disk (adversarial C2)', () => {
    const { onCustomNodesChange, onNodesChange } = renderPicker(pickerState(server(), 800))
    clickButton('Edit')
    setInputValue(inputByLabel('Storage disk (Gi, 0 = none)'), '3000')
    clickButton('Save changes')
    const nextCustom = onCustomNodesChange.mock.calls[0][0] as CustomNode[]
    expect(nextCustom[0].longhornDiskGi).toBe(3000)
    const nextNodes = onNodesChange.mock.calls[0][0] as PlanState['nodes']
    expect(nextNodes[0].longhornDiskGi).toBeUndefined()
  })

  it('keeps the disk override when an edit leaves the definition disk alone', () => {
    const { onNodesChange } = renderPicker(pickerState(server(), 800))
    clickButton('Edit')
    setInputValue(inputByLabel('Notes'), 'Moved to the spare room')
    clickButton('Save changes')
    expect(onNodesChange).not.toHaveBeenCalled()
  })

  it('never reuses an id already in use (adversarial I4)', () => {
    const taken = server({ id: 'custom:7fffffff' })
    const { onCustomNodesChange, onNodesChange } = renderPicker(pickerState(taken))
    clickButton('Add your own server')
    setInputValue(inputByLabel('Server name'), 'New box')
    // Math.random 0.5 → id custom:7fffffff (taken); 0.25 → custom:3fffffff.
    // Installed here, right before the save, so nothing else consumes them.
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.5).mockReturnValueOnce(0.25)
    clickButton('Add server')
    const nextCustom = onCustomNodesChange.mock.calls[0][0] as CustomNode[]
    expect(nextCustom).toHaveLength(2)
    expect(nextCustom[1].id).toBe('custom:3fffffff')
    const nextNodes = onNodesChange.mock.calls[0][0] as PlanState['nodes']
    expect(nextNodes.some((n) => n.nodeId === 'custom:3fffffff')).toBe(true)
  })
})
