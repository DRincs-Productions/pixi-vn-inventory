---

name: pixi-vn-inventory-testing
description: Use when an AI agent or a browser script needs to inspect or drive the inventory of a running Pixi'VN game that uses @drincs/pixi-vn-inventory — the window.inventory testing bridge (getState, getShop, buy/sell, restock with a seed, setItemProperty, setShopProperty, diff, events), its activation through vitePluginInventory or testing.enable, the read-only /__pixi-vn-inventory dev endpoints, and how to verify constraints and atomicity, together with window.pixiVN for narration and saves.
---

# Testing the inventory of a running game

## Activation

`vitePluginInventory` enables `window.inventory` automatically while the dev server runs (option
`testing`, default `true`; never in builds). Without the plugin:

```ts
import { testing } from "@drincs/pixi-vn-inventory";
if (import.meta.env.DEV) testing.enable(); // window.inventory; testing.enable({ windowKey: "inv" })
```

Pixi'VN's own bridge (`window.pixiVN`) drives narration, go-back and saves; use both together.

## Discover

- `GET /__pixi-vn-inventory/info` (also `/items`, `/shops`): static definitions and shop
  configuration, no live data.
- `window.inventory.getState()`: live, JSON-serializable `{ owners, equipment, items, shops }` — owners
  with locked items included; equipped item IDs by character; items with current `value`/`unlocked`/`categories` and custom
  `metadata`; shops with `money`, `stock`, rules, `catalog` and `listing` (prices).

## Act

| Call                                                                                                                                     | Goes through                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `inventory.<any function>` (e.g. `window.inventory.inventory.addItem("mc", "apple", 2)`)                                                 | the `inventory` namespace                                    |
| `equipment.<any function>` (e.g. `window.inventory.equipment.equip("mc", "sword")`)                                                      | the `equipment` namespace                                    |
| `buy/sell/canBuy/canSell(shopId, customerId, itemId, qty?)`, `buyItems/sellItems(shopId, customerId, {...})`                             | shop methods                                                 |
| `restock(shopId, seed?)`, `restockAll(seed?)`                                                                                            | `inventory.restockShop/restockAllShops` with a seeded random |
| `setItemProperty(itemId, "value" \| "unlocked" \| "categories", value)`                                                                  | the item's validated setter                                  |
| `setShopProperty(shopId, "interest" \| "includedCategories" \| "excludedCategories" \| "categoryInterests" \| "categoryTargets", value)` | the shop's validated setter                                  |

Every action returns `{ success: true }` or `{ success: false, code, message, details }`; nothing
bypasses validation.

## Verify

```js
const before = window.inventory.getState().owners;
const result = window.inventory.buy("market", "mc", "apple", 2);
const after = window.inventory.getState().owners;
window.inventory.diff(before, after); // [{ type: "money", ownerId: "mc", previous: 100, current: 76 }, ...]
window.inventory.events; // committed change events since enable()
window.inventory.inventory.validateAll(); // [] when every constraint holds
```

- Atomicity: after a failed action, `diff(before, after)` must be empty.
- Uniqueness: `inventory.getTotalQuantity("sword") <= 1`.
- Save/load: `await pixiVN.Game.exportGameState()`, change things, then
  `await pixiVN.Game.restoreGameState(save)` and compare `getState()`.
- Category rules: change them with `setShopProperty`, then read `getShop(id).catalog` and
  `listing`.
