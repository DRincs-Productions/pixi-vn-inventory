---

name: pixi-vn-inventory
description: Index and entry point of the Pixi'VN Inventory skill set — start here for any task on a project using @drincs/pixi-vn-inventory (items, money, inventories, shops, restocking). Explains the core model (one global inventory per owner, item and shop registries, persistence through Pixi'VN saves), how to find the items and shops a game already has (generated inventory.keys.gen.ts, Vite dev endpoints, window.inventory), the rules every change must follow and the skill map. Installation, vitePluginInventory, createInventoryHandler and custom classes are in its setup.md file.
---

# Pixi'VN Inventory skill index

`@drincs/pixi-vn-inventory` extends `@drincs/pixi-vn` with item definitions, money and items owned
by characters and shops, atomic transactions, shops with category rules and pricing, and
restocking. Everything it stores is saved with the game, rewound when the player goes back and
reset on a new game — no extra save code is needed.

## Core model in one minute

- **Items** are definitions registered with `RegisteredItems.add` (plain objects, custom classes or
  `ItemBaseModel`). Registering an item gives it to nobody.
- **Owners** are registered Pixi'VN characters and registered shops. Each owner has money (a
  non-negative integer) and item quantities. There are no slots, stacks or weights.
- **`inventory`** (lowercase namespace) is the only API that reads and changes money and items.
  Mutations validate everything and return `{ success: true }` or
  `{ success: false, code, message, details }`; a failure changes nothing.
- **`equipment`** (lowercase namespace) records which owned items a character is using. Any item in
  the inventory can be equipped: limits (categories, hands, level) are up to the game.
- **Shops** (`ShopBaseModel`, `RegisteredShops`) are rules on top of `inventory`: a catalog,
  prices and restocking. Their money and stock are the inventory of the owner with the shop's ID.

```ts
import { inventory, RegisteredShops } from "@drincs/pixi-vn-inventory";

inventory.addMoney("mc", 100);
const market = RegisteredShops.get("market");
const result = market?.buy("mc", "apple", 2);
if (result && !result.success) console.warn(result.message);
inventory.getQuantity("mc", "apple"); // 2
```

## Skill map

| Task                                                                                          | Skill                                                 |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Install, register the plugin/handler, custom classes, character `money` getter                | [`setup.md`](setup.md) in this skill                  |
| Define items, categories, `value`/`unlocked`/`categories` changes, unique/maxStack/tradable   | [pixi-vn-inventory-items](../items/SKILL.md)          |
| Initial inventories, give/take/transfer items and money, queries, filters, transactions, events, validation        | [pixi-vn-inventory-operations](../inventory/SKILL.md) |
| Equip and unequip items, initial equipment, restrict what can be equipped                     | [pixi-vn-inventory-equipment](../equipment/SKILL.md)  |
| Shops, catalogs, category rules, prices, buy/sell, custom filters and trade rules, restocking | [pixi-vn-inventory-shops](../shops/SKILL.md)          |
| Inventory and shop commands and variables in `.ink` files                                     | [pixi-vn-inventory-ink](../ink/SKILL.md)              |
| Inspect and drive a running game from a browser script or AI agent (`window.inventory`)       | [pixi-vn-inventory-testing](../testing/SKILL.md)      |

Core engine skills (narration, saves, characters, testing bridge): entry point `pixi-vn`.

## Find what the game already has

1. **The generated ID file** — `vitePluginInventory`'s `typeFilePath` (check `vite.config.ts`,
   usually `src/inventory.keys.gen.ts`). It exports `inventoryItemIds` and `inventoryShopIds` and
   narrows `ItemId`/`ShopId`, so a wrong ID is a type error.
2. **Dev-server endpoints** (while `vite` runs): `GET /__pixi-vn-inventory/items`,
   `GET /__pixi-vn-inventory/shops`, `GET /__pixi-vn-inventory/info` — definitions, categories,
   shop rules, percentages, effective catalogs and initial inventories. Static configuration only:
   no live stock or balances.
3. **Live state** — `window.inventory.getState()` in the running dev game (see
   [pixi-vn-inventory-testing](../testing/SKILL.md)).

## Rules

- Change money and items only through `inventory` or shop methods: never keep a second balance on
  a character or a shop. Read the result: operations do not throw for invalid input.
- Group related changes (crafting, rewards, quest hand-ins) in `inventory.transaction(() => …)` so
  they commit together or not at all. The callback must be synchronous.
- Define what a character starts with using `inventory.define` in a content file, not in the start
  label.
- Register characters and items before initial inventories and shops (they are validated). Do it at initialization, in the
  content files loaded by the Vite plugins.
- Keep game-specific mechanics (levels, reputation, quests) in the game: extend `ItemBaseModel`
  and `ShopBaseModel`, use listing predicates and `validateTrade` (see the shops skill).
- Restocking never runs by itself: call `inventory.restockAllShops()` when the game decides (e.g.
  a new day).
- When the project uses ink, write story-side inventory changes in ink with the hashtag commands
  (see the ink skill); keep definitions and registration in TypeScript.

## Common pitfalls

| Symptom                                         | Cause                                                                                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `unknown_owner`                                 | The owner is not a registered character or shop (register the character with `RegisteredCharacters.add`).                           |
| An owner shows its initial inventory again      | Only a new game (`Game.clear`) re-applies initial values; check the code is not calling `Game.clear`.                               |
| An item does not appear in `getItems` or a shop | It is locked (`unlocked: false`), not tradable (shops), out of stock (shops, without `includeOutOfStock`), or excluded by category. |
| `if (inventory.canBuy(...))` is always true     | `can*` methods return a result object: test `.success`.                                                                             |
| `item.categories.push(...)` throws              | Categories are read-only arrays: assign a new array or use `addCategory`.                                                           |
