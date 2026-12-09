# Handoff 04 — Shop definitions, trading and restocking

## Definitions and registration

Follow the same extensibility/registration model as Pixi’VN characters and item definitions. Expose Shop (public interface), ShopId (extensible typed identifier), ShopBaseModel (default extensible implementation), and RegisteredShops (registry). Support custom objects/classes satisfying the contract and extensions of the default model. Inspect Reldens merchant/trading features.

The shop contract includes immutable id and name, mutable interest (commercial percentage), access to current money, an immutable product catalog mapping item IDs to target maximum quantities, and methods for querying stock and prices, buying/selling and restocking. Stock and money always come from inventory, never duplicate them in shop instances. Shop APIs must internally call the lowercase inventory namespace for all stock and balance reads, preflight checks and mutations. Shop models supply only shop-specific rules, catalog, pricing and replenishment decisions; do not introduce a parallel wallet, inventory, validation or transaction implementation.

The catalog is static during gameplay; it changes only with developer/game updates. Do not expose a gameplay API to mutate the catalog. Actual stock is separate from target stock.

## Initialization

The base model accepts ID, name, initial money, interest (default 20, meaning 20%), catalog and initial item quantities. Example (illustrative signatures):

```ts
const market = new ShopBaseModel("market", {
  name: "Supermarket",
  initialMoney: 1000,
  interest: 20,
  products: { apple: 100, water: 50 },
  initialItems: { apple: 20, water: 10 }
});
RegisteredShops.add([market]);
```

Validate initial balances, quantities, catalog IDs, targets, item constraints and ownership collisions. Apply initial values only once per new game or appropriate new shop initialization, not on ordinary registration or when restoring a saved inventory. Do not reinitialize a shop merely because it spent its money or sold all stock. Persist initialization information where required. Catalog changes between game versions need a documented compatibility policy; do not silently erase owned stock.

## Pricing

Use one standard pricing strategy for now; no custom pricing callbacks, discounts, per-item price overrides, or configurable pricing strategies. Interest is mutable and persistent, default 20%. With V = current item.value and i = interest / 100:

- Customer purchase price (shop sells): V * (1 + i).
- Customer selling price (shop buys): V * (1 - i).
- Restocking unit cost: V.

Validate interest and monetary amounts, enforce nonnegative prices, and define rounding consistent with inventory's numeric policy. The percentage must support the intended positive commercial spread without negative buy prices. Explicitly handle zero-value items, zero/invalid percentages and rounding so there is no unintended free replenishment or loss-making default price. A positive spread based on current value is not a guarantee of profit against historical acquisition cost if value decreases; before claiming a guaranteed realized profit, resolve that edge case with the maintainer rather than silently introducing a cost-basis system or custom pricing. Initial stock does not imply a purchase transaction.

## Public shop capabilities

Provide the following capabilities on Shop and the default model (final signatures/return types left to the maintainer):

- getItems: available visible products, item IDs, quantities and customer buy/sell prices.
- getBuyPrice and getSellPrice: standard price queries from the customer's perspective.
- canBuy and canSell: side-effect-free checks.
- buy, sell, buyItems and sellItems: individual and batch transactions, from the customer's perspective.
- getMissingItems: eligible shortages relative to catalog targets.
- money: current balance from inventory.
- restock: overridable replenishment behavior.

## Trading

The default shop buys only catalog items and must not purchase above its target quantity. Shop sales require available stock. Locked and non-tradable items cannot be traded; locked items are hidden in normal product listings. Validate owner/item registration, availability, balances, quantities, uniqueness, item-level maxStack and applicable catalog limits. Reject invalid/self transactions and perform the entire money-and-item exchange atomically via inventory.transaction and the existing inventory APIs as defined in handoff 03. Batch trades must be all-or-nothing. Preflight checks must not alter state. Custom shop implementations remain subject to the same inventory constraints.

## Restocking

Provide an overridable restock method for each shop. Its goal is to bring actual stock toward the configured catalog target using the shop's own money.

1. Determine shortages (target minus actual quantity, bounded by item maxStack and global uniqueness).
2. Exclude locked/non-tradable items, fulfilled targets and unique items already present anywhere in the game.
3. Select eligible affordable items with controlled randomness, favoring greater relative shortages by default.
4. Purchase stock at current item.value using actual available money; debit and add stock atomically through inventory.transaction and its existing money/item APIs.
5. Repeat until targets are met or no eligible product can be afforded. Ensure termination, including zero-cost/invalid-value cases.

Minimum cash reserve is always zero: the shop may spend all its money, but never go negative. No configurable minimum reserve. Do not create free stock during replenishment. Respect stock targets, item quantity limits and global uniqueness. Rerun validation before changes. A default algorithm should be testable with controlled randomness; keep selection/restock behavior extensible, without adding custom pricing for now. Specify deterministic save/rollback behavior where randomness is involved.

## Global API and time

Expose inventory.restockShop(shopId) and inventory.restockAllShops(). The latter iterates registered shops and invokes each shop's own restock method, honoring overrides and rechecking shared global constraints as stock changes. Document how results/failures are reported and how the iteration handles an individual failed shop.

Do not implement automatic temporal replenishment, timers, schedules, day tracking, or background processing. The developer decides when to call these methods, e.g. upon a new day in the host game.

## Persistence

Follow handoff 01:
https://pixi-vn.com/start/save#custom-save-data

Persist interest and actual stock/balances through the shared Pixi’VN save integration, including initialization state where necessary. Static ID/name/catalog and initial settings are code definitions, not mutable save state. Restore/rollback without replaying initialization or triggering restock.

## Acceptance criteria

- Shop objects/classes register via typed IDs and expose balance/stock without duplicate state.
- Catalog is immutable in gameplay; interest is mutable and restored correctly.
- Initial money/items apply once and never overwrite a restored or depleted shop.
- Default prices and rounding follow the documented standard policy.
- Catalog-only purchasing, target limits, unlocked/tradable rules, unique and maxStack are enforced.
- Single and batch trades commit atomically or leave all state unchanged, using the inventory namespace's transaction API.
- Shop reads, checks and mutations delegate to inventory; no duplicate inventory or wallet implementation.
- Restocking spends available money toward targets, respects all limits and uses a zero minimum reserve.
- Global replenishment honors individual overrides; no internal scheduler.
- Save/load/rollback do not duplicate money or items.

The maintainer retains control over the internal source layout and final API signatures.
