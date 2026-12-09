# Handoff 01 — Reference project and Pixi’VN integration

## Reference project

First clone the original repository:

```bash
git clone https://github.com/damian-pastorini/reldens-items.git
```

Reldens Items System is the only external inventory reference selected for this project. Inspect its source, tests, documentation, features, and dependencies. Reuse and improve relevant features and implementations rather than installing Reldens as a runtime dependency. Verify its license at the checked-out revision before copying code and preserve required notices. Keep the reference checkout unchanged and outside the published package. Record the revision and provenance of copied/adapted code.

Use Pixi’VN's own source (available to the implementing developer) as the reference for naming, public API design, extensible typing, model/registry patterns, and integration. Do not copy Reldens architecture by default. The maintainer chooses the source layout and internal implementation.

## Save system

Follow the official Pixi’VN custom save data documentation:
https://pixi-vn.com/start/save#custom-save-data

Use the documented integration mechanisms for mutable state, saving/loading, rollback and new-game initialization. Do not implement an independent save system or game clock. Verify the actual APIs in the supported Pixi’VN source version before implementing.

## Deliverables

- Reference checkout and analysis sufficient to implement the subsequent handoffs.
- Verified licensing and attribution for reused code.
- A Pixi’VN-compatible integration design, with actual APIs verified from source/documentation.

Feature requirements are defined in [handoff 02](02-item-definitions.md), [handoff 03](03-inventory-and-money.md), and [handoff 04](04-shops-and-restocking.md). No Miaoda dependency or checkout is required.
