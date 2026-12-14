# Homelab Planner

**Homelab Planner is a web application to help people planning a home server cluster size nodes, storage, power and cost before buying hardware with Nigerian street prices and an exported repository skeleton to build from.**

**Status:** active · latest release [v0.1.0](https://github.com/ArchibongHQ/homelab-planner/releases/tag/v0.1.0) · runs in the browser as a static site, no account and no backend.

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/ArchibongHQ/homelab-planner)](https://github.com/ArchibongHQ/homelab-planner/releases/tag/v0.1.0)

**Try it:** [homelab-planner-archibonghq.netlify.app](https://homelab-planner-archibonghq.netlify.app/) — pick a starter tier, adjust nodes and apps, read the verdict. Or run it locally:

```bash
git clone https://github.com/ArchibongHQ/homelab-planner.git
cd homelab-planner
npm install
npm run dev
```

No account, no API key, no tracking. Everything runs on your device; the plan lives in the URL, so a share link restores it exactly. The planner never provisions anything, never touches a cluster, and never spends money — it plans, validates and exports files for you to review.

## Contents

[What It Does](#what-it-does) · [Why I Built It](#why-i-built-it) · [Workflow](#workflow) · [Architecture](#architecture) · [Quick Start](#quick-start) · [Standard Procedure](#standard-procedure) · [Configuration, Privacy and Safety](#configuration-privacy-and-safety) · [Starter Tiers](#starter-tiers) · [Prices](#prices) · [The GitOps Export](#the-gitops-export) · [Repository Map](#repository-map) · [Development](#development) · [Status and Roadmap](#status-and-roadmap) · [Contributing](#contributing) · [Legal](#legal) · [Licence](#licence)

## What It Does

- **Sizes the hardware.** Pick nodes (used mini PCs, Raspberry Pi boards, a Proxmox VM, or up to 4 of your own servers) and apps; get total vCPU, RAM, idle/load watts and cost.
- **Sizes storage honestly.** Longhorn usable capacity is raw disk divided by replica count, less a 30% reserve — not the number on the drive label.
- **Prices power in naira.** Average draw, a 720-hour month, Nigerian tariff bands and VAT, so the running cost is part of the decision, not a surprise after it.
- **Validates the plan.** Control-plane quorum, worker presence, app dependency chains, replicas against storage nodes, storage fit, architecture fit (x86-only, ARM OK, ARM-degraded), CPU/memory headroom, monitoring weight on small nodes, media volume sizing and budget. Errors block the verdict; warnings explain the trade-off.
- **Exports a GitOps skeleton.** A ZIP with ArgoCD Applications in sync-wave order, per-app config notes filled in from your plan, and repo hygiene (CI, Renovate, secret-excluding `.gitignore`) — see [The GitOps Export](#the-gitops-export).
- **Shares by link.** The whole plan is encoded in the URL and saved in the browser, so a refresh or a shared link restores it exactly.

**What it deliberately does not do:** it does not install K3s, ArgoCD or anything else; it does not connect to your cluster or your LAN; it does not order hardware; and the exported app configs are notes to complete, not ready-to-apply manifests. If you want a one-click installer, use something else — this tool is for deciding what to build and what it will cost, before you commit.

**Who it is for:** anyone planning a small K3s homelab on real budgets, especially where imported boards cost far more than their global list price. Who should skip it: anyone who already runs a cluster and only needs day-2 tooling, or who wants managed hosting instead of owning hardware.

## Why I Built It

**Problem.** Homelab guides size clusters from global list prices and best-case storage maths. In Nigeria a Raspberry Pi 4 board costs about 3× its $100 global list price, while a used mini PC costs less and gives four real x86 cores — so the standard advice points at the wrong hardware. Storage and power get the same treatment: raw disk quoted as usable, idle watts quoted as the bill.

**Decisions.**

- *Nigerian street prices, dated and sourced, user-editable* — over global list prices. Two items with no Nigerian listing are marked as global estimates, never dressed up as local quotes.
- *Requests, not limits, size the plan* — the scheduler reserves requests, so headroom is computed from what is actually reserved. Over-reserved CPU or memory is an error, not a warning.
- *Replica-aware storage with a reserve* — usable capacity divides by replica count and keeps 30% back, because a full Longhorn volume is an outage you scheduled yourself.
- *Export notes, not fake manifests* — per-app configs ship as `NOTES.md` with resources, storage and placement filled in and the container image as a marked TODO from the app's own upstream docs. A skeleton that pretends to deploy would be worse than one that says what is missing.
- *No backend* — the plan lives in the URL and the browser. Nothing to sign up for, nothing to leak, and a share link is the whole state.

**Outcome.** A working planner with three starter tiers (Solo, Trio, Kraken-class), 15 platform apps and 17 infra apps in the catalogue, a pure sizing engine with its own unit tests, and a GitOps ZIP export. The 10-node reference shape reproduces exactly in tests: 36 vCPU, 56 Gi RAM, 1.5 TB raw / 750 Gi usable at replica 2, platform requests 1.46 cores / 5.91 Gi, 102 Gi of Longhorn PVCs plus a 20 Ti shared media volume, 92 W idle / 228 W load. It is released as v0.1.0 with a downloadable static build. No user numbers are claimed; none have been measured.

**What it taught / what is next.** The honest numbers changed the recommendation: in this market the used mini PC beats the Pi on cost per core, and the planner now says so in the node list itself. Next gaps are named in [Status and Roadmap](#status-and-roadmap) — a service worker for true offline use is the known one.

## Workflow

1. **Pick a starter tier** — Solo, Trio or Kraken-class — or start free-form.
2. **Adjust nodes.** Quantities, roles (control, worker, both), storage disk per node, price per node. Add your own servers if you already own hardware.
3. **Pick apps.** Requests, limits, storage and architecture are summed as you choose; dependency chains are checked.
4. **Set the settings.** Domain, budget, LAN, load-balancer and NAS addresses, shared media volume, storage replicas, monitoring on or off.
5. **Read the verdict.** Totals for compute, storage, power and cost, with every error and warning named. Fix errors until the plan fits; warnings are trade-offs you accept knowingly.
6. **Share or export.** Copy the share link, download the PDF report, or download the GitOps ZIP and follow its Pre-flight tab in install order.

```mermaid
flowchart LR
  A[Starter tier] --> B[Nodes]
  B --> C[Apps]
  C --> D[Settings]
  D --> E{Sizing engine<br/>+ validation}
  E -->|errors| B
  E -->|fits, warnings named| F[Verdict: cost, power, storage]
  F --> G[Share link]
  F --> H[PDF report]
  F --> I[GitOps ZIP]
```

Text equivalent: tier → nodes → apps → settings → sizing and validation; errors send you back to adjust, a fitting plan produces the verdict and three outputs — share link, PDF report, GitOps ZIP. There is no step where the planner acts on a real cluster; every output is a file or a link for you to review.

## Architecture

| Part | What it owns |
|---|---|
| `src/engine/sizing.ts` | Pure sizing and validation functions, zero UI imports, unit-tested on their own |
| `src/data/*.json` | Node, app, infra, tier, price and tariff catalogues — data, not code, so prices can be refreshed without touching logic |
| `src/lib/planner.ts`, `share.ts` | Plan state and URL encoding; the share link is the state |
| `src/lib/gitops.ts`, `zip.ts` | GitOps skeleton generation and ZIP packaging, in the browser |
| `src/lib/report.ts` | PDF report generation |
| `src/components/` | Node picker, app picker, verdict card, detail tabs, prices page, help |
| `src/App.tsx` | Composition: nodes → apps → settings → verdict |

**Stack, and why:** React 19 + TypeScript for a typed, componentised planner; Vite for the build, with a relative base so the static output works from any host or sub-path; Tailwind CSS 4 for styling; Vitest for unit tests; oxlint for linting. No backend, no database, no analytics.

**Data flow.** Inputs enter in the browser, are sized by pure functions, and leave only as things you explicitly take: a share link you copy, a PDF or ZIP you download. The plan is also saved in this browser so a refresh restores it. Nothing is sent to a server; there is no server.

**Principles the build enforces:**

- *Honest maths over flattering maths* — replica-divided storage, a 30% reserve, average (not idle) power draw, VAT on the bill. Enforced in `src/engine/sizing.ts` and its tests.
- *Errors block, warnings explain* — a plan that cannot work never gets a clean verdict. Enforced by the validation rules in the engine.
- *Prices are dated, sourced and editable* — every catalogue price carries its source and date in `src/data/prices.json`; totals follow what you enter.
- *No secrets in the export* — the generated repo's `.gitignore` excludes keys, tokens and kubeconfigs, and this repo's own `.gitignore` mirrors it.
- *Notes, not fake manifests* — exported app configs deploy nothing until you add the app's own manifests.

## Quick Start

**Prerequisites:** Node.js with npm (a current LTS is fine). No account, key or paid service is needed at any point.

```bash
git clone https://github.com/ArchibongHQ/homelab-planner.git
cd homelab-planner
npm install
npm run dev      # local preview; Vite prints the URL
```

Expected result: the planner opens on the Trio tier — three used mini PCs with storage disks — with the node list, app catalogue and settings below it, and a verdict as you change anything.

Prefer not to build? Download `homelab-planner-v0.1.0.zip` from the [latest release](https://github.com/ArchibongHQ/homelab-planner/releases/tag/v0.1.0), unzip it, and serve the folder with any static file server, for example `python3 -m http.server 8000`, then open `http://localhost:8000`.

**First failure you are likely to hit:** opening the built `index.html` directly from disk instead of serving it. The build is a static site and expects to be served over HTTP — use `npm run dev`, `npm run preview`, or any static host. Deploy `dist/` (from `npm run build`) as a static site on any static host.

## Standard Procedure

A typical planning session: start from the tier closest to your budget, swap nodes until the cost and power numbers are ones you can live with, add apps until headroom warnings appear, then read every warning before accepting it. Check the Prices page against what you can actually buy this week and edit any price that has moved — totals follow your numbers. When the verdict fits, copy the share link to keep the plan, and download the GitOps ZIP when you are ready to build; its Pre-flight tab lists what to install first, in order, including the warning to back up the Sealed Secrets private key.

## Configuration, Privacy and Safety

There is no config file and no environment variable. Everything configurable is in the planner itself: node quantities, roles, storage disks and prices; app selection; domain, budget, LAN, load-balancer IP, NAS address and media path; shared media volume; storage replica count; InfluxDB retention; monitoring on or off.

- **Privacy:** no account, no tracking, no analytics, no backend. The plan is saved in your browser and encoded in the share link — which means anyone with the link can read the plan, including the domain and LAN addresses you typed. Share it like you would a network diagram.
- **Secrets:** the planner never asks for a password, token or kubeconfig, and the exported repo is set up to keep them out of git. Keep it that way: never commit a real secret to the generated repo.
- **Safety:** the planner cannot provision, delete or spend. The one irreversible thing in the wider workflow is outside the tool — losing the Sealed Secrets private key makes sealed secrets unrecoverable, which is why the Pre-flight tab says to back it up before anything else.
- **Offline:** there is no service worker yet, so the app itself needs a connection to load. A saved plan restores on refresh, but do not rely on opening the planner with no network.

## Starter Tiers

- **Solo** — one node, replica 1, no redundancy. Back it up.
- **Trio** — three nodes, each control + worker, replica 2. The smallest honest highly-available lab, and the default.
- **Kraken-class** — the 10-node reference shape (3 control + 7 workers).
- **Custom** — free-form.

## Prices

Nigerian street prices, refreshed 4 Dec 2026 from live listings (`src/data/prices.json`, each with source and date): used HP Desk Mini 800 G2 ₦60,000–₦85,000 (Ikeja), Raspberry Pi 4 4 GB ₦295,000 and Pi 5 4 GB ₦297,000 (Jumia), 512 GB NVMe ₦132,800–₦172,800, 8-port gigabit switch ₦35,000, 650 VA UPS ₦63,000–₦97,000. Prices are user-editable in the planner; the totals follow what you enter. Two items have no Nigerian listing and are marked as global estimates (ThinkCentre Tiny, Beelink N100).

The honest lesson in the table: a Pi 4 board costs ~3× its $100 global list price in Nigeria, while a used mini PC costs less and gives four real x86 cores. If you must buy a Pi, the Pi 5 4 GB costs barely more and is 2–3× faster.

Power pricing: average draw sits a quarter of the way from idle to full load; a month is 720 hours. Band A is ₦209.50/kWh (NERC, frozen since July 2024); bills add 7.5% VAT. A Proxmox VM adds its host's power (~15 W idle) because the host is real even when the VM is free.

## The GitOps Export

**GitOps ZIP** downloads a repository skeleton generated from your plan:

- `bootstrap/root-platform.yaml` — the only file applied by hand, after installing ArgoCD. Infrastructure deploys first (wave 0), then platform apps (wave 1), each in sync-wave order.
- `infrastructure/*/application.yaml` — one ArgoCD Application per infra app (cert-manager, Longhorn, Traefik, monitoring…), Helm or git sourced.
- `platform/*/application.yaml` + `configs/<app>/NOTES.md` — one per chosen app. Configs ship as **notes, not manifests**: resources, storage and placement are filled in from your plan, and the container image is a clearly-marked TODO to set from the app's own upstream docs. A NOTES.md deploys nothing — add the app's own manifests there to make it real.
- Shared configs: wildcard certificate, issuers (staging first), NFS media volume, Longhorn backup schedule, Traefik middlewares.
- Repo hygiene: CI (yamllint → kubeconform → Trivy), Renovate (weekend, Africa/Lagos, Longhorn one minor at a time), one `.yamllint`, `.gitignore` that excludes secrets, and a README with your plan's numbers.

Everything is parameterized from your inputs (domain, LAN, NAS, load-balancer IP). Three things are deliberately **not** in the export — ArgoCD itself, MetalLB, and the Sealed Secrets controller — and the in-app Pre-flight tab lists them in install order, including the warning to back up the Sealed Secrets private key.

## Repository Map

| Path | What it owns |
|---|---|
| `src/engine/` | Sizing and validation engine + its tests |
| `src/data/` | Node, app, infra, tier, price and tariff catalogues (JSON) |
| `src/lib/` | Plan state, share-link encoding, GitOps export, ZIP, PDF report, formatting, help text + tests |
| `src/components/` | Planner UI components + component tests |
| `src/App.tsx`, `src/main.tsx` | App composition and entry point |
| `index.html`, `public/` | Page shell and static assets |
| `package.json` | Scripts and dependencies (React, Vite, TypeScript, Tailwind, Vitest, oxlint) |
| `LICENSE` | MIT licence |

## Development

```bash
npm install
npm run dev      # local preview
npm test         # unit tests (Vitest)
npm run lint     # oxlint
npm run build    # type-check + static site in dist/
npm run preview  # serve the production build locally
```

Tests live beside the code they cover (`*.test.ts` / `*.test.tsx`): the sizing engine, planner state, share encoding, GitOps generation, formatting, help text and key components. The sizing tests pin the 10-node reference shape exactly, so a maths change that moves those numbers fails loudly. Contributions: see [Contributing](#contributing).

## Status and Roadmap

| Item | State |
|---|---|
| Version | v0.1.0 (latest release, with downloadable static build) |
| State | Active |
| Runs on | Any modern browser; static hosting or local serve; no backend |
| Live demo | [homelab-planner-archibonghq.netlify.app](https://homelab-planner-archibonghq.netlify.app/) |
| Licence | MIT |

**Known gaps, stated plainly:** no service worker, so the app needs a connection to load; prices are a dated snapshot (4 Dec 2026) and will drift — edit them in the planner; two catalogue items carry global-estimate prices because no Nigerian listing was found.

**Roadmap intentions** (not promises, no dates): a service worker for true offline use; periodic price refreshes with new source dates; catalogue additions where a real listing and sizing data exist. Shipped features are the ones documented above; anything in this paragraph is not shipped yet.

**Releases:** [v0.1.0](https://github.com/ArchibongHQ/homelab-planner/releases/tag/v0.1.0) — first release, a self-contained static build (`homelab-planner-v0.1.0.zip`): unzip, serve the folder with any static file server, open it in a browser.

## Contributing

Bug reports, price updates with a source and date, and sizing corrections with the maths shown are all welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to report, propose and submit; [SECURITY.md](SECURITY.md) for reporting a security issue privately; and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations. Keep changes small, run `npm test` and `npm run lint` before opening a pull request, and never commit a secret, a real kubeconfig or personal network details — use example values.

## Legal

Product and platform names (K3s, ArgoCD, Longhorn, Proxmox, Raspberry Pi and the apps in the catalogue) belong to their owners; this planner is not affiliated with or endorsed by them. Prices are dated observations from named listings, not quotes or offers — confirm before buying, and edit them in the planner when they move. The GitOps export is a starting skeleton: review every file before applying it to a real cluster, and follow each app's own upstream documentation and licence.

## Licence

MIT — you may use, copy, modify and distribute this software, including commercially, provided the copyright and permission notices are kept. See [LICENSE](LICENSE). Copyright (c) 2026 Peter Archibong.

Maintained by Peter Archibong (ArchibongHQ).

If this saved you time, a star helps others find it.
