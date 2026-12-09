# Handoff 03 — Inventory and money management

## Centralized state and lazy creation

Expose one public namespace named **inventory** (lowercase, following Pixi’VN conventions). All public inventory, wallet, transfer, validation, statistics and related event APIs belong to it. Do not create separate public wallet or inventory-manager namespaces or per-owner inventory classes.

Maintain a single global inventory state keyed by owner identifier. Each entry contains money and a mapping of item IDs to quantities, conceptually:

```ts
{
  player: { money: 500, items: { apple: 5, sword: 1 } },
  market: { money: 2000, items: { apple: 50 } }
}
```

This is a conceptual state shape, not a prescribed source architecture. Use the existing Pixi’VN character ID type and the extensible ItemId and ShopId types from handoffs 02 and 04. Accept character or shop IDs as owners. Validate registered IDs and prevent collisions between character and shop owners; the exact collision policy is an implementation decision to be documented.

Registration does not create inventory entries. Reads from a valid uninitialized owner behave as empty/zero and do not create state. Successful writes that actually store money/items initialize entries as needed. Failed operations, read-only checks, zero/no-op additions and removals from nonexistent inventories must not create entries. Remove zero-quantity item entries. Proposed default: prune completely empty inventories; document the final empty-entry policy.

No slots, separate stacks, weight system, or mandatory inventory instances.

## Public capabilities

The following names describe the agreed API surface; final signatures and return/error types are chosen by the maintainer. Prefer quantity defaults of one for individual add/remove/transfer operations.

| Area | API names and responsibilities |
| --- | --- |
| Inventory reads | get (snapshot), getAll, exists, isEmpty, getOwners |
| Item reads | getItems, getQuantity, hasItem, hasItems |
| Item mutations | addItem, addItems, removeItem, removeItems, setQuantity, setQuantities, transferItem, transferItems, clearItems |
| Money | getMoney, hasMoney, addMoney, removeMoney, setMoney, transferMoney, clearMoney |
| Preflight | canAddItem, canAddItems, canRemoveItem, canRemoveItems, canTransferItem, canTransferItems, getAvailableCapacity (remaining allowed quantity of an item) |
| Queries and statistics | findOwners, getTotalQuantity, getTotalMoney, getItemCount, getDistinctItemCount, getTotalValue (current reference value of owned items), getNetWorth (balance plus item value) |
| Management and validation | clear, clearAll, transferAll (money and items together), validate, validateAll |

Support filters for getItems: tradable true/false, unique true/false, combinations, and custom predicates using registered definitions and their custom properties. No filter returns all normally visible items. Locked items must not appear in ordinary public item listings or snapshots; public item queries and statistics that expose locked stock must follow a documented consistent visibility policy. Internal validation, accounting and persistence must always include hidden stock. Explicit trusted state/integrity inspection must not bypass mutation validation.

Preflight queries must never mutate state. Mutations must revalidate even if a preflight was already performed. Snapshots must not expose writable references to internal inventory state.

## Integrity and transaction semantics

Validate owner/item IDs, quantity inputs, resulting quantities, and monetary inputs/results. Quantities are safe nonnegative integers in storage. Money is finite and nonnegative; one currency and integer monetary units are the proposed initial convention, pending final numeric API design. Prevent arithmetic overflow and document rounding.

Enforce unique globally and maxStack per inventory on all paths, including batches, direct setters and restoration. Non-commercial transfers may move non-tradable items. Locking does not destroy existing stock; respect the visibility and commercial restrictions of handoff 02.

Validate entire batches and both ends of a transfer before committing. Money and item changes in shop transactions must share an atomic commit boundary; no partial debit, credit or stock change. Reject invalid operations without altering state or creating inventories. Detect and report existing corruption rather than silently deleting items. Make failed-operation diagnostics useful and document the error convention.

## Events

Provide notifications through inventory for committed item and money changes, inventory creation/removal and restoration. Inspect Pixi’VN event conventions before finalizing event API names. Notify only after successful commits and expose consistent state, never intermediate transaction state.

## Persistence

Follow handoff 01 and Pixi’VN custom save data:
https://pixi-vn.com/start/save#custom-save-data

Save quantities, balances and relevant initialization state by owner/item ID; restore atomically and support rollback and new-game initialization. No independent save system. Validate restored state, including hidden stock and global uniqueness.

## Developer guidance — character convenience properties

Do not modify Pixi’VN's character interfaces or require consumers to add properties. In the library documentation, examples, relevant JSDoc and developer/AI-agent skills, recommend that users optionally extend their own character interface/model with a money property backed by inventory. Example (adapt to actual Pixi’VN signatures):

```ts
class MyCharacter extends CharacterBaseModel {
  get money(): number {
    return inventory.getMoney(this.id);
  }
  set money(value: number) {
    inventory.setMoney(this.id, value);
  }
}
```

An optional items getter may similarly delegate to inventory.getItems. Do not keep a second balance or duplicate state.

## Acceptance criteria

- Unused owners and reads create no entries.
- All agreed capabilities are available via lowercase inventory with typed IDs.
- Filtering, hidden stock rules, global uniqueness and per-owner limits work.
- Failed mutations and batches leave state unchanged; atomic transfers conserve assets.
- Snapshots do not permit bypassing validation.
- Events reflect committed state and save/load/rollback preserve inventory state.

Shop definitions, trading and replenishment are in handoff 04. Internal architecture remains the maintainer's responsibility.
