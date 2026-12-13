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
| Custom transactions | transaction (group multiple inventory operations into one atomic commit) |
| Management and validation | clear, clearAll, transferAll (money and items together), validate, validateAll |

Support filters for getItems: tradable true/false, unique true/false, category aliases (one or multiple), combinations, and custom predicates using registered definitions and their custom properties. For category filters, support matching any requested alias and, where useful, all requested aliases; define the filter signature and matching mode explicitly. Return each matching item once regardless of how many aliases match. Resolve current item categories from RegisteredItems; do not copy aliases into ownership state. No filter returns all normally visible items. Locked items must not appear in ordinary public item listings or snapshots; public item queries and statistics that expose locked stock must follow a documented consistent visibility policy. Internal validation, accounting and persistence must always include hidden stock. Explicit trusted state/integrity inspection must not bypass mutation validation.

Preflight queries must never mutate state. Mutations must revalidate even if a preflight was already performed. Snapshots must not expose writable references to internal inventory state.

## Integrity and transaction semantics

Validate owner/item IDs, quantity inputs, resulting quantities, and monetary inputs/results. Quantities are safe nonnegative integers in storage. Money is finite and nonnegative; one currency and integer monetary units are the proposed initial convention, pending final numeric API design. Prevent arithmetic overflow and document rounding.

Enforce unique globally and maxStack per inventory on all paths, including batches, direct setters and restoration. Non-commercial transfers may move non-tradable items. Locking does not destroy existing stock; respect the visibility and commercial restrictions of handoff 02.

Validate entire batches and both ends of a transfer before committing. Money and item changes in shop transactions must share an atomic commit boundary; no partial debit, credit or stock change. Reject invalid operations without altering state or creating inventories. Detect and report existing corruption rather than silently deleting items. Make failed-operation diagnostics useful and document the error convention.

## Custom transactions

Expose an atomic transaction API through the lowercase inventory namespace. Developers must be able to combine item and money operations across multiple owners in one transaction, without implementing separate crafting, reward or quest systems. Illustrative usage (final signature and error convention are left to the maintainer):

```ts
inventory.transaction(() => {
  inventory.removeItem("player", "iron", 3);
  inventory.removeItem("player", "wood", 2);
  inventory.removeMoney("player", 50);
  inventory.addItem("player", "sword", 1);
});
```

All operations must see the transaction's staged state and use the same validation rules as standalone operations. Commit only when the entire transaction succeeds. A failed operation (including a failure returned rather than thrown) or an exception must abort the whole transaction, leaving balances, quantities and lazy initialization unchanged. Emit notifications only after the successful commit using the existing Pixi’VN integration conventions. Define the handling of nested transactions and asynchronous callbacks explicitly; a synchronous API is sufficient initially. The atomicity guarantee applies to inventory state, not arbitrary external side effects in the callback.

Shop operations, including purchases, sales and restocking, must internally delegate to this namespace and use its transaction mechanism for combined money/item changes. Do not duplicate storage, wallet logic, validation or transaction machinery in shop models.

## Events

Provide notifications through inventory for committed item and money changes, inventory creation/removal and restoration. Inspect Pixi’VN event conventions before finalizing event API names. Notify only after successful commits and expose consistent state, never intermediate transaction state.

## Persistence

Follow handoff 01 and Pixi’VN custom save data:
https://pixi-vn.com/start/save#custom-save-data

Save quantities, balances and relevant initialization state by owner/item ID; restore atomically and support rollback and new-game initialization. Pixi’VN owns the save lifecycle and general infrastructure; use its documented custom save data mechanism, not independent saving, migration, rollback or event infrastructure. Validate restored inventory state, including hidden stock and global uniqueness.


### Restore order when a story update invalidates a saved step

If inventory state lives outside Pixi’VN’s built-in storage, register export and restore hooks for both the whole save and individual history steps: `Game.addOnExportGameState`, `Game.addOnRestoreGameState`, `Game.addOnExportGameStepState`, and `Game.addOnRestoreGameStepState`. Export detached snapshots and use the same validated, atomic restore logic for both. Register the whole-save restore that assigns authoritative inventory state at the **default timing** (omit the timing option).

Verified against the Pixi’VN v1.10.3 engine with simulated external inventory: when the saved story step no longer exists in the updated story, Pixi’VN rewinds to the latest valid step and restores its historical snapshot. At default timing, the whole-save snapshot is applied first and the historical snapshot wins. With `{ timing: "after" }`, the whole-save handler receives the original, newer snapshot after the rewind and can overwrite the restored inventory even though the story has moved back. Both timings restored the purchase when the story was unchanged, so an ordinary save/load test does not catch this. If post-navigation UI work is needed, keep it separate from assignment of authoritative inventory state.

References: [whole-save restore order](https://github.com/DRincs-Productions/pixi-vn/blob/v1.10.3/src/index.ts#L592-L613), [historical step application](https://github.com/DRincs-Productions/pixi-vn/blob/v1.10.3/src/index.ts#L655-L677).

### Acceptance test: load a purchase save after a story update

1. Run a small story in the real Pixi’VN engine. Advance through two setup steps to a purchase step. Before purchase, the player has 100 coins and no apples; the shop has 2 apples and 0 coins.
2. Buy one apple for 12 coins through the public shop API, which delegates to the inventory transaction API. Save with Pixi’VN. Confirm the player has 88 coins and 1 apple, and the shop has 1 apple and 12 coins.
3. Load that save without changing the story. Confirm the story resumes at the purchase step with the post-purchase inventory and balances, without running the purchase again.
4. Load the same save after replacing only the purchase step, leaving the preceding steps unchanged. Confirm the story rewinds to the step just before purchase and that the player and shop both return to their pre-purchase values. Neither purchase, initialization nor restock should run during the restore.

The engine probe used simulated state; rerun this test against the implemented Inventory and Shop APIs before marking the integration complete.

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
- Filtering, including multiple category aliases without duplicate results, hidden stock rules, global uniqueness and per-owner limits work.
- Failed mutations and batches leave state unchanged; atomic transfers conserve assets.
- Custom transactions commit all changes together, or roll back all changes on failure/exception, with no intermediate notifications or newly created entries on failure.
- Shop transactions reuse the inventory namespace and its atomic operations.
- Snapshots do not permit bypassing validation.
- Events reflect committed state and save/load/rollback preserve inventory state.

Shop definitions, trading and replenishment are in handoff 04. Internal architecture remains the maintainer's responsibility.
