---

name: pixi-vn-inventory-operations
description: Use when defining the initial inventory of a character (inventory.define), giving, taking or moving items and money in a project using @drincs/pixi-vn-inventory — the lowercase inventory namespace (addItem, removeItem, transferItem, batches, setQuantity, money functions, clear, transferAll), reading inventories (get, getItems with tradable/unique/category/predicate filters, quantities, statistics, locked-item visibility), preflight checks (can*), atomic inventory.transaction for crafting/rewards, result and error codes, change events, validation and restore policy.
---

# Inventory operations

All money and items live in one global state keyed by owner ID (registered characters and
shops). Use only the `inventory` namespace to change them.

## Initial inventories

Define what a character starts with in a content file, not with `addItem`/`setMoney` in the start
label:

```ts
// src/content/inventories.ts
import { inventory } from "@drincs/pixi-vn-inventory";
import "./characters";
import "./items";

inventory.define("mc", { money: 20, items: { apple: 1 } });
```

- `money`, `items` and `equipped` (see [pixi-vn-inventory-equipment](../equipment/SKILL.md)) are
  optional. Characters without a definition start empty.
- It applies once per game: the character reads as this inventory until the first change, and
  used-up items never come back. A new game applies it again.
- Register items first. A definition for an unregistered character is ignored and reported by
  `inventory.validateAll()`. Unlike the operations below, it throws an `InventoryError`
  when something is invalid.
- Characters only: shops use `initialMoney` and `initialItems`.

## Results

Every mutation and every `can*` check returns an `InventoryResult`:

```ts
const result = inventory.removeItem("mc", "apple", 3);
if (!result.success) {
    console.warn(result.code, result.message, result.details);
}
```

A failure leaves the state unchanged (and creates no inventory). Common codes: `unknown_owner`,
`unknown_item`, `invalid_quantity`, `invalid_amount`, `insufficient_quantity`,
`insufficient_money`, `max_stack_exceeded`, `unique_violation`, `same_owner`, `overflow`.

## Mutations

| Function                                                                  | Notes                                            |
| ------------------------------------------------------------------------- | ------------------------------------------------ |
| `addItem(owner, item, qty = 1)`, `addItems(owner, { item: qty })`         | batches are all or nothing                       |
| `removeItem`, `removeItems`                                               | fail if the owner has fewer units                |
| `setQuantity(owner, item, qty)`, `setQuantities(owner, {...})`            | 0 removes the item                               |
| `transferItem(from, to, item, qty = 1)`, `transferItems(from, to, {...})` | non-tradable and locked items can be transferred |
| `addMoney`, `removeMoney`, `setMoney`, `transferMoney(from, to, amount)`  | money is a non-negative integer                  |
| `clearItems(owner)`, `clearMoney(owner)`, `clear(owner)`, `clearAll()`    | locked items are cleared too                     |
| `transferAll(from, to)`                                                   | money and items together, all or nothing         |

Quantity `0` is a successful no-op. Unique and `maxStack` limits are checked on every path.

## Transactions

```ts
const result = inventory.transaction(() => {
    inventory.removeItem("mc", "iron", 3);
    inventory.removeItem("mc", "wood", 2);
    inventory.removeMoney("mc", 50);
    inventory.addItem("mc", "sword");
});
```

- Operations inside see the staged changes and use the same validation.
- Any failed operation (even if you ignore its result), a returned failure or an exception rolls
  back everything; the exception is re-thrown. Later operations in a failed transaction return
  `transaction_aborted`.
- The callback must be synchronous (`async` → `async_transaction`, rolled back).
- A nested `transaction` joins the outer one.
- `inventory.canTransaction(callback)` checks the same callback without changing anything.

## Reads

| Function                                                                               | Locked items                  |
| -------------------------------------------------------------------------------------- | ----------------------------- |
| `get(owner, { includeLocked })`, `getAll(...)` — detached snapshots `{ money, items }` | hidden unless `includeLocked` |
| `getItems(owner, filter)` — `[{ id, quantity, item }]`                                 | hidden unless `includeLocked` |
| `getItemCount`, `getDistinctItemCount`, `getTotalValue`, `getNetWorth`                 | hidden unless `includeLocked` |
| `getQuantity`, `hasItem`, `hasItems`, `findOwners`, `getTotalQuantity`                 | always counted (lookup by ID) |
| `getMoney`, `hasMoney`, `getTotalMoney`, `exists`, `isEmpty`, `getOwners`              | —                             |

Reads never create inventories: an unused owner reads as its initial inventory, an
unknown one as empty.

```ts
inventory.getItems("mc", { categories: ["weapons", "armor"] }); // any category
inventory.getItems("mc", { categories: ["weapons", "steel"], categoryMatch: "all" });
inventory.getItems("mc", { tradable: true, unique: false });
inventory.getItems<GameItem>("mc", { predicate: (item, quantity) => item.requiredLevel <= 3 });
```

Preflight: `canAddItem(s)`, `canRemoveItem(s)`, `canTransferItem(s)` (results, never change the
state); `getAvailableCapacity(owner, item)` (remaining units allowed, `Infinity` if unlimited).

## Events

```ts
const remove = inventory.addOnChange(({ reason, changes }) => {
    // reason: "commit" | "restore" | "clear"
    // changes: { type: "items", ownerId, itemId, previous, current }
    //        | { type: "equipment", ownerId, itemId, equipped }
    //        | { type: "money", ownerId, previous, current } | { type: "created" | "removed", ownerId }
});
```

Events fire once per committed operation or transaction, never for failed ones.

## Integrity

`inventory.validate(owner)` / `validateAll()` list problems (unknown items, a unique item owned
twice, maxStack exceeded) without deleting anything. A state that already breaks a rule can be
repaired (removals work) but never made worse.

When a loaded save breaks the current definitions, `inventory.restorePolicy` decides: `"strict"`
(default) rejects the load with an `InventoryError`; `"report"` loads it, logs the problems and
keeps all stock.
