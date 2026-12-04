# Homelab Planner by ArchibongHQ

Pick your nodes and apps, and get the hardware, storage, power and cost of a
K3s homelab that fits — plus a GitOps repository skeleton to build it from.

No account, no tracking. Everything runs on your device; the plan lives in
the URL, so a share link restores it exactly.

## Run it

```bash
npm install
npm run dev      # local preview
npm test         # unit tests
npm run build    # static site in dist/
npm run lint
```

Deploy `dist/` as a static site (GitHub Pages, or any static host). The plan
is saved in this browser and in the share link, so a refresh or a shared URL
restores it. (There is no service worker yet, so the app itself needs a
connection to load; the "works offline" line was removed until one ships.)

## How the sizing works

The engine (`src/engine/sizing.ts`) is pure functions with zero UI imports,
so it is unit-tested on its own:

- **Nodes** sum to vCPU, RAM, idle/load watts, and cost. A Proxmox VM adds its
  host's power (~15 W idle) because the host is real even when the VM is free.
- **Apps** sum CPU/memory requests and limits, Longhorn PVCs, and architecture
  (x86-only, ARM OK, ARM-degraded). 12 of the 15 reference apps are stateful.
- **Storage:** Longhorn usable = raw disk ÷ replica count, less a 30% reserve.
  Replica 2 is the default; a 1-node plan forces replica 1 and warns.
- **Power:** average draw sits a quarter of the way from idle to full load;
  a month is 720 hours. Band A is ₦209.50/kWh (NERC, frozen since July 2024);
  bills add 7.5% VAT.
- **Validation:** control-plane quorum (1 warns, 2 warns, 3 survives one
  failure), worker nodes present, app dependency chains, replicas vs storage
  nodes, storage fit, architecture fit, CPU / memory headroom (over-reserved
  CPU or memory is an error, limits above capacity warn), monitoring weight
  on the smallest node class, media volume sizing, and budget. Errors block
  the verdict; warnings explain the trade-off.

The 10-node reference shape reproduces exactly in tests: 36 vCPU, 56 Gi RAM,
1.5 TB raw / 750 Gi usable at replica 2, platform requests 1.46 cores /
5.91 Gi, 102 Gi of Longhorn PVCs plus a 20 Ti shared media volume, 92 W idle
/ 228 W load.

## Starter tiers

- **Solo** — one node, replica 1, no redundancy. Back it up.
- **Trio** — three nodes, each control + worker, replica 2. The smallest
  honest highly-available lab, and the default.
- **Kraken-class** — the 10-node reference shape (3 control + 7 workers).
- **Custom** — free-form.

## Prices

Nigerian street prices, refreshed 4 Dec 2026 from live listings
(`src/data/prices.json`, each with source and date): used HP Desk Mini 800 G2
₦60,000–₦85,000 (Ikeja), Raspberry Pi 4 4 GB ₦295,000 and Pi 5 4 GB ₦297,000
(Jumia), 512 GB NVMe ₦132,800–₦172,800, 8-port gigabit switch ₦35,000,
650 VA UPS ₦63,000–₦97,000. Prices are user-editable in the planner; the
totals follow what you enter. Two items have no Nigerian listing and are
marked as global estimates (ThinkCentre Tiny, Beelink N100).

The honest lesson in the table: a Pi 4 board costs ~3× its $100 global list
price in Nigeria, while a used mini PC costs less and gives four real x86
cores. If you must buy a Pi, the Pi 5 4 GB costs barely more and is 2–3×
faster.

## The GitOps export

**GitOps ZIP** downloads a repository skeleton generated from your plan:

- `bootstrap/root-platform.yaml` — the only file applied by hand, after
  installing ArgoCD. Infrastructure deploys first (wave 0), then platform
  apps (wave 1), each in sync-wave order.
- `infrastructure/*/application.yaml` — one ArgoCD Application per infra app
  (cert-manager, Longhorn, Traefik, monitoring…), Helm or git sourced.
- `platform/*/application.yaml` + `configs/<app>/NOTES.md` — one per
  chosen app. Configs ship as **notes, not manifests**: resources, storage
  and placement are filled in from your plan, and the container image is a
  clearly-marked TODO to set from the app's own upstream docs. A NOTES.md
  deploys nothing — add the app's own manifests there to make it real.
- Shared configs: wildcard certificate, issuers (staging first), NFS media
  volume, Longhorn backup schedule, Traefik middlewares.
- Repo hygiene: CI (yamllint → kubeconform → Trivy), Renovate (weekend,
  Africa/Lagos, Longhorn one minor at a time), one `.yamllint`, `.gitignore`
  that excludes secrets, and a README with your plan's numbers.

Everything is parameterized from your inputs (domain, LAN, NAS, load-balancer
IP). Three things are deliberately **not** in the export — ArgoCD itself,
MetalLB, and the Sealed Secrets controller — and the in-app Pre-flight tab
lists them in install order, including the warning to back up the Sealed
Secrets private key.

## License

MIT — see `LICENSE`. Copyright (c) 2026 Peter Archibong.
