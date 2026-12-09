# Handoff 05 — Vite plugin, game information and testing APIs

## Objective

Provide an optional Vite.js plugin for Pixi’VN Inventory, following the existing Pixi’VN Vite plugin's design and conventions.

Use the actual Pixi’VN source as the reference, particularly vitePluginPixivn, setupPixivnViteData, the typeFilePath option, extensible ID interfaces, and the development-server information APIs.

References:
- https://pixi-vn.com/start#vite-js-plugin
- https://jsdocs.pixi-vn.com/pixi-vn/vite/interfaces/VitePluginPixivnOptions

## Automatic ID type generation

Automatically discover item and shop definitions using the project's configured content sources and generate TypeScript declarations for ItemId and ShopId, following Pixi’VN's module augmentation and string-literal ID patterns.

Provide autocomplete and type checking for RegisteredItems, RegisteredShops, inventory and shop APIs. Reuse Pixi’VN's existing character ID types rather than generating a competing character ID type.

Keep generated IDs synchronized when content is added, removed or renamed during development; support generation for production builds as appropriate. Follow Pixi’VN's existing generated-file and HMR conventions to avoid reload loops. Support a configurable generated file path and consider exporting literal ID arrays for tooling/runtime validation, as Pixi’VN does.

## Game information APIs

Following Pixi’VN's development information API conventions, expose read-only, serializable inventory-related game information for development tools, editors and other integrations. At minimum, make registered item and shop IDs and definition metadata available, including shop catalog targets and the configured initial inventory information where available.

Clearly distinguish static/configured game information from a running game's actual stock, balances and mutable item/shop state. Where live information is exposed, obtain it through the existing inventory and registry APIs or an explicit runtime bridge following Pixi’VN's patterns; do not treat build-time data as live state or create a separate source of truth. Do not initialize inventories or modify gameplay state merely to collect information. Keep development endpoints out of production by default.

## Testing APIs for AI agents

Provide development/testing APIs for inventory functionality, taking inspiration from the existing testing APIs in Pixi’VN. Inspect the actual Pixi’VN source and reuse its testing conventions, transport, lifecycle and integration mechanisms where applicable. Enable AI coding agents and other automated tools to interact with a running game and verify inventory behavior programmatically, without manual UI interaction.

Testing capabilities should cover:
- Inspecting actual inventory quantities, balances, registered item definitions, shop stock, prices and mutable properties.
- Exercising inventory operations, money transfers, atomic transactions, item unlocking, shop purchases/sales and restocking through the existing public APIs.
- Observing structured operation results and validation failures, and comparing state before and after operations to verify constraints and atomicity.

Testing operations must use the existing inventory namespace, item and shop APIs; they must not bypass validation or maintain separate gameplay state. Follow Pixi’VN's testing session and reset mechanisms for isolation where available. Keep testing endpoints development/testing-only, disabled in production, and follow the existing Pixi’VN access conventions.

Document how AI agents can discover and call the testing APIs in the project's developer skills and documentation, including examples, input/output formats and how to verify results. Final endpoint names, schemas and implementation details remain the maintainer's responsibility after inspecting Pixi’VN.

## Scope and acceptance

- Generated item and shop IDs follow the same extensibility and typing conventions as Pixi’VN.
- Generated information stays synchronized with game content.
- Development tools can query inventory-related game information.
- AI agents can programmatically exercise inventory and shop behavior and inspect results through testing APIs consistent with Pixi’VN.
- Testing APIs are unavailable in production and do not bypass gameplay validation.
- The plugin coexists with the existing Pixi’VN Vite plugin.
- Core inventory functionality remains usable without Vite.
- Document plugin setup, options, information and testing APIs in relevant documentation, JSDoc and developer skills.

Exact plugin names, discovery configuration, endpoint paths, information schemas, live inspection mechanism and internal architecture are left to the maintainer after reviewing the Pixi’VN source. Do not add a new persistence mechanism or duplicate inventory logic.
