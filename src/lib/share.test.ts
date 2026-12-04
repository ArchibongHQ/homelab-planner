import { describe, expect, it } from 'vitest'
import { decodePlan, encodePlan, parseSharedPlan, planFromUrl, planToUrl } from './share.ts'
import type { SharedPlan } from './share.ts'
import { buildZip, crc32, listZipNames } from './zip.ts'
import type { CustomNode } from '../engine/sizing.ts'

const CUSTOM_SERVER: CustomNode = {
  arch: 'x86_64',
  bootDiskGi: 250,
  extrasNgn: 0,
  id: 'custom:abcdef01',
  longhornDiskGi: 500,
  name: 'Tower (mine)',
  notes: '',
  priceNgn: 0,
  ramGi: 32,
  vcpu: 8,
  wattsIdle: 45,
  wattsLoad: 180,
}

const SAMPLE: SharedPlan = {
  apps: ['actual', 'sonarr'],
  bandId: 'A',
  budgetNgn: 2_000_000,
  domain: 'home.example',
  infra: ['cert-manager', 'longhorn'],
  lanCidr: '192.168.1.0/24',
  lbIp: '192.168.1.10',
  mediaTi: 4,
  monitoringOn: true,
  nasIp: '192.168.1.2',
  nasPath: '/mnt/tank/media',
  nodes: [{ nodeId: 'hp-g2-mini', qty: 3, role: 'both' }],
  replicaCount: 2,
  retentionDays: 90,
  tierId: 'trio',
}

describe('share links', () => {
  it('round-trips a plan through encode/decode', () => {
    expect(decodePlan(encodePlan(SAMPLE))).toEqual(SAMPLE)
  })

  it('round-trips through a full URL', () => {
    const url = planToUrl('https://example.com/homelab-planner/', SAMPLE)
    expect(planFromUrl(url)).toEqual(SAMPLE)
  })

  it('returns null for every malformed input instead of throwing', () => {
    expect(decodePlan(null)).toBeNull()
    expect(decodePlan('')).toBeNull()
    expect(decodePlan('%%%')).toBeNull()
    expect(decodePlan('not-base64!!')).toBeNull()
    expect(planFromUrl('not a url')).toBeNull()
    expect(planFromUrl('https://example.com/')).toBeNull()
    expect(planFromUrl('https://example.com/?plan=%%%')).toBeNull()
    // Valid base64, invalid JSON.
    expect(parseSharedPlan('hello')).toBeNull()
    // Valid JSON, wrong shape.
    expect(parseSharedPlan('{"apps": "nope"}')).toBeNull()
    expect(parseSharedPlan('{"nodes": [{"nodeId": 1}]}')).toBeNull()
    expect(parseSharedPlan('[]')).toBeNull()
    expect(parseSharedPlan('null')).toBeNull()
  })

  it('keeps Unicode (domain names, notes) intact', () => {
    const plan = { ...SAMPLE, domain: 'müller.example' }
    expect(decodePlan(encodePlan(plan))?.domain).toBe('müller.example')
  })

  it('round-trips custom servers in the link', () => {
    const plan: SharedPlan = {
      ...SAMPLE,
      customNodes: [CUSTOM_SERVER],
      nodes: [{ nodeId: 'custom:abcdef01', qty: 1, role: 'both' }],
    }
    expect(decodePlan(encodePlan(plan))).toEqual(plan)
    expect(planFromUrl(planToUrl('https://example.com/', plan))).toEqual(plan)
  })

  it('rejects a malformed customNodes field instead of trusting it', () => {
    // A non-array is unreadable; non-object entries inside the array parse
    // here and are dropped later by stateFromShared, not fatal.
    expect(parseSharedPlan(JSON.stringify({ ...SAMPLE, customNodes: 'nope' }))).toBeNull()
    expect(parseSharedPlan(JSON.stringify({ ...SAMPLE, customNodes: [42] }))).not.toBeNull()
    expect(parseSharedPlan(JSON.stringify({ ...SAMPLE, customNodes: [null] }))).not.toBeNull()
  })
})

describe('zip writer', () => {
  it('has the known CRC-32 of "123456789"', () => {
    const bytes = new TextEncoder().encode('123456789')
    expect(crc32(bytes)).toBe(0xcbf43926)
  })

  it('builds a zip whose central directory lists every file', () => {
    const zip = buildZip([
      { content: 'hello', path: 'b.txt' },
      { content: '# title\n', path: 'a/README.md' },
    ])
    // Local file header signature.
    expect(zip[0]).toBe(0x50)
    expect(zip[1]).toBe(0x4b)
    expect(listZipNames(zip)).toEqual(['a/README.md', 'b.txt'])
  })

  it('is deterministic: same input, same bytes', () => {
    const entries = [{ content: 'x', path: 'x.txt' }]
    expect(buildZip(entries)).toEqual(buildZip(entries))
  })

  it('rejects duplicate and unsafe paths', () => {
    expect(() => buildZip([
      { content: 'a', path: 'x.txt' },
      { content: 'b', path: 'x.txt' },
    ])).toThrow('duplicate')
    expect(() => buildZip([{ content: 'a', path: '../escape.txt' }])).toThrow('unsafe')
    expect(() => buildZip([{ content: 'a', path: '/abs.txt' }])).toThrow('unsafe')
  })

  it('stores file content verbatim (STORE method)', () => {
    const zip = buildZip([{ content: 'hello world', path: 'a.txt' }])
    // Local header is 30 bytes + 5-byte name; content follows immediately.
    const text = new TextDecoder().decode(zip.slice(35, 46))
    expect(text).toBe('hello world')
  })
})
