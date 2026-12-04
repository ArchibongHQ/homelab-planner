import { describe, expect, it } from 'vitest'
import appPickerSrc from '../components/AppPicker.tsx?raw'
import detailTabsSrc from '../components/DetailTabs.tsx?raw'
import helpButtonSrc from '../components/HelpButton.tsx?raw'
import nodePickerSrc from '../components/NodePicker.tsx?raw'
import pricesPageSrc from '../components/PricesPage.tsx?raw'
import verdictCardSrc from '../components/VerdictCard.tsx?raw'
import appSrc from '../App.tsx?raw'
import appsData from '../data/apps.json'
import infraData from '../data/infra.json'
import nodesData from '../data/nodes.json'
import pricesData from '../data/prices.json'
import tariffsData from '../data/tariffs.json'
import tiersData from '../data/tiers.json'
import { HELP, getHelp, type HelpContent } from './help.ts'
import { UPS_OPTIONS } from './planner.ts'

const FEATURE_KEYS = ['feature:monitoring', 'feature:switch', 'feature:ups', 'feature:custom-server']
// Help keys for the "Add your own server" form fields.
const CUSTOM_FIELD_KEYS = [
  'customfield:name',
  'customfield:arch',
  'customfield:vcpu',
  'customfield:ram',
  'customfield:power',
  'customfield:disk',
  'customfield:price',
  'customfield:notes',
]
// Help keys with no data-file row behind them: the Custom tier is a UI state,
// not a tier preset in tiers.json.
const EXTRA_KEYS = ['tier:custom']

// Names of other projects / reference identities that must never appear in
// help text (cross-project isolation + de-attribution).
const FORBIDDEN = ['Solar Planner', 'G.O.A.T.', 'ORACLE', 'kraken-config', 'bigbrovar']

function sentences(text: string): number {
  return text
    .split(/[.!?]+/)
    .filter((s) => s.trim().length > 0).length
}

function assertHelp(key: string) {
  const content: HelpContent | undefined = getHelp(key)
  expect(content, `missing help for ${key}`).toBeDefined()
  for (const part of ['what', 'usedFor', 'rationale'] as const) {
    const text = content?.[part] ?? ''
    expect(text.trim().length, `${key}.${part} must be non-empty`).toBeGreaterThan(0)
    expect(sentences(text), `${key}.${part} must be at most 4 sentences`).toBeLessThanOrEqual(4)
    for (const forbidden of FORBIDDEN) {
      expect(text, `${key}.${part} must not mention ${forbidden}`).not.toContain(forbidden)
    }
  }
}

describe('help coverage', () => {
  it('has non-empty what / used-for / rationale for every node type', () => {
    for (const node of nodesData.nodes) assertHelp(`node:${node.id}`)
  })

  it('has non-empty what / used-for / rationale for every platform app', () => {
    for (const app of appsData.apps) assertHelp(`app:${app.id}`)
  })

  it('has non-empty what / used-for / rationale for every infra app', () => {
    for (const app of infraData.apps) assertHelp(`infra:${app.id}`)
  })

  it('has non-empty what / used-for / rationale for every tier', () => {
    for (const tier of tiersData.tiers) assertHelp(`tier:${tier.id}`)
    assertHelp('tier:custom')
  })

  it('has non-empty what / used-for / rationale for every priced item', () => {
    for (const item of pricesData.items) assertHelp(`price:${item.item}`)
  })

  it('has non-empty what / used-for / rationale for every UPS option', () => {
    for (const ups of UPS_OPTIONS) assertHelp(`ups:${ups.name}`)
  })

  it('has non-empty what / used-for / rationale for every tariff band', () => {
    for (const band of tariffsData.bands) assertHelp(`band:${band.id}`)
  })

  it('has non-empty what / used-for / rationale for every feature entry', () => {
    for (const key of FEATURE_KEYS) assertHelp(key)
  })

  it('has non-empty what / used-for / rationale for every custom-server form field', () => {
    for (const key of CUSTOM_FIELD_KEYS) assertHelp(key)
  })

  it('has no orphan entries — every help key maps to a real item', () => {
    const expected = new Set<string>([
      ...nodesData.nodes.map((n) => `node:${n.id}`),
      ...appsData.apps.map((a) => `app:${a.id}`),
      ...infraData.apps.map((a) => `infra:${a.id}`),
      ...tiersData.tiers.map((t) => `tier:${t.id}`),
      ...pricesData.items.map((p) => `price:${p.item}`),
      ...UPS_OPTIONS.map((u) => `ups:${u.name}`),
      ...tariffsData.bands.map((b) => `band:${b.id}`),
      ...FEATURE_KEYS,
      ...CUSTOM_FIELD_KEYS,
      ...EXTRA_KEYS,
    ])
    for (const key of Object.keys(HELP)) {
      expect(expected.has(key), `orphan help entry ${key}`).toBe(true)
    }
    expect(Object.keys(HELP).length).toBe(expected.size)
  })

  it('returns undefined for an unknown key', () => {
    expect(getHelp('app:no-such-app')).toBeUndefined()
  })

  it('every helpId used by a component resolves — a typo must not silently drop a "?"', () => {
    // HelpButton renders null for an unknown key, so this test ties the
    // component usages back to the data: literal ids must resolve exactly,
    // and every templated `prefix:${...}` usage must resolve for every id
    // of that kind.
    const kindIds: Record<string, string[]> = {
      'node:': nodesData.nodes.map((n) => n.id),
      'app:': appsData.apps.map((a) => a.id),
      'infra:': infraData.apps.map((a) => a.id),
      'tier:': [...tiersData.tiers.map((t) => t.id), 'custom'],
      'price:': pricesData.items.map((p) => p.item),
      'band:': tariffsData.bands.map((b) => b.id),
      'ups:': UPS_OPTIONS.map((u) => u.name),
    }
    const sources = [
      appPickerSrc,
      detailTabsSrc,
      helpButtonSrc,
      nodePickerSrc,
      pricesPageSrc,
      verdictCardSrc,
      appSrc,
    ]
    const usages = sources.flatMap((src) =>
      [...src.matchAll(/helpId=\{`([^`]+)`\}|helpId="([^"]+)"/g)].map((m) => m[1] ?? m[2]),
    )
    expect(usages.length).toBeGreaterThan(0)
    for (const usage of usages) {
      const marker = usage.indexOf('${')
      if (marker === -1) {
        expect(getHelp(usage), `literal helpId ${usage} must resolve`).toBeDefined()
        continue
      }
      const prefix = usage.slice(0, marker)
      const ids = kindIds[prefix]
      expect(ids, `unknown helpId prefix ${prefix}`).toBeDefined()
      for (const id of ids ?? []) {
        expect(getHelp(`${prefix}${id}`), `helpId ${prefix}${id} must resolve`).toBeDefined()
      }
    }
  })
})
