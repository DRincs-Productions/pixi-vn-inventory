---

name: pixi-vn-inventory-shops
description: Use when creating or using shops in a project using @drincs/pixi-vn-inventory — ShopBaseModel and RegisteredShops, initial money and items, the explicit catalog and target stock, includedCategories/excludedCategories/categoryTargets/categoryInterests, standard pricing and rounding, getItems listings, buy/sell/buyItems/sellItems and can* checks, filtering products with game-specific properties (e.g. player level) for every shop, hard trade rules with validateTrade in a shared base shop class, restocking with restockShop/restockAllShops and seeded randomness.
---

# Shops

A shop is a set of rules on top of `inventory`: its money and stock are the inventory of the owner
with the shop's ID, and every trade is an `inventory.transaction`.

```ts
import { RegisteredShops, ShopBaseModel } from "@drincs/pixi-vn-inventory";

const blacksmith = new ShopBaseModel("blacksmith", {
    name: "Blacksmith",
    initialMoney: 500,
    initialItems: { dagger: 1 },
    interest: 20, // general percentage, default 20
    products: { shield: 2 }, // explicit catalog: item → target stock (static)
    includedCategories: ["steel"], // items with any of these categories join the catalog
    excludedCategories: [], // items with any of these leave it (exclusions win)
    categoryTargets: { steel: 3 }, // target for category items not in `products`
    categoryInterests: { weapons: 35 }, // percentage that replaces `interest`
});
RegisteredShops.add(blacksmith); // after its items; the ID must not be a character ID
```

- **Initial values** apply once per game: until its inventory first changes, a shop reads as its
  initial money/items. Spending all money or selling everything never re-initializes it; a new
  game does. Loading a save never re-initializes or restocks.
- **Catalog**: in `products` or in an included category, and in no excluded category. Locked and
  non-tradable items are never traded. Excluded stock is kept but not offered.
- **Target**: `products[id]`, else the **highest** `categoryTargets` value among the item's
  categories, else 0 (sold, but never bought or restocked).
- **Percentage**: the **highest** `categoryInterests` value among the item's categories, else
  `interest`. Percentages are never added together.

Change rules during play (persistent, validated): `shop.interest = 30`,
`includeCategory(c)`, `excludeCategory(c)`, `resetCategory(c)`, `setCategoryInterest(c, n | undefined)`,
`setCategoryTarget(c, n | undefined)`, or assign `includedCategories`/`excludedCategories`/
`categoryInterests`/`categoryTargets`. `products`, `initialMoney`, `initialItems` are static.

## Prices

With `V` = current `item.value` and `i` = percentage / 100 (integers, rounding favors the shop):

| Price                           | Formula                                        |
| ------------------------------- | ---------------------------------------------- |
| customer buys (`getBuyPrice`)   | `ceil(V × (1 + i))`                            |
| customer sells (`getSellPrice`) | `floor(V × (1 − i))`, ≥ 0                      |
| restock cost per unit           | `ceil(V)`; items costing 0 are never restocked |

## Trading (customer's point of view)

```ts
blacksmith.canBuy("mc", "shield"); // result, changes nothing
blacksmith.buy("mc", "shield", 1); // money and item move together
blacksmith.sell("mc", "dagger"); // the shop buys only up to its target
blacksmith.buyItems("mc", { shield: 1, dagger: 2 }); // all or nothing
```

Extra codes: `not_in_catalog`, `item_locked`, `item_not_tradable`, `target_exceeded`,
`trade_rejected`, `unknown_shop`.

Queries: `getItems(filter)`, `getEffectiveCatalog()`, `isEligible(id)`, `getTarget(id)`,
`getInterest(id)`, `getMissingItems()`, `money`.

## Game-specific filters (presentation)

`getItems` lists catalog items that are unlocked, tradable and in stock (`includeOutOfStock: true`
to list everything the shop deals in), each with `{ id, item, quantity, target, buyPrice,
sellPrice, interest }`. A `predicate` can only narrow that list. Define it once and use it for
every shop:

```ts
// game code — the library knows nothing about levels
export const forPlayerLevel = (product: ShopProduct) =>
    !(product.item instanceof GameItem) || product.item.requiredLevel <= player.level;

shop.getItems({ predicate: forPlayerLevel });
```

A listing filter does **not** stop `shop.buy(...)` called directly. For a hard rule use
`validateTrade`.

## Game-specific trade rules (enforced)

Override `validateTrade` in a base class shared by all your shops. It runs after every built-in
check, in `can*` checks and in committed single and batch trades:

```ts
import { failure, RegisteredItems, ShopBaseModel, type ShopTrade } from "@drincs/pixi-vn-inventory";

export class GameShop extends ShopBaseModel {
    override validateTrade(trade: ShopTrade) {
        if (trade.type !== "buy") return undefined;
        for (const id of Object.keys(trade.items)) {
            const item = RegisteredItems.get(id);
            if (item instanceof GameItem && item.requiredLevel > player.level) {
                return failure("trade_rejected", `You need level ${item.requiredLevel}.`);
            }
        }
        return undefined;
    }
}
```

Keep levels, reputation and quests in the game; the shop only asks.

## Restocking

```ts
inventory.restockAllShops(); // e.g. when your game starts a new day
inventory.restockShop("blacksmith", { random: createSeededRandom(day) });
```

The shop buys one unit at a time with its own money (never below zero), favoring the biggest
relative shortage, until every target is met or nothing is affordable; the whole restock is one
transaction. It skips locked, non-tradable and zero-cost items, respects maxStack and uniqueness.
`restockAllShops` returns a result per shop and one failing shop does not stop the others.

Customize by overriding `restock()`, `getRestockCandidates()` or `selectRestockItem(candidates,
random)`. Pass a seeded `random` when going back and restocking again must give the same result.
