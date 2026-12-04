/**
 * Help content for every item and component on the planner.
 *
 * Each entry answers three questions: what the product is, what it is used
 * for, and the rationale for it (why it is in the plan / why this one was
 * chosen). Text is derived from the data files' own notes/sources and the
 * approved plan — no invented specs, prices, or claims.
 *
 * Keys are namespaced by kind: `node:<id>`, `app:<id>`, `infra:<id>`,
 * `tier:<id>`, `price:<exact item string>`, `ups:<exact option name>`,
 * `band:<id>`, `feature:<id>`. The coverage test in help.test.ts asserts
 * every id in the data files has an entry here.
 */
export interface HelpContent {
  /** What the product is. */
  what: string
  /** What it is used for. */
  usedFor: string
  /** Why it is in the plan / why this one was chosen. */
  rationale: string
}

export const HELP: Record<string, HelpContent> = {
  // ---------------------------------------------------------------- nodes ---
  'node:hp-g2-mini': {
    what: 'A tiny used business desktop — the HP Desk Mini 800 G2 with an Intel i5-6500T (4 cores) and 8 Gi of RAM, bought used.',
    usedFor: 'The lab’s general-purpose node: control plane or worker, and the physical anchor in the full-size build.',
    rationale:
      'The cheapest honest x86 node in Nigeria (₦60,000–₦85,000 on the Ikeja used market), whisper-quiet at idle and sipping 12.5 W. A used mini PC beats a Pi on price per core here.',
  },
  'node:hp-g2-mini-storage': {
    what: 'The same HP Desk Mini 800 G2 with a dedicated 500 GB NVMe drive fitted for distributed block storage.',
    usedFor: 'Storage nodes — Longhorn keeps its replicated volumes on that dedicated disk, separate from the boot disk.',
    rationale:
      'Longhorn needs a dedicated disk per storage node. Bundling the drive with the node keeps the pickers simple and the price honest (mini PC plus a branded 512 GB NVMe).',
  },
  'node:thinkcentre-m720q': {
    what: 'A used 1-litre business mini PC — the Lenovo ThinkCentre M720q Tiny with an i5-8400T (6 cores) and 8 Gi of RAM.',
    usedFor: 'An alternative x86 node when the HP Mini is not available, or when you want two more cores per node.',
    rationale:
      'Six cores and 8–11 W at idle. No Nigerian listing was found, so its price is a global-used estimate — a guide, not a quote.',
  },
  'node:beelink-n100': {
    what: 'A new low-power mini PC — the Beelink Mini S12 Pro with an Intel N100 (4 cores), 16 Gi of RAM and a 500 GB SSD included.',
    usedFor: 'A quiet, new (not used) x86 node for light worker duties.',
    rationale:
      'Modern and efficient (7–9 W at idle) with double the RAM of the minis. No Nigerian listing was found, so its price is a global estimate — a guide, not a quote.',
  },
  'node:pi4-4gb': {
    what: 'A Raspberry Pi 4 Model B single-board computer (4 ARM cores, 4 Gi of RAM) that boots from a USB SSD.',
    usedFor: 'Cheap ARM worker nodes for light, ARM-compatible apps.',
    rationale:
      'The reference build used four of them. In Nigeria a board costs about 3× its $100 global list price, so it only makes sense when you specifically want ARM nodes or already own them — a used mini PC is cheaper per core.',
  },
  'node:pi5-4gb': {
    what: 'A Raspberry Pi 5 (4 Gi of RAM) — the Pi 4’s successor, 2–3× faster, with PCIe for NVMe.',
    usedFor: 'ARM worker nodes where the Pi 4 is too slow.',
    rationale:
      'Barely dearer than a Pi 4 in Nigeria and 2–3× faster, so if you must buy a Pi, buy this one instead.',
  },
  'node:pi5-8gb': {
    what: 'A Raspberry Pi 5 with 8 Gi of RAM.',
    usedFor: 'ARM worker nodes running heavier apps (monitoring, dashboards) that need the memory.',
    rationale:
      'The sensible Pi if you must buy one — the extra RAM is what heavy apps actually need. Shop around: one seller lists it at ₦280,000.',
  },
  'node:proxmox-vm': {
    what: 'A virtual machine running on an existing Proxmox host, used as a control-plane node (2 vCPU, 4 Gi of RAM).',
    usedFor:
      'The control plane in the full-size build — two VMs on separate physical hosts plus one physical anchor give etcd its 2-of-3 quorum.',
    rationale:
      'Control-plane nodes need neither disks nor muscle, so a VM is the honest way to count them — but one VM per physical host, or the redundancy is fiction. The host’s power and the host itself are real costs the planner cannot price.',
  },

  // ----------------------------------------------------------------- apps ---
  'app:ghost': {
    what: 'Ghost, a publishing platform and blog (plus a MySQL 8 database and a publisher component).',
    usedFor:
      'Running a blog on the lab. Uploads go to Cloudflare R2, and posts are pushed to GitHub for a rebuild.',
    rationale:
      'The reference build’s only blog app. It is amd64-only, and there is no email server in the stack, so no newsletters or member emails.',
  },
  'app:actual': {
    what: 'Actual Budget, a local-first personal finance and budgeting app.',
    usedFor: 'Household budgeting on the lab, with no data leaving the house.',
    rationale:
      'The smallest footprint in the fleet — no external database — so it fits even the Solo tier.',
  },
  'app:mosquitto': {
    what: 'Eclipse Mosquitto, an MQTT broker — the message bus of the energy chain.',
    usedFor: 'Carrying messages between the inverter, the collector, and the dashboard.',
    rationale:
      'The energy chain is a strict chain and the broker is its middle. It gets its own load-balancer IP, not an Ingress, because MQTT is not HTTP.',
  },
  'app:influxdb': {
    what: 'InfluxDB, a time-series database for solar data.',
    usedFor: 'Storing every reading from the inverter and the grid, bucketed by time.',
    rationale:
      'The biggest single memory consumer in the fleet (1 Gi requested, 4 Gi limit). Set a retention — the raw bucket grows without bound unless you do.',
  },
  'app:telegraf': {
    what: 'Telegraf, a metrics collector.',
    usedFor: 'Subscribing to the MQTT topics every 10 seconds and writing the readings into InfluxDB.',
    rationale: 'The glue between the broker and the database. Small and stateless.',
  },
  'app:rana': {
    what: 'Rana, a solar dashboard — panels, battery, inverters, loads, grid, and forecast.',
    usedFor: 'Seeing the whole solar setup at a glance.',
    rationale:
      'The reason the energy chain exists. It prefers x86 — year-long queries run several times slower on a Pi, so keep it off ARM nodes.',
  },
  'app:deye': {
    what: 'The local control app for a Deye solar inverter.',
    usedFor: 'Talking to the inverter on the LAN and reading — and changing — its settings.',
    rationale:
      'It can change inverter settings, so it stays home-network only, deliberately with no public tunnel.',
  },
  'app:prowlarr': {
    what: 'Prowlarr, an indexer manager for the *arr media stack.',
    usedFor: 'Telling Sonarr, Radarr, and Lidarr where to find releases.',
    rationale:
      'One indexer list shared by the whole media stack, instead of configuring each app separately.',
  },
  'app:jellyseerr': {
    what: 'Jellyseerr, a request manager for movies and TV.',
    usedFor: 'Letting household members request titles, which then flow into Sonarr and Radarr.',
    rationale:
      'Requests only — it does not play anything. Add Jellyfin to actually watch.',
  },
  'app:searxng': {
    what: 'SearXNG, a private metasearch engine.',
    usedFor: 'Searching the web without handing every query to a single search provider.',
    rationale: 'Stateless with an ephemeral cache, rate-limited to 10 requests per second.',
  },
  'app:checkrr': {
    what: 'Checkrr, a media-library health scanner.',
    usedFor:
      'Scanning the media library every 24 hours and tagging corrupt files through the Sonarr and Radarr APIs.',
    rationale:
      'A 20 Ti library rots silently without a checker. It mounts the media volume read-only, so it can never change a file.',
  },
  'app:kavita': {
    what: 'Kavita, an ebooks and comics library.',
    usedFor: 'Reading ebooks and comics from the lab.',
    rationale:
      'The media stack’s reader. It mounts the media volume read-only.',
  },
  'app:lidarr': {
    what: 'Lidarr, a music manager — the *arr app for music.',
    usedFor: 'Finding, downloading, and organising music into the media library.',
    rationale:
      'Completes the *arr set for music, on the same pattern as Sonarr for TV and Radarr for movies.',
  },
  'app:radarr': {
    what: 'Radarr, a movie manager.',
    usedFor: 'Finding, downloading, and organising movies.',
    rationale:
      'The *arr app for movies. It pairs with Jellyseerr requests and Jellyfin playback.',
  },
  'app:sonarr': {
    what: 'Sonarr, a TV manager.',
    usedFor: 'Finding, downloading, and organising TV shows.',
    rationale:
      'The *arr app for TV. It pairs with Jellyseerr requests and Jellyfin playback.',
  },
  'app:jellyfin': {
    what: 'Jellyfin, a free media server for movies, TV, and music.',
    usedFor: 'Actually watching and listening to the media library.',
    rationale:
      'A recommended addition: the reference has request management (Jellyseerr) but no media server, so without it there is nothing to watch with.',
  },
  'app:qbittorrent': {
    what: 'qBittorrent, a download client.',
    usedFor: 'Downloading the releases the *arr apps find.',
    rationale:
      'A recommended addition: a download client was hinted at by a sealed secret in the reference, but no app was ever deployed — so the *arr stack had nothing to download with.',
  },

  // ---------------------------------------------------------------- infra ---
  'infra:cert-manager': {
    what: 'cert-manager, a Kubernetes controller that issues and renews TLS certificates via ACME (Let’s Encrypt).',
    usedFor: 'All of the lab’s HTTPS certificates.',
    rationale:
      'It must exist before any issuer or certificate — wave 1, first for a reason.',
  },
  'infra:sealed-secrets-configs': {
    what: 'The GitOps manifests that deploy the encrypted secrets (SealedSecrets) into the cluster.',
    usedFor: 'Holding secrets like the Cloudflare API token in git, encrypted.',
    rationale:
      'Secrets cannot live in plain text in a repo. The controller itself is NOT in the repo — install it out of band and back up its private key, or every secret is undecryptable.',
  },
  'infra:cert-manager-configs': {
    what: 'The Let’s Encrypt production and staging issuers (DNS-01 via Cloudflare), plus certificate expiry and renewal alerts.',
    usedFor: 'Actually issuing the wildcard certificate, and warning before it expires.',
    rationale:
      'Start on staging — production allows 50 certificates per domain per week, and a mistake there burns the quota.',
  },
  'infra:longhorn': {
    what: 'Longhorn, distributed block storage and the cluster’s default StorageClass.',
    usedFor: 'Replicated volumes for every stateful app.',
    rationale:
      'Replica count 2 with reclaim Retain. Data lives only on labelled storage nodes, and the backup target is an NFS share on the NAS.',
  },
  'infra:nfs-volumes': {
    what: 'The static 20 Ti TrueNAS NFS share for the media library.',
    usedFor: 'One big shared volume every media app mounts.',
    rationale:
      'Media is too big for replicated block storage; NFS is the honest shape for it. It never auto-deletes (prune off) — deleting 20 Ti of media by accident is not recoverable.',
  },
  'infra:traefik': {
    what: 'Traefik, the ingress controller.',
    usedFor: 'Routing every hostname (app.yourdomain) to the right service, with HTTP redirecting to HTTPS.',
    rationale:
      'Two replicas with the load-balancer IP pinned. It needs MetalLB (or another load-balancer) installed first — MetalLB is NOT in the repo.',
  },
  'infra:argocd-ingress': {
    what: 'The IngressRoute that exposes the ArgoCD UI over HTTPS.',
    usedFor: 'Reaching ArgoCD at argo.yourdomain.',
    rationale:
      'The GitOps dashboard needs a front door too, with the shared security-headers middleware attached.',
  },
  'infra:longhorn-ingress': {
    what: 'The IngressRoute that exposes the Longhorn UI over HTTPS.',
    usedFor: 'Reaching the storage dashboard at longhorn.yourdomain.',
    rationale:
      'Same pattern as the ArgoCD ingress — one route per UI, all behind the shared middleware.',
  },
  'infra:traefik-config': {
    what: 'The shared security-headers middleware (HSTS) for Traefik.',
    usedFor: 'Adding strict-transport-security and other headers to every Ingress.',
    rationale:
      'One middleware referenced by every route, so the security headers cannot drift between apps.',
  },
  'infra:longhorn-backup': {
    what: 'The Longhorn backup schedule (RecurringJobs).',
    usedFor:
      'Nightly backups at 01:00 (keep 7), weekly on Sunday at 04:00 (keep 4), snapshot clean-up and filesystem trim on Sundays.',
    rationale:
      'Covers every volume by default. Replication is not backup — this is the part that actually saves you.',
  },
  'infra:reflector': {
    what: 'Reflector, a controller that auto-copies Secrets and ConfigMaps to all namespaces.',
    usedFor: 'Spreading the wildcard TLS certificate (and similar shared objects) everywhere it is needed.',
    rationale:
      'One certificate, every namespace — without it, each app would need its own copy.',
  },
  'infra:certificates': {
    what: 'The single wildcard certificate for the whole domain.',
    usedFor: 'HTTPS on every hostname (*.yourdomain).',
    rationale:
      'One certificate, 90 days, renewed 30 days early, auto-reflected everywhere. It is created after the Ingresses that reference it, so it is transiently missing on first sync.',
  },
  'infra:reloader': {
    what: 'Reloader, a controller that restarts workloads when a Secret or ConfigMap changes.',
    usedFor: 'Making certificate renewals actually take effect.',
    rationale:
      'Mosquitto reads its TLS certificate only at startup — without a restart on renewal, the new certificate would never be used.',
  },
  'infra:kube-prometheus-stack': {
    what: 'The kube-prometheus-stack chart: Prometheus + Grafana + Alertmanager.',
    usedFor: 'Metrics, dashboards, and alerts for the whole cluster.',
    rationale:
      'Heavy — Prometheus alone asks for 2 Gi of RAM, and the CRDs are installed separately (the chart skips them) or the sync fails. 30-day retention. Skip it on a 1-node or Pi-only lab.',
  },
  'infra:loki-stack': {
    what: 'Loki, log aggregation in a single binary.',
    usedFor: 'Collecting and searching every pod’s logs.',
    rationale:
      '31-day retention. External caches are deliberately disabled to save 10 GB+ of RAM on small nodes.',
  },
  'infra:alloy': {
    what: 'Alloy, the per-node log collector — a DaemonSet that runs on every node, including control.',
    usedFor: 'Shipping each node’s logs to Loki.',
    rationale:
      'Memory limit 640 Mi with no CPU limit on purpose — a throttled collector once hung for two months.',
  },
  'infra:agent-access-rbac': {
    what: 'An optional read-only ServiceAccount (bound to the view role) for an external agent or dashboard.',
    usedFor: 'Letting something outside the cluster read the API.',
    rationale:
      'No secrets, no exec, no writes. Skip it unless something outside the cluster actually reads the API.',
  },

  // ---------------------------------------------------------------- tiers ---
  'tier:solo': {
    what: 'One node that does everything — a single HP Mini with a 500 GB NVMe, replica count 1.',
    usedFor: 'The cheapest possible lab, or proving the setup before spending more.',
    rationale:
      'No high availability, no redundancy — if the node dies, the lab is down until it comes back, and distributed storage runs with a single copy. The tier is honest about that.',
  },
  'tier:trio': {
    what: 'Three identical storage minis, each control plane and worker, replica count 2.',
    usedFor: 'The smallest lab that survives losing any one node.',
    rationale:
      'The smallest honest highly-available homelab — etcd keeps quorum (2 of 3) and storage keeps two copies.',
  },
  'tier:kraken-class': {
    what: 'The full 10-node shape — 3 control nodes (2 Proxmox VMs on separate hosts + 1 physical anchor) and 7 workers (3 storage minis + 4 Pis), replica count 2.',
    usedFor: 'The complete media, energy, and monitoring stacks at full size.',
    rationale:
      'This is the shape the planner was built from — full redundancy and the whole catalogue, at the full price.',
  },

  'tier:custom': {
    what: 'A custom mix — whatever nodes and apps you have picked by hand, outside the three starter tiers.',
    usedFor: 'Any plan you adjust yourself: change a quantity, add a node, or drop an app, and the tier becomes Custom.',
    rationale:
      'The tiers are starting points, not cages. Custom is what you get the moment you change anything — the verdict still sizes it the same way.',
  },

  // --------------------------------------------------------------- prices ---
  'price:HP Desk Mini 800 G2, used, 8 GB / i5 / 256 GB SSD': {
    what: 'A used HP Desk Mini 800 G2 (i5, 8 Gi of RAM, 256 GB SSD) as sold on the Ikeja used market.',
    usedFor: 'The planner’s representative price for the workhorse node.',
    rationale:
      '₦72,500 is the middle of the ₦60,000–₦85,000 range seen on opor.ng (Jan 2026). “New” listings near ₦480,000 are inflated.',
  },
  'price:HP Desk Mini 800 G2 refurb, 32 GB / 512 GB': {
    what: 'A refurbished HP Mini with 32 Gi of RAM and a 512 GB SSD.',
    usedFor: 'The price of a specced-up refurb when 8 Gi is not enough.',
    rationale:
      '₦295,000 from TrustedTech (16 Aug 2026) — the only dated refurb listing found.',
  },
  'price:Raspberry Pi 4 Model B, 4 GB (board only)': {
    what: 'A Raspberry Pi 4 Model B, 4 GB, board only (no PSU, case, or storage).',
    usedFor: 'The Pi 4 node’s board price — the extras (USB SSD, PSU, case, cables) are another ₦46,000.',
    rationale:
      '₦295,000 on Jumia (Dec 2026, out of stock at check) — about 3× the $100 global list price, which is why the planner steers you to used minis.',
  },
  'price:Raspberry Pi 5, 4 GB': {
    what: 'A Raspberry Pi 5, 4 GB, board only.',
    usedFor: 'The Pi 5 node’s board price — the same ₦46,000 of extras applies.',
    rationale:
      '₦297,000 on Jumia (Dec 2026) — barely more than the Pi 4 and 2–3× faster, so it is the Pi to buy.',
  },
  'price:Raspberry Pi 5, 8 GB': {
    what: 'A Raspberry Pi 5, 8 GB, board only.',
    usedFor: 'The 8 Gi Pi node’s board price — the same ₦46,000 of extras applies.',
    rationale:
      '₦485,000 on Jumia (Dec 2026, low stock). One seller (Overite, Oct 2026) lists ₦280,000 — shop around.',
  },
  'price:SK Hynix 512 GB NVMe PCIe Gen3': {
    what: 'A branded 512 GB NVMe Gen3 drive (SK Hynix).',
    usedFor: 'The storage node’s dedicated Longhorn disk.',
    rationale:
      '₦132,800 on Jumia (Dec 2026) — the cheapest branded option, and Gen3 matches the minis’ slots.',
  },
  'price:Samsung PM981 NVMe 512 GB PCIe Gen3': {
    what: 'A Samsung 512 GB NVMe Gen3 drive (PM981).',
    usedFor: 'The same dedicated-disk role, Samsung-branded.',
    rationale:
      '₦172,800 on Jumia (Dec 2026) — the Samsung premium over the SK Hynix for the same capacity and slot.',
  },
  'price:500 GB portable USB 3.1 SSD (Pi boot drive)': {
    what: 'A 500 GB portable USB 3.1 SSD.',
    usedFor: 'The Pi boot drive — a Pi needs external storage to boot and to hold its data.',
    rationale:
      '₦21,000 on Jumia (Dec 2026); the low end of the range is ₦20,720. This is the drive that makes a Pi bootable.',
  },
  'price:TP-Link TL-SG1008D, 8-port gigabit switch': {
    what: 'An 8-port gigabit desktop switch (TP-Link TL-SG1008D).',
    usedFor: 'Connecting the nodes, router, and NAS on one wired network.',
    rationale:
      '₦35,000 on Jumia (Dec 2026) — the cheapest honest switch for a lab up to 8 ports. The planner sizes the port count from the node count.',
  },
  'price:TP-Link TL-SG1008P, 8-port gigabit switch with 4× PoE+': {
    what: 'An 8-port gigabit switch with 4× PoE+ ports (TP-Link TL-SG1008P).',
    usedFor: 'The same network, plus powering PoE devices (cameras, access points) over the cable.',
    rationale:
      '₦105,000 on Jumia (Dec 2026) — about 3× the plain switch. Buy it only if something needs PoE.',
  },
  'price:Blue Gate 650 VA UPS, metal body': {
    what: 'A Blue Gate 650 VA UPS, metal body.',
    usedFor: 'Keeping the lab up through a short outage, or shutting it down cleanly.',
    rationale:
      '₦63,000 on Jumia (Dec 2026) — the cheapest UPS that covers a small lab’s full load (375 W max).',
  },
  'price:APC Easy UPS 650 VA (BV650I-MSX)': {
    what: 'An APC Easy UPS 650 VA (BV650I-MSX).',
    usedFor: 'The same outage cover, APC-branded.',
    rationale:
      '₦97,000 on Jumia (Dec 2026) — the APC premium over the Blue Gate for the same 650 VA / 375 W class.',
  },
  'price:Lenovo ThinkCentre M720q Tiny, used (global)': {
    what: 'A used Lenovo ThinkCentre M720q Tiny, priced from the global used market.',
    usedFor: 'The ThinkCentre node’s price when no Nigerian listing exists.',
    rationale:
      '₦180,000 is a global-used estimate ($110–180 at ~₦1,500/$) — a guide, not a quote.',
  },
  'price:Beelink Mini S12 Pro, N100, 16 GB / 500 GB, new (global)': {
    what: 'A new Beelink Mini S12 Pro (N100, 16 Gi of RAM, 500 GB SSD).',
    usedFor: 'The Beelink node’s price when no Nigerian listing exists.',
    rationale:
      '₦262,500 is a global estimate ($150–200) — a guide, not a quote.',
  },

  // ------------------------------------------------------------------- ups ---
  'ups:Blue Gate 650 VA': {
    what: 'A Blue Gate 650 VA UPS (375 W max, 84 Wh battery).',
    usedFor: 'Covering a small lab (up to 375 W) through a short outage, or shutting it down cleanly.',
    rationale:
      'The cheapest option at ₦63,000 (Jumia, Dec 2026). Runtime is quoted at full load first, because the average-draw figure flatters a UPS about 2.5×.',
  },
  'ups:APC Easy UPS 650 VA': {
    what: 'An APC Easy UPS 650 VA (375 W max, 84 Wh battery).',
    usedFor: 'The same outage cover, APC-branded.',
    rationale:
      '₦97,000 (Jumia, Dec 2026) — the APC premium for the same 650 VA / 375 W / 84 Wh class.',
  },
  'ups:Blue Gate 1500 VA': {
    what: 'A Blue Gate 1500 VA UPS (900 W max, 168 Wh battery).',
    usedFor: 'Covering a bigger lab (up to 900 W) or a longer outage.',
    rationale:
      '₦133,475 (Jumia, Dec 2026) — the step up when the 650 VA class cannot carry the lab’s full load.',
  },

  // ----------------------------------------------------------------- bands ---
  'band:A': {
    what: 'Band A — 20+ hours of supply a day at ₦209.50/kWh.',
    usedFor: 'Pricing the lab’s electricity when the feeder is on Band A.',
    rationale:
      'The highest tariff, frozen since July 2024 (NERC orders, confirmed September 2026). The gaps are short enough for a UPS to cover — unlike Bands B–D, where the dark hours are most of the day.',
  },
  'band:B': {
    what: 'Band B — 16–20 hours of supply a day at ₦63.35/kWh.',
    usedFor: 'Pricing the lab’s electricity on Band B.',
    rationale:
      'Much cheaper than Band A, but the lab needs inverter, battery, or generator cover for the dark hours.',
  },
  'band:C': {
    what: 'Band C — 12–16 hours of supply a day at ₦51.79/kWh.',
    usedFor: 'Pricing the lab’s electricity on Band C.',
    rationale:
      'Cheaper still, with longer dark hours — the cover matters more than the tariff itself.',
  },
  'band:D': {
    what: 'Band D — 8–12 hours of supply a day at ₦33.95/kWh.',
    usedFor: 'Pricing the lab’s electricity on Band D.',
    rationale:
      'The cheapest band, but the dark hours are most of the day — budget the inverter and battery cover, not just the tariff.',
  },

  // -------------------------------------------------------------- features ---
  'feature:monitoring': {
    what: 'The monitoring bundle — Prometheus + Grafana + Alertmanager (kube-prometheus-stack), Loki log aggregation, and the Alloy per-node log collector.',
    usedFor: 'Metrics, dashboards, alerts, and log search for the whole cluster.',
    rationale:
      'Heavy — Prometheus alone asks for 2 Gi of RAM — so it is optional and off by default on small labs. Drop it on a 1-node or Pi-only lab.',
  },
  'feature:switch': {
    what: 'The gigabit switch that wires the lab together.',
    usedFor:
      'Connecting nodes, router, and NAS. The planner sizes the port count from the node count (nodes + router + NAS + 2 spares).',
    rationale:
      'Buy the PoE version only if something needs power over Ethernet — it costs about 3× the plain one.',
  },
  'feature:ups': {
    what: 'A UPS (uninterruptible power supply).',
    usedFor: 'Riding out a short outage, or shutting the lab down cleanly instead of losing power mid-write.',
    rationale:
      'Runtime is quoted at full load — the average-draw figure flatters a UPS about 2.5×. On Bands B–D the dark hours outlast any UPS, so the lab also needs inverter, battery, or generator cover.',
  },
  'feature:custom-server': {
    what: 'A server of your own that is not in the catalogue — a tower, a rack box, a whitebox, or any machine you already own.',
    usedFor:
      'Sizing the lab around hardware you already have, instead of pricing a new node from the catalogue.',
    rationale:
      'The planner should not force you to buy a node when one is already sitting under your desk. Your numbers drive the same totals, validation, and export as a catalogue node.',
  },

  // ------------------------------------------------------- custom fields ---
  'customfield:name': {
    what: 'The label shown for this server everywhere in the planner — the picker, the hardware table, the report, and the export.',
    usedFor: 'Telling your servers apart when you have more than one.',
    rationale:
      'Names are yours, not catalogue entries, so the planner never guesses one — you write it.',
  },
  'customfield:arch': {
    what: 'The processor architecture: x86_64 (Intel/AMD) or ARM64 (Pi-class boards and ARM servers).',
    usedFor: 'Deciding which apps can run here — some apps only run on x86_64.',
    rationale:
      'Architecture is the one thing the planner cannot infer from the other numbers, and getting it wrong silently breaks app placement.',
  },
  'customfield:vcpu': {
    what: 'How many virtual CPU cores this server has — physical cores, or threads if the machine counts them that way.',
    usedFor: 'Sizing CPU headroom: the planner adds up every node’s cores against what the apps request.',
    rationale:
      'Core count is the first number the scheduler cares about, so it is asked for directly rather than derived from a model name.',
  },
  'customfield:ram': {
    what: 'The memory installed in this server, in Gi.',
    usedFor: 'Sizing memory headroom and the monitoring warning, which judges the smallest node in the lab.',
    rationale:
      'A lab is only as strong as its smallest node for monitoring — the log collector runs everywhere, so small RAM matters.',
  },
  'customfield:power': {
    what: 'How much power this server draws at idle and under load, in watts.',
    usedFor:
      'Pricing the lab’s electricity and sizing the UPS — the planner averages idle and load the same way it does for catalogue nodes.',
    rationale:
      'Your own hardware has no listing to check, so the numbers come from the machine’s spec sheet or a plug meter — a guess here is honest as long as it is yours.',
  },
  'customfield:disk': {
    what: 'The disks on this server: the Longhorn disk for distributed storage (0 = none) and the boot disk the system runs from.',
    usedFor: 'Counting storage nodes and usable capacity — Longhorn only counts disks you assign to it.',
    rationale:
      'Separating the two disks keeps the boot system off the storage pool, the same rule the catalogue nodes follow.',
  },
  'customfield:price': {
    what: 'What this server costs — what you paid for it, or what you would pay. Enter 0 if you already own it.',
    usedFor: 'The hardware budget and the three-year cost: a server you own costs ₦0 against the budget.',
    rationale:
      'Owned hardware is free to the budget but not to the power bill — the price field only ever covers buying it.',
  },
  'customfield:notes': {
    what: 'A free-text note shown with this server in the planner.',
    usedFor: 'Anything you want to remember about the machine — where it lives, what is fitted, why you picked it.',
    rationale:
      'Your server has no catalogue listing to describe it, so the note is where its story lives.',
  },
}

/** Look up help by key (`node:<id>`, `app:<id>`, …). Returns undefined for unknown keys. */
export function getHelp(key: string): HelpContent | undefined {
  return HELP[key]
}

