# Handoff 05 — Vite plugin and game information APIs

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

## Scope and acceptance

- Generated item and shop IDs follow the same extensibility and typing conventions as Pixi’VN.
- Generated information stays synchronized with game content.
- Development tools can query inventory-related game information.
- The plugin coexists with the existing Pixi’VN Vite plugin.
- Core inventory functionality remains usable without Vite.
- Document plugin setup, options and information APIs in relevant documentation, JSDoc and developer skills.

Exact plugin names, discovery configuration, endpoint paths, information schemas, live inspection mechanism and internal architecture are left to the maintainer after reviewing the Pixi’VN source. Do not add a new persistence mechanism or duplicate inventory logic.
