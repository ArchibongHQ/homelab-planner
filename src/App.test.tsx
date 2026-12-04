// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'

describe('App smoke test', () => {
  it('renders the planner with tiers, apps and export actions', () => {
    window.history.replaceState(null, '', '/')
    const html = renderToStaticMarkup(<App />)
    expect(html).toContain('Homelab Planner')
    expect(html).toContain('Trio')
    expect(html).toContain('Ghost')
    expect(html).toContain('GitOps ZIP')
    expect(html).toContain('PDF report')
    expect(html).toContain('Copy share link')
  })

  it('renders defaults instead of crashing on a malformed ?plan=', () => {
    window.history.replaceState(null, '', '/?plan=%%%')
    const html = renderToStaticMarkup(<App />)
    expect(html).toContain('Homelab Planner')
    expect(html).toContain('Trio')
    expect(html).toContain('Share link could not be read — showing defaults.')
    window.history.replaceState(null, '', '/')
  })

  it('says so when a share link carries an unknown tariff band (I8)', async () => {
    const { encodePlan } = await import('./lib/share.ts')
    const encoded = encodePlan({
      apps: ['actual'],
      bandId: 'Z',
      budgetNgn: 1000000,
      domain: 'band.example',
      infra: [],
      lanCidr: '10.0.0.0/24',
      lbIp: '10.0.0.10',
      mediaTi: 2,
      monitoringOn: false,
      nasIp: '10.0.0.2',
      nasPath: '/mnt/media',
      nodes: [{ nodeId: 'hp-g2-mini', qty: 1, role: 'both' }],
      replicaCount: 1,
      retentionDays: 30,
      tierId: 'solo',
    })
    window.history.replaceState(null, '', `/?plan=${encoded}`)
    const html = renderToStaticMarkup(<App />)
    expect(html).toContain('band.example')
    expect(html).toContain('Share link had an unknown tariff band — using Band A.')
    window.history.replaceState(null, '', '/')
  })

  it('renders a shared plan from a valid ?plan=', async () => {
    const { encodePlan } = await import('./lib/share.ts')
    const encoded = encodePlan({
      apps: ['actual'],
      bandId: 'A',
      budgetNgn: 1000000,
      domain: 'shared.example',
      infra: [],
      lanCidr: '10.0.0.0/24',
      lbIp: '10.0.0.10',
      mediaTi: 2,
      monitoringOn: false,
      nasIp: '10.0.0.2',
      nasPath: '/mnt/media',
      nodes: [{ nodeId: 'hp-g2-mini', qty: 1, role: 'both' }],
      replicaCount: 1,
      retentionDays: 30,
      tierId: 'solo',
    })
    window.history.replaceState(null, '', `/?plan=${encoded}`)
    const html = renderToStaticMarkup(<App />)
    expect(html).toContain('shared.example')
    expect(html).toContain('Solo')
    window.history.replaceState(null, '', '/')
  })

  it('renders a shared plan with a custom server', async () => {
    const { encodePlan } = await import('./lib/share.ts')
    const encoded = encodePlan({
      apps: ['actual'],
      bandId: 'A',
      budgetNgn: 1000000,
      customNodes: [
        {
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
        },
      ],
      domain: 'custom.example',
      infra: [],
      lanCidr: '10.0.0.0/24',
      lbIp: '10.0.0.10',
      mediaTi: 2,
      monitoringOn: false,
      nasIp: '10.0.0.2',
      nasPath: '/mnt/media',
      nodes: [{ nodeId: 'custom:abcdef01', qty: 1, role: 'both' }],
      replicaCount: 1,
      retentionDays: 30,
      tierId: 'custom',
    })
    window.history.replaceState(null, '', `/?plan=${encoded}`)
    const html = renderToStaticMarkup(<App />)
    expect(html).toContain('custom.example')
    expect(html).toContain('Tower (mine)')
    expect(html).toContain('Your server')
    window.history.replaceState(null, '', '/')
  })

  it('says so when a share link carries more custom servers than the cap (adversarial I2)', async () => {
    const { encodePlan } = await import('./lib/share.ts')
    const five = [1, 2, 3, 4, 5].map((i) => ({
      arch: 'x86_64' as const,
      bootDiskGi: 250,
      extrasNgn: 0,
      id: `custom:0000000${i}`,
      longhornDiskGi: 500,
      name: `Box ${i}`,
      notes: '',
      priceNgn: 0,
      ramGi: 32,
      vcpu: 8,
      wattsIdle: 45,
      wattsLoad: 180,
    }))
    const encoded = encodePlan({
      apps: ['actual'],
      bandId: 'A',
      budgetNgn: 1000000,
      customNodes: five,
      domain: 'cap.example',
      infra: [],
      lanCidr: '10.0.0.0/24',
      lbIp: '10.0.0.10',
      mediaTi: 2,
      monitoringOn: false,
      nasIp: '10.0.0.2',
      nasPath: '/mnt/media',
      nodes: five.map((n) => ({ nodeId: n.id, qty: 1, role: 'both' as const })),
      replicaCount: 1,
      retentionDays: 30,
      tierId: 'custom',
    })
    window.history.replaceState(null, '', `/?plan=${encoded}`)
    const html = renderToStaticMarkup(<App />)
    expect(html).toContain('cap.example')
    expect(html).toContain('could not keep (max 4)')
    expect(html).toContain('Box 4')
    expect(html).not.toContain('Box 5')
    window.history.replaceState(null, '', '/')
  })

  it('says so when the saved plan is corrupt instead of silently defaulting (adversarial I3)', () => {
    window.localStorage.setItem('homelab-planner-state-v1', '{not json')
    window.history.replaceState(null, '', '/')
    const html = renderToStaticMarkup(<App />)
    expect(html).toContain('Homelab Planner')
    expect(html).toContain('Saved plan could not be read — showing defaults.')
    window.localStorage.removeItem('homelab-planner-state-v1')
    window.history.replaceState(null, '', '/')
  })

  it('says so when a tier preset drops your own servers from the plan (adversarial I1)', async () => {
    const { encodePlan } = await import('./lib/share.ts')
    const encoded = encodePlan({
      apps: ['actual'],
      bandId: 'A',
      budgetNgn: 1000000,
      customNodes: [
        {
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
        },
      ],
      domain: 'tier-drop.example',
      infra: [],
      lanCidr: '10.0.0.0/24',
      lbIp: '10.0.0.10',
      mediaTi: 2,
      monitoringOn: false,
      nasIp: '10.0.0.2',
      nasPath: '/mnt/media',
      nodes: [{ nodeId: 'custom:abcdef01', qty: 1, role: 'both' }],
      replicaCount: 1,
      retentionDays: 30,
      tierId: 'custom',
    })
    window.history.replaceState(null, '', `/?plan=${encoded}`)
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    act(() => {
      root.render(<App />)
    })
    expect(container.textContent).toContain('Tower (mine)')
    const solo = [...container.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Solo',
    )
    expect(solo, 'Solo tier button must exist').toBeDefined()
    act(() => {
      solo?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    expect(container.textContent).toContain('left the plan')
    // The definition stays listed under "Your own servers" at qty 0, but
    // the plan itself is Solo's 1 node — the custom 8 vCPU / 32 Gi are out.
    expect(container.textContent).toContain('1 · 4 vCPU · 8 Gi RAM')
    act(() => {
      root.unmount()
    })
    container.remove()
    window.localStorage.removeItem('homelab-planner-state-v1')
    window.history.replaceState(null, '', '/')
  })
})
