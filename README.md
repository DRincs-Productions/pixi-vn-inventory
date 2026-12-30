# Inventory, money and shops for Pixi’VN

<p align="left">
  <a href="https://www.npmjs.com/package/@drincs/pixi-vn-inventory" rel="noopener noreferrer nofollow"><img src="https://img.shields.io/npm/v/@drincs/pixi-vn-inventory?label=version" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@drincs/pixi-vn-inventory" rel="noopener noreferrer nofollow"><img src="https://img.shields.io/npm/dm/@drincs/pixi-vn-inventory" alt="npm downloads per month"></a>
  <a target="_blank" href="https://www.jsdelivr.com/package/npm/@drincs/pixi-vn-inventory" rel="noopener noreferrer nofollow"><img alt="jsDelivr hits (npm)" src="https://img.shields.io/jsdelivr/npm/hm/@drincs/pixi-vn-inventory?logo=jsdeliver"></a>
  <a href="https://www.npmjs.com/package/@drincs/pixi-vn-inventory" rel="noopener noreferrer nofollow"><img alt="NPM License" src="https://img.shields.io/npm/l/@drincs/pixi-vn-inventory"></a>
  <a target="_blank" href="https://discord.gg/E95FZWakzp" rel="noopener noreferrer nofollow"><img alt="Discord" src="https://img.shields.io/discord/1263071210011496501?color=7289da&label=discord"></a>
</p>

`@drincs/pixi-vn-inventory` adds items, inventories, money and shops to
[Pixi’VN](https://pixi-vn.web.app/) games.

- Register items (plain objects, your own classes or `ItemBaseModel`) with categories and limits
  (`unique`, `maxStack`, `tradable`, `unlocked`).
- Give, take and move items and money between characters and shops with validated, atomic
  operations and `inventory.transaction`.
- Shops with an explicit catalog, category rules, commercial percentages, buy/sell prices and
  random restocking.
- Saves, go-back and new game handled through Pixi'VN hooks.
- Ink hashtag commands and variables (`@drincs/pixi-vn-inventory/ink`).
- Vite plugin with generated ID types, dev endpoints and a `window.inventory` testing bridge
  (`@drincs/pixi-vn-inventory/vite`).

## Install

```bash
npm install @drincs/pixi-vn-inventory
```

`@drincs/pixi-vn` is required. `@drincs/pixi-vn-ink` and `zod` are needed only for `/ink`; `vite`
only for `/vite`.

## Quick start

```ts
import {
    inventory,
    ItemBaseModel,
    RegisteredItems,
    RegisteredShops,
    ShopBaseModel,
} from "@drincs/pixi-vn-inventory";

RegisteredItems.add([
    new ItemBaseModel("apple", { name: "Apple", value: 10, categories: ["food"] }),
    new ItemBaseModel("sword", {
        name: "Sword",
        value: 120,
        unique: true,
        categories: ["weapons"],
    }),
]);

RegisteredShops.add(
    new ShopBaseModel("market", {
        name: "Market",
        initialMoney: 1000,
        products: { apple: 100 },
        initialItems: { apple: 20 },
        categoryInterests: { food: 10 },
    }),
);

inventory.addMoney("mc", 100); // "mc" is a registered Pixi'VN character
RegisteredShops.get<ShopBaseModel>("market")!.buy("mc", "apple", 2);
inventory.getItems("mc", { categories: ["food"] });
```

Every mutation returns `{ success: true }` or `{ success: false, code, message, details }` and
changes nothing when it fails.

Detailed guides (written for AI coding agents, useful to humans too) are in [skills/](skills/):
start from [skills/getting-started/SKILL.md](skills/getting-started/SKILL.md).

## Rules and policies

- **Owners**: inventory owners are registered characters and registered shops. A shop ID must not
  be a character ID.
- **Storage**: one global state keyed by owner ID. Empty inventories (no money, no items) are
  removed. Reads never create inventories.
- **Money**: non-negative safe integers.
- **Limits**: `unique` means one unit in the whole game; `maxStack` limits one inventory. A state
  that already breaks a limit can be repaired but never made worse.
- **Locked items** (`unlocked: false`): kept in inventories, hidden from listings, snapshots and
  statistics unless `includeLocked: true`; reads by ID still see them; never traded or restocked.
- **Equipment** (`equipment`): any item in a character's inventory can be equipped; limits are up to
  the game. An item is unequipped when its last unit leaves the inventory.
- **Transactions**: synchronous, all or nothing; nested transactions join the outer one; an
  exception rolls back and is re-thrown.
- **Prices**: with `i` = the highest matching category percentage, else the shop percentage (default
  20): buy `ceil(V × (1 + i/100))`, sell `floor(V × (1 − i/100))` (≥ 0), restock cost `ceil(V)`.
- **Catalog**: explicit `products` plus `includedCategories`, minus `excludedCategories`
  (exclusions win). Target: explicit product target, else the highest matching `categoryTargets`,
  else 0.
- **Shop initialization**: initial money and items apply once per game, the first time the shop
  inventory is used; loading a save never re-initializes or restocks.
- **Restock**: one unit at a time, weighted by the relative shortage, paid with the shop's money,
  in one transaction. Pass a seeded `random` (`createSeededRandom(seed)`) for reproducible results.
- **Saves**: item and shop runtime properties and all inventories are saved, rewound and reset with
  the game. A save that breaks the current definitions is rejected (`inventory.restorePolicy =
  "strict"`, default) or loaded with warnings (`"report"`).

## Agent Skills

Pixi’VN Inventory ships a set of [Agent Skills](https://www.skills.sh/) that teach AI coding assistants how to correctly use each part of the library. When a project uses Pixi’VN with ink, the skills prefer ink (hashtag commands such as `# add item`, `# buy item`, `# restock shop`) over TypeScript labels.

**Codex**:

```npm
npx skills@latest add DRincs-Productions/pixi-vn-inventory@latest --skill '*' --agent codex -g -y
```

**Claude Code**:

```npm
npx skills@latest add DRincs-Productions/pixi-vn-inventory@latest --skill '*' --agent claude-code -g -y
```

**Other agents (Universal)**:

```npm
npx skills@latest add DRincs-Productions/pixi-vn-inventory@latest --skill '*' --agent universal -g -y
```

Available skills:

- `getting-started` (skill `pixi-vn-inventory`) — the index of the skill set: skill map, installation, the Vite plugin, the ink handler, custom item and shop classes
- `items` — item definitions, categories and properties that change during play
- `inventory` — giving, taking and moving items and money, reads, transactions, events and validation
- `shops` — catalogs, category rules, prices, trading, game-specific trade rules and restocking
- `ink` — every inventory hashtag command and variable for `.ink` files
- `testing` — the `window.inventory` bridge to inspect and drive a running game
