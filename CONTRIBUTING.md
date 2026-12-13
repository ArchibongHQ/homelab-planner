# Contributing

Thanks for helping improve Homelab Planner. Small, well-evidenced changes land fastest.

## Report a bug

Open an issue with: what you picked (tier, nodes, apps — a share link is ideal, with any real domain or LAN addresses replaced by example values), what the planner showed, and what you expected, with the maths if it is a sizing disagreement.

## Propose a change

- **Price updates:** give the item, the price, the listing source and the date you saw it. Undated or unsourced prices will not be merged.
- **Catalogue additions:** a node or app needs real sizing data (CPU/memory requests, storage, architecture) and a source for each number.
- **Features:** open an issue first so the scope can be agreed before code is written.

## Submit a pull request

1. Fork, branch from `main` with a descriptive name (`fix/…`, `feat/…`, `docs/…`).
2. Keep the change to one logical unit; update tests beside the code you touch.
3. Run `npm test`, `npm run lint` and `npm run build` — all must pass.
4. Never commit secrets, real kubeconfigs, personal network details or tracking code. Example values only.
5. Describe what changed and why, and link the issue it closes.

The sizing engine's reference-shape tests pin exact numbers on purpose: if your change moves them, say why in the pull request rather than adjusting the test to match.

Maintained by Peter Archibong (ArchibongHQ).
