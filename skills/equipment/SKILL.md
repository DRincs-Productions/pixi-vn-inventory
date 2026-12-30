---

name: pixi-vn-inventory-equipment
description: Use when equipping or unequipping items of a character in a project using @drincs/pixi-vn-inventory — the lowercase equipment namespace (equip, unequip, unequipAll, isEquipped, get, getItems), initial equipment with inventory.define, automatic unequip when an item leaves the inventory, and how the game itself restricts what can be equipped (equippable categories, one item per hand or slot, minimum level).
---

# Equipment

`equipment` records which items of their inventory the characters are using. It is a plain set of
item IDs per character: no slots, no limit on the number of items.

```ts
import { equipment, inventory } from "@drincs/pixi-vn-inventory";

inventory.addItem("mc", "sword");
const result = equipment.equip("mc", "sword"); // InventoryResult, like the inventory operations
equipment.isEquipped("mc", "sword"); // true
```

| Function                       | Notes                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| `equip(character, item)`       | `insufficient_quantity` if the item is not in the character's inventory            |
| `unequip(character, item)`     | the item stays in the inventory; success if it was not equipped                    |
| `unequipAll(character)`        |                                                                                    |
| `isEquipped(character, item)`  | locked items included                                                              |
| `get(character)`               | equipped item IDs, locked items included                                           |
| `getItems(character, filter?)` | `[{ id, quantity, item }]`, same filters as `inventory.getItems`, locked ones hidden |

- Characters only: a shop fails with `unknown_owner`.
- When the last unit of an item leaves the inventory (removed, sold, transferred, cleared), it is
  unequipped automatically. Never write code for it. Getting the item back does not equip it.
- Equipment is part of the inventory state: it follows `inventory.transaction`, saves, "go back" and
  new games. `inventory.addOnChange` reports `{ type: "equipment", ownerId, itemId, equipped }`.

## Initial equipment

```ts
inventory.define("mc", {
    items: { apple: 1, sword: 1 },
    equipped: ["sword"],
});
```

An `equipped` item that is not in `items` is not equipped, and a warning is logged.

## What can be equipped is decided by the game

**By itself, any item can be equipped, as long as it is in the character's inventory**: an apple
too. The library checks nothing else, and no category has a special meaning. Restricting it is up to
the developer, with checks in the UI or in game code, usually based on item categories.

Only some items — give them a category of your choice and show the button only for those:

```tsx
{item.categories?.includes("equippable") && (
    <button onClick={() => equipment.equip("mc", item.id)}>Equip</button>
)}
```

One item per hand — swap in a transaction, so a failure keeps the previous item:

```ts
export function equipInHand(itemId: ItemId) {
    return inventory.transaction(() => {
        for (const { id } of equipment.getItems("mc", { categories: "hand" })) {
            equipment.unequip("mc", id);
        }
        equipment.equip("mc", itemId);
    });
}
```

Minimum level — a custom property of the game's item class (see `setup.md` of the
`pixi-vn-inventory` skill), compared with the level kept by the game:

```ts
export function canEquip(itemId: ItemId, level: number): boolean {
    const item = RegisteredItems.get(itemId);
    return !(item instanceof GameItem) || item.requiredLevel <= level;
}
```

A check that exists only in the UI does not apply to ink commands or to other calls of
`equipment.equip`. When a rule must always hold, put it in one game function and call it from
everywhere, instead of calling `equipment.equip` directly.
