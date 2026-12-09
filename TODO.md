# Pixi’VN Inventory — implementation roadmap

Inventory and item management is the primary purpose; commerce is an extension. The maintainer chooses source layout, architecture and public APIs. Handoffs specify behavior, not code structure. All tasks are pending.

- [ ] [01 — Reference audit](handoff/01-reference-audit.md)
- [ ] [02 — Items and inventories](handoff/02-items-inventories.md)
- [ ] [03 — Wallets and transactions](handoff/03-wallets-transactions.md)
- [ ] [04 — Equipment and item usage](handoff/04-equipment-usage.md)
- [ ] [05 — Shops and pricing](handoff/05-shops.md)
- [ ] [06 — Restocking](handoff/06-restocking.md)
- [ ] [07 — Pixi’VN integration](handoff/07-pixi-vn-integration.md)
- [ ] [08 — Tests and release readiness](handoff/08-quality.md)

Complete the reference audit before copying code. Do not introduce either reference library as a runtime dependency by default. Keep the system browser-compatible and UI-independent. Pixi’VN owns game time. Proposed requirements in handoffs may be refined by the maintainer; unresolved choices must not be silently treated as settled.
