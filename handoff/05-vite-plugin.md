# Handoff 05 — Vite plugin, game information, testing and Ink integration

## Objective

Provide an optional Vite.js plugin for Pixi’VN Inventory, following the existing Pixi’VN Vite plugin's design and conventions.

Use the actual Pixi’VN source as the reference, particularly vitePluginPixivn, setupPixivnViteData, the typeFilePath option, extensible ID interfaces, and the development-server information APIs.

References:
- https://pixi-vn.com/start#vite-js-plugin
- https://jsdocs.pixi-vn.com/pixi-vn/vite/interfaces/VitePluginPixivnOptions
- https://github.com/DRincs-Productions/pixi-vn
- https://github.com/DRincs-Productions/nqtr
- https://github.com/DRincs-Productions/pixi-vn-ink
- https://pixi-vn.com/nqtr

## Automatic ID type generation

Automatically discover item and shop definitions using the project's configured content sources and generate TypeScript declarations for ItemId and ShopId, following Pixi’VN's module augmentation and string-literal ID patterns.

Provide autocomplete and type checking for RegisteredItems, RegisteredShops, inventory and shop APIs. Reuse Pixi’VN's existing character ID types rather than generating a competing character ID type.

Keep generated IDs synchronized when content is added, removed or renamed during development; support generation for production builds as appropriate. Follow Pixi’VN's existing generated-file and HMR conventions to avoid reload loops. Support a configurable generated file path and consider exporting literal ID arrays for tooling/runtime validation, as Pixi’VN does.

## Game information APIs

Following Pixi’VN's development information API conventions, expose read-only, serializable inventory-related game information for development tools, editors and other integrations. At minimum, make registered item and shop IDs and definition metadata available, including item category aliases, shop inclusion/exclusion rules, category-specific percentages, effective catalog targets and the configured initial inventory information where available.

Clearly distinguish static/configured game information from a running game's actual stock, balances and mutable item/shop state. Where live information is exposed, obtain it through the existing inventory and registry APIs or an explicit runtime bridge following Pixi’VN's patterns; do not treat build-time data as live state or create a separate source of truth. Do not initialize inventories or modify gameplay state merely to collect information. Keep development endpoints out of production by default.

## Testing APIs for AI agents

Provide development/testing APIs for inventory functionality, following the existing testing systems in Pixi’VN and NQTR. Inspect both source repositories, particularly Pixi’VN's Game.testing and NQTR's testing integration. Extend/reuse the existing testing system, registration conventions, transport and lifecycle rather than introducing an independent test server or runner. Enable AI coding agents and other automated tools to interact with a running game and verify inventory behavior programmatically, without manual UI interaction.

Testing capabilities should cover:
- Inspecting actual inventory quantities, balances, registered item definitions, shop stock, prices and mutable properties.
- Exercising inventory operations, money transfers, atomic transactions, item unlocking, shop purchases/sales and restocking through the existing public APIs.
- Exercising mutable item categories and shop category rules/percentages, including overlapping aliases, exclusion precedence, effective catalog changes and category pricing.
- Observing structured operation results and validation failures, and comparing state before and after operations to verify constraints and atomicity.

Testing operations must use the existing inventory namespace, item and shop APIs; they must not bypass validation or maintain separate gameplay state. Follow Pixi’VN's testing session and reset mechanisms for isolation where available. Keep testing endpoints development/testing-only, disabled in production, and follow the existing Pixi’VN access conventions.

Document how AI agents can discover and call the testing APIs in the project's developer skills and documentation, including examples, input/output formats and how to verify results. Final endpoint names, schemas and implementation details remain the maintainer's responsibility after inspecting Pixi’VN.

## Optional Ink integration module

Provide a dedicated optional Ink integration module, following the pattern used by NQTR's Ink subpath and handler (`@drincs/nqtr/ink`). Inspect the actual NQTR and Pixi’VN Ink integration source to follow the same registration conventions and supported scripting mechanisms.

Allow narrative authors to interact with inventory and shop functionality directly from .ink scripts using appropriate hashtag commands and query/variable integration, according to the existing Pixi’VN Ink conventions. Cover common operations such as adding/removing/transferring items and money, checking ownership and balances, unlocking items, purchasing/selling and triggering shop restocking. Cover category-based queries and supported category mutations using the same public APIs and validation. Reuse typed IDs where applicable and validate script arguments at runtime.

The Ink module must delegate to the existing inventory, item and shop APIs, including their validation and atomic transaction guarantees. Do not duplicate storage, pricing or inventory logic, introduce a second scripting engine, or add Ink as a mandatory dependency of the core library. Ink and TypeScript must operate on the same game state and use the same Pixi’VN save integration.

Provide the dedicated module as an optional package subpath analogous to NQTR's /ink export. The exact export/handler names, command syntax and supported queries are left to the maintainer after reviewing the reference source. Document setup, supported commands, examples and testing in the documentation, JSDoc where relevant and an Ink-oriented agent skill; follow NQTR's approach to helping AI agents author Ink scripts.

## Developer and AI-agent skill guidance

Include the custom shop filtering and commercial eligibility pattern from handoff 04 in the library's skill. Show how a developer or AI agent can use custom item/character properties (for example requiredLevel and player level) to filter the products offered by all shops without adding game-specific mechanics to the core library. Explain that listing filters are presentation-only, and that hard trading restrictions need custom eligibility checks that preserve the built-in validation and inventory transactions. Provide an example using the actual public API and a reusable predicate or shared custom shop base model.

## Scope and acceptance

- Generated item and shop IDs follow the same extensibility and typing conventions as Pixi’VN.
- Generated information stays synchronized with game content.
- Development tools can query inventory-related game information.
- AI agents can programmatically exercise inventory and shop behavior and inspect results through testing APIs consistent with Pixi’VN.
- Testing APIs are unavailable in production and do not bypass gameplay validation.
- The testing integration follows Pixi’VN and NQTR, reusing the existing testing infrastructure.
- An optional dedicated Ink module follows NQTR's integration pattern and supports inventory/shop operations from Ink scripts without duplicating game state.
- Core functionality remains usable without Ink; both Ink and TypeScript access the same inventory state.
- The plugin coexists with the existing Pixi’VN Vite plugin.
- Core inventory functionality remains usable without Vite.
- Document plugin setup, options, information and testing APIs in relevant documentation, JSDoc and developer skills.

Exact plugin names, discovery configuration, endpoint paths, information schemas, live inspection mechanism and internal architecture are left to the maintainer after reviewing the Pixi’VN source. Do not add a new persistence mechanism or duplicate inventory logic.
