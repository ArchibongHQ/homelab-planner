import { describe, expect, it } from 'vitest'
import appsData from '../data/apps.json'
import infraData from '../data/infra.json'
import nodesData from '../data/nodes.json'
import tiersData from '../data/tiers.json'
import { averageWatts, sumApps, sumInfra, sumNodes } from '../engine/sizing.ts'
import type { AppSpec, InfraApp, NodeType, TierPreset } from '../engine/sizing.ts'
import { backupTargetPath, generateGitops, isValidDomain, isValidHostname, isValidIpv4, safeDomain, safeHost, safePath } from './gitops.ts'
import { applyTier, defaultState } from './planner.ts'
import { buildReportHtml } from './report.ts'

const nodes = nodesData.nodes as NodeType[]
const apps = appsData.apps as AppSpec[]
const infra = infraData.apps as InfraApp[]
const tiers = tiersData.tiers as TierPreset[]

function krakenInput() {
  const state = defaultState(tiers)
  const tier = tiers.find((t) => t.id === 'kraken-class')!
  state.tierId = 'kraken-class'
  state.nodes = tier.nodes.map((n) => ({ ...n }))
  state.apps = [...tier.apps]
  state.replicaCount = tier.defaultReplica
  state.infra = infra.map((a) => a.id)
  state.monitoringOn = true
  state.domain = 'home.example'
  state.nasIp = '192.168.1.2'
  state.nasPath = '/mnt/tank/media'
  state.lbIp = '192.168.1.10'
  state.mediaTi = 20
  const nodeTotals = sumNodes(state.nodes, nodes)
  return {
    appSpecs: apps,
    appTotals: sumApps(state.apps, apps),
    avgWatts: averageWatts(nodeTotals.idleW, nodeTotals.loadW),
    effectiveReplica: 2,
    infraApps: infra,
    infraTotals: sumInfra(state.infra, nodeTotals.count, infra),
    nodeTotals,
    pricePerKwh: 209.5,
    state,
  }
}

const FORBIDDEN = [
  'bigbrovar',
  'kraken',
  'homelab.org.ng',
  '172.42.',
  'openculture',
  'gmail.com',
  '1303864558',
]

describe('sanitizers', () => {
  it('keeps a clean domain, strips a hostile one', () => {
    expect(safeDomain('home.example')).toBe('home.example')
    expect(safeDomain('x"><script>alert(1)</script>.example')).toBe('xscriptalert1script.example')
    expect(safeDomain('!!!')).toBe('home.example')
  })

  it('rejects a hostile host and path', () => {
    expect(safeHost('192.168.1.2', 'fallback')).toBe('192.168.1.2')
    expect(safeHost('a"; rm -rf /', 'fallback')).toBe('fallback')
    expect(safePath('/mnt/tank/media', '/fallback')).toBe('/mnt/tank/media')
    expect(safePath('relative/path', '/fallback')).toBe('/fallback')
    expect(safePath("/mnt/x'\n", '/fallback')).toBe('/fallback')
  })

  it('derives the backup path from the media path', () => {
    expect(backupTargetPath('/mnt/tank/media')).toBe('/mnt/tank/longhorn-backup')
    expect(backupTargetPath('/mnt/data')).toBe('/mnt/data/longhorn-backup')
  })
})

describe('gitops export', () => {
  it('generates a full skeleton for the 10-node plan', () => {
    const files = generateGitops(krakenInput())
    const paths = files.map((f) => f.path)
    expect(paths).toContain('bootstrap/root-platform.yaml')
    expect(paths).toContain('README.md')
    expect(paths).toContain('.github/workflows/validate.yaml')
    expect(paths).toContain('renovate.json')
    expect(paths).toContain('.yamllint')
    expect(paths).toContain('.gitignore')
    expect(paths).toContain('configs/certificates/wildcard.yaml')
    expect(paths).toContain('configs/nfs-volumes/media-pv.yaml')
    expect(paths).toContain('configs/longhorn-backup/recurring-jobs.yaml')
    // 17 infra apps + 15 platform apps + 15 notes + shared files.
    expect(files.length).toBeGreaterThan(50)
    for (const app of ['cert-manager', 'longhorn', 'traefik', 'kube-prometheus-stack']) {
      expect(paths).toContain(`infrastructure/${app}/application.yaml`)
    }
    for (const app of ['ghost', 'sonarr', 'influxdb', 'rana']) {
      expect(paths).toContain(`platform/${app}/application.yaml`)
      expect(paths).toContain(`configs/${app}/NOTES.md`)
      expect(paths).not.toContain(`configs/${app}/values.yaml`)
    }
  })

  it('carries no reference identity or hardcoded reference values', () => {
    const files = generateGitops(krakenInput())
    const all = files.map((f) => f.content).join('\n')
    for (const forbidden of FORBIDDEN) {
      expect(all.toLowerCase()).not.toContain(forbidden)
    }
  })

  it('uses the user domain, NAS and load-balancer IP everywhere', () => {
    const files = generateGitops(krakenInput())
    const all = files.map((f) => f.content).join('\n')
    expect(all).toContain('*.home.example')
    expect(all).toContain('192.168.1.2')
    expect(all).toContain('/mnt/tank/media')
    expect(all).toContain('192.168.1.10')
    expect(all).toContain('20Ti')
  })

  it('prints the plan numbers in the generated README', () => {
    const files = generateGitops(krakenInput())
    const readme = files.find((f) => f.path === 'README.md')!.content
    expect(readme).toContain('Nodes: 10 (36 vCPU, 56 Gi RAM)')
    expect(readme).toContain('222 Gi (Longhorn)')
    expect(readme).toContain('Pre-flight')
    expect(readme).toContain('back up its private key')
  })

  it('sanitizes a hostile domain in the export', () => {
    const input = krakenInput()
    input.state.domain = 'x"><script>alert(1)</script>.example'
    const files = generateGitops(input)
    const all = files.map((f) => f.content).join('\n')
    expect(all).not.toContain('<script>')
    expect(all).toContain('*.xscriptalert1script.example')
  })
})

describe('printable report', () => {
  it('escapes hostile user input instead of rendering it', () => {
    const input = krakenInput()
    input.state.domain = '"><script>alert(1)</script>'
    const html = buildReportHtml({
      ...input,
      warnings: ['<img src=x onerror=alert(1)>'],
    })
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('contains the plan numbers', () => {
    const input = krakenInput()
    const html = buildReportHtml({ ...input, warnings: [] })
    expect(html).toContain('10 (36 vCPU, 56 Gi RAM)')
    expect(html).toContain('₦2,052,400')
    expect(html).toContain('home.example')
  })
})

describe('helm values nestings (C1)', () => {
  const files = generateGitops(krakenInput())
  const content = (path: string) => files.find((f) => f.path === path)?.content ?? ''
  const valuesOf = (app: string) => {
    const yaml = content(`infrastructure/${app}/application.yaml`)
    const i = yaml.indexOf('valuesObject:')
    return i >= 0 ? yaml.slice(i) : ''
  }

  it('longhorn uses the real value keys', () => {
    const values = valuesOf('longhorn')
    expect(values).toContain('defaultSettings:\n          defaultReplicaCount: 2')
    expect(values).toContain('persistence:\n          defaultClassReplicaCount: 2')
    expect(values).toContain('defaultBackupStore:\n          backupTarget:')
    expect(values).not.toMatch(/\n        defaultReplicaCount:/)
    expect(values).not.toMatch(/\n        defaultClassReplicaCount:/)
  })

  it('traefik pins the load-balancer IP under service.spec and sets replicas under deployment', () => {
    const values = valuesOf('traefik')
    expect(values).toContain("service:\n          spec:\n            loadBalancerIP: '192.168.1.10'")
    expect(values).toContain('deployment:\n          replicas: 2')
    expect(values).not.toMatch(/\n          loadBalancerIP:/)
    expect(values).not.toMatch(/\n        replicas: 2/)
  })

  it('kube-prometheus-stack sets retention under prometheusSpec, skipCrds in spec.source.helm', () => {
    const yaml = content('infrastructure/kube-prometheus-stack/application.yaml')
    expect(valuesOf('kube-prometheus-stack')).toContain(
      'prometheus:\n          prometheusSpec:\n            retention: 30d',
    )
    expect(valuesOf('kube-prometheus-stack')).not.toContain('skipCrds: true')
    expect(yaml).toContain('helm:\n      skipCrds: true')
  })

  it('loki uses limits_config retention with the compactor enabled', () => {
    const values = valuesOf('loki-stack')
    expect(values).toContain('loki:\n          limits_config:\n            retention_period: 744h')
    expect(values).toContain('compactor:\n            retention_enabled: true')
    expect(values).not.toMatch(/\n          retention: 744h/)
  })
})

describe('application paths cross-reference (C2)', () => {
  const files = generateGitops(krakenInput())
  const paths = files.map((f) => f.path)
  const appFiles = files.filter(
    (f) => f.path.startsWith('infrastructure/') || f.path.startsWith('platform/'),
  )
  const referenced = [
    ...new Set(
      appFiles.flatMap((f) => [...f.content.matchAll(/path: (\S+)/g)].map((m) => m[1])),
    ),
  ]

  it('every application path holds at least one generated file', () => {
    for (const dir of referenced) {
      expect(paths.some((p) => p.startsWith(`${dir}/`)), `no generated file under ${dir}`).toBe(
        true,
      )
    }
  })

  it('every generated file under configs/ is referenced by some application path', () => {
    const configFiles = paths.filter((p) => p.startsWith('configs/'))
    expect(configFiles.length).toBeGreaterThan(0)
    // .gitkeep and NOTES.md count too: a user-facing home that no
    // Application syncs silently swallows whatever the user puts in it.
    // (This is how the sealed-secrets home slipped through when only
    // *.yaml was checked.)
    expect(configFiles.some((p) => p.endsWith('.gitkeep'))).toBe(true)
    expect(configFiles.some((p) => p.endsWith('NOTES.md'))).toBe(true)
    for (const file of configFiles) {
      expect(
        referenced.some((dir) => file.startsWith(`${dir}/`)),
        `${file} is not covered by any application path`,
      ).toBe(true)
    }
  })

  it('configs/sealed-secrets/ is synced by the sealed-secrets-configs app', () => {
    const content = (path: string) => files.find((f) => f.path === path)?.content ?? ''
    expect(content('infrastructure/sealed-secrets-configs/application.yaml')).toContain(
      'path: configs/sealed-secrets',
    )
    expect(content('infrastructure/sealed-secrets-configs/application.yaml')).not.toContain(
      'path: configs/sealed-secrets-configs',
    )
    // The old unsynced home must be gone entirely.
    expect(files.some((f) => f.path.startsWith('configs/sealed-secrets-configs/'))).toBe(false)
    expect(files.some((f) => f.path === 'configs/sealed-secrets/.gitkeep')).toBe(true)
  })
})

describe('argocd ingress middleware', () => {
  it('the ArgoCD IngressRoute attaches the security-headers middleware', () => {
    const files = generateGitops(krakenInput())
    const ingress =
      files.find((f) => f.path === 'configs/argocd-ingress/ingress.yaml')?.content ?? ''
    expect(ingress).toContain('middlewares:')
    expect(ingress).toContain('name: security-headers')
    expect(ingress).toContain('namespace: traefik')
  })
})

describe('effective replica and prune (H4, H5)', () => {
  it('a 1-node plan exports replica 1 for longhorn and traefik', () => {
    const solo = applyTier('solo', tiers)
    expect(solo).not.toBeNull()
    const state = {
      ...defaultState(tiers),
      apps: solo!.apps,
      infra: infra.map((a) => a.id),
      nodes: solo!.nodes,
      replicaCount: 2, // the plan asked for 2; the export must use the effective 1
      tierId: 'solo',
    }
    const nodeTotals = sumNodes(state.nodes, nodes)
    const input = {
      ...krakenInput(),
      appSpecs: apps,
      appTotals: sumApps(state.apps, apps),
      effectiveReplica: 1,
      infraApps: infra,
      infraTotals: sumInfra(state.infra, nodeTotals.count, infra),
      nodeTotals,
      state,
    }
    const files = generateGitops(input)
    const content = (path: string) => files.find((f) => f.path === path)?.content ?? ''
    expect(content('infrastructure/longhorn/application.yaml')).toContain('defaultReplicaCount: 1')
    expect(content('infrastructure/longhorn/application.yaml')).toContain(
      'defaultClassReplicaCount: 1',
    )
    expect(content('infrastructure/traefik/application.yaml')).toContain('replicas: 1')
  })

  it('nfs-volumes does not prune, everything else does', () => {
    const files = generateGitops(krakenInput())
    const content = (path: string) => files.find((f) => f.path === path)?.content ?? ''
    expect(content('infrastructure/nfs-volumes/application.yaml')).toContain('prune: false')
    expect(content('infrastructure/longhorn/application.yaml')).toContain('prune: true')
    expect(content('platform/ghost/application.yaml')).toContain('prune: true')
  })

  it('the gitignore no longer ignores sealed-secrets manifests (H6)', () => {
    const files = generateGitops(krakenInput())
    const gitignore = files.find((f) => f.path === '.gitignore')?.content ?? ''
    expect(gitignore).not.toContain('configs/sealed-secrets/*.yaml')
    expect(gitignore).toContain('!configs/sealed-secrets/.gitkeep')
    expect(files.map((f) => f.path)).toContain('configs/sealed-secrets/.gitkeep')
  })

  it('mediaTi 0 omits the media volume entirely (H7)', () => {
    const input = krakenInput()
    input.state.mediaTi = 0
    const files = generateGitops(input)
    const paths = files.map((f) => f.path)
    expect(paths).not.toContain('configs/nfs-volumes/media-pv.yaml')
    expect(paths).toContain('configs/nfs-volumes/NOTES.md')
    expect(files.map((f) => f.content).join('\n')).not.toContain('0Ti')
  })

  it('platform apps get NOTES.md, not a values stub (H8)', () => {
    const files = generateGitops(krakenInput())
    const notes = files.find((f) => f.path === 'configs/influxdb/NOTES.md')
    expect(notes).toBeDefined()
    expect(notes?.content).toContain('deploys nothing')
    expect(notes?.content).toContain('20 Gi')
    expect(files.map((f) => f.path)).not.toContain('configs/influxdb/values.yaml')
  })
})

describe('safePath and validators (I1, I9)', () => {
  it('safePath falls back on colon-space and hash', () => {
    expect(safePath('/mnt/a: b', '/fallback')).toBe('/fallback')
    expect(safePath('/mnt/a #b', '/fallback')).toBe('/fallback')
    expect(safePath('/mnt/a:b', '/fallback')).toBe('/mnt/a:b')
  })

  it('validates IPv4, hostnames and domains', () => {
    expect(isValidIpv4('192.168.1.250')).toBe(true)
    expect(isValidIpv4('256.256.256.256')).toBe(false)
    expect(isValidIpv4('192.168.1')).toBe(false)
    expect(isValidHostname('nas-1')).toBe(true)
    expect(isValidHostname('-x')).toBe(false)
    expect(isValidHostname('a..b')).toBe(false)
    expect(isValidDomain('home.example')).toBe(true)
    expect(isValidDomain('home')).toBe(false)
    expect(isValidDomain('..')).toBe(false)
    expect(isValidDomain('-')).toBe(false)
  })
})

describe('CI workflow (I15)', () => {
  it('pins actions by verified SHA and verifies the kubeconform download', () => {
    const files = generateGitops(krakenInput())
    const ci = files.find((f) => f.path === '.github/workflows/validate.yaml')?.content ?? ''
    expect(ci).toContain('actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2')
    expect(ci).toContain('aquasecurity/trivy-action@57a97c7e7821a5776cebc9bb87c984fa69cba8f1 # v0.35.0')
    expect(ci).toContain('2ff56999a6ed9e96fe5ab9ee52271f2db5335baf7f17789035b9561970cdd3eb')
    expect(ci).not.toContain('sudo mv')
    expect(ci).toContain('-strict')
    expect(ci).toContain('-summary')
    expect(ci).toContain('bootstrap/ infrastructure/ platform/ configs/')
    expect(ci).toContain('datreeio/CRDs-catalog')
    expect(ci).toContain('cert-manager/cert-manager')
    expect(ci).toContain('sealed-secrets')
  })
})

describe('report record (I21)', () => {
  it('dates in WAT and records nodes, apps, replicas, retention and UPS', () => {
    const input = krakenInput()
    const html = buildReportHtml({
      ...input,
      appNames: input.appSpecs.filter((a) => input.state.apps.includes(a.id)).map((a) => a.name),
      effectiveReplica: 2,
      nodeTypes: nodes,
      warnings: [],
    })
    expect(html).toMatch(/\d{4}-\d{2}-\d{2} \(WAT\)/)
    expect(html).toContain('HP Desk Mini 800 G2')
    expect(html).toContain('Ghost')
    expect(html).toContain('Storage replicas')
    expect(html).toContain('90 days')
    expect(html).toContain('Blue Gate 650 VA')
    expect(html).toContain('home.example')
  })
})
