---

name: pixi-vn-inventory-items
description: Use when defining or changing items in a project using @drincs/pixi-vn-inventory — RegisteredItems.add with plain objects, custom classes or ItemBaseModel, the Item contract and defaults (value, unique, tradable, maxStack, unlocked, categories), category aliases and category lookups, changing value/unlocked/categories during play (persistent and validated), and how unique, maxStack, tradable and unlocked constrain inventories and shops.
---

# Items

## Defining items

```ts
import { ItemBaseModel, RegisteredItems } from "@drincs/pixi-vn-inventory";

RegisteredItems.add([
    // plain object
    { id: "apple", name: "Apple", value: 10, categories: ["food"] },
    // default model, with optional metadata (description, icon, image, rarity, weight, discardable)
    new ItemBaseModel("sword", {
        name: "Sword",
        value: 120,
        unique: true,
        categories: ["weapons", "steel"],
        icon: "sword.png",
    }),
]);
```

| Property     | Default  | Changes during play | Rule                                                                         |
| ------------ | -------- | ------------------- | ---------------------------------------------------------------------------- |
| `id`         | required | no                  | non-empty, unique among items                                                |
| `name`       | required | no                  | string                                                                       |
| `value`      | required | yes                 | finite, ≥ 0 — reference value, not a price                                   |
| `unique`     | `false`  | no                  | at most one unit in the whole game                                           |
| `tradable`   | `true`   | no                  | `false`: shops never buy, sell or restock it; transfers still work           |
| `maxStack`   | unset    | no                  | max quantity in **one** inventory (positive integer)                         |
| `unlocked`   | `true`   | yes                 | `false`: hidden from listings, not traded or restocked; owned units are kept |
| `categories` | `[]`     | yes                 | non-empty strings; duplicates count once                                     |

`RegisteredItems.add` throws an `InventoryError` for invalid definitions or for a different
object with an existing ID. It keeps the object itself (class methods and custom properties
included) and creates no stock.

Lookups: `RegisteredItems.get<T>(id)`, `has(id)`, `keys()`, `values(filter?)`,
`getProperties(id)` (resolved properties with defaults).

## Changing items during play

```ts
const sword = RegisteredItems.get<ItemBaseModel>("sword")!;
sword.value = 150; // validated, throws InventoryError if invalid
sword.unlocked = false; // hide it
sword.categories = ["weapons"]; // replace the categories
sword.addCategory("legendary"); // ItemBaseModel helpers
sword.removeCategory("weapons");
sword.value = undefined; // ItemBaseModel: back to the initial value
```

These changes are saved, rewound on go-back and reset on a new game. They work for plain objects
too (their `value`, `unlocked` and `categories` become persistent when registered). `categories`
is a read-only array: `push` throws — assign a new array.

The other properties are read-only after registration.

## Categories

Categories are tags: an item can have many, and matching several never duplicates the item or its
stock. They are read from the current definition every time, so a change applies immediately to
queries, shop catalogs and shop prices, without moving any item.

```ts
RegisteredItems.values({ categories: ["weapons", "armor"] }); // any
RegisteredItems.values({ categories: ["weapons", "steel"], categoryMatch: "all" });
RegisteredItems.values({ tradable: true, unlocked: true, predicate: (item) => item.value > 50 });
```

## Game-specific properties

Extend `ItemBaseModel` (see setup.md) and read the extra properties in filters and shop rules:

```ts
RegisteredItems.values<GameItem>({ predicate: (item) => item.requiredLevel <= player.level });
```
