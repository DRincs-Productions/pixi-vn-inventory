# Handoff 04 — Shop definitions, trading and restocking

## Definitions and registration

Follow the same extensibility/registration model as Pixi’VN characters and item definitions. Expose Shop (public interface), ShopId (extensible typed identifier), ShopBaseModel (default extensible implementation), and RegisteredShops (registry). Support custom objects/classes satisfying the contract and extensions of the default model. Inspect Reldens merchant/trading features.

The shop contract includes immutable id and name, mutable interest (commercial percentage), access to current money, an immutable explicit product catalog mapping item IDs to target maximum quantities, mutable category inclusion/exclusion rules, mutable category-specific commercial percentages, and methods for querying stock and prices, buying/selling and restocking. Stock and money always come from inventory, never duplicate them in shop instances. Shop APIs must internally call the lowercase inventory namespace for all stock and balance reads, preflight checks and mutations. Shop models supply only shop-specific rules, catalog, pricing and replenishment decisions; do not introduce a parallel wallet, inventory, validation or transaction implementation.

The explicit item-ID catalog and its target quantities remain static during gameplay and change only with developer/game updates. Category-related properties are the exception: inclusion/exclusion rules, category-specific percentages and any category-specific target configuration are mutable and persistent. The effective catalog is resolved dynamically from these rules and current item categories. Actual stock is separate from target stock.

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

## Category-based catalog rules

Support including and excluding products by category aliases, in addition to the static explicit item-ID catalog. Proposed property names are includedCategories and excludedCategories; the maintainer chooses the final signatures.

- An item is eligible for the effective catalog if it is explicitly listed or belongs to at least one included category.
- An item belonging to any excluded category is ineligible, even if it matches another included category or is explicitly listed. Exclusions take precedence.
- An item with multiple matching categories appears only once. Use its registered ID as the stock identity.
- All existing unlocked, tradable, unique and maxStack constraints still apply. Category matching does not override them.
- Resolve membership and shop category rules at the time of each query, trade preflight, trade commit and restock. Changes during gameplay immediately affect the effective catalog.
- If a rule or membership change excludes an item already owned by the shop, preserve its actual stock and balances, but do not offer, trade or replenish it through the shop while excluded. Never silently discard stock.

Example: sword has categories ["armi", "acciaio"]. A shop includes "acciaio", so sword is eligible. If the shop also excludes "armi", sword is excluded.

Category-derived items require a finite target stock quantity per item. A proposed design is a configurable per-category target applied to each matching item, with an explicit item-ID target taking precedence; overlapping category targets need a documented deterministic rule. The exact target configuration and overlap policy remain open for the maintainer/user to confirm. Never interpret a category target as permission to exceed item-level constraints or to duplicate stock.

Allow initial category configuration in ShopBaseModel and subsequent validated changes. Empty include/exclude lists preserve the previous explicit-catalog behavior.

## Pricing

Use one standard pricing strategy with category-specific percentage overrides; no custom pricing callbacks, discounts, per-item price overrides, or arbitrary pricing strategies. The shop's general interest remains mutable and persistent, default 20%. Support a mutable mapping of category aliases to commercial percentages (proposed name: categoryInterests). If no configured category matches the item, use the general interest. If a single configured category matches, use that percentage instead of the general percentage for both buying and selling. Do not add percentages together. For multiple matching configured categories, define and document a deterministic priority policy before implementing; the exact conflict-resolution rule remains open for confirmation. Use the same effective percentage consistently for price queries, preflight and committed trades. With V = current item.value and i = effective interest / 100:

- Customer purchase price (shop sells): V * (1 + i).
- Customer selling price (shop buys): V * (1 - i).
- Restocking unit cost: V.

Validate the general interest and each category percentage with the same rules, as well as monetary amounts, enforce nonnegative prices, and define rounding consistent with inventory's numeric policy. The percentage must support the intended positive commercial spread without negative buy prices. Explicitly handle zero-value items, zero/invalid percentages and rounding so there is no unintended free replenishment or loss-making default price. A positive spread based on current value is not a guarantee of profit against historical acquisition cost if value decreases; before claiming a guaranteed realized profit, resolve that edge case with the maintainer rather than silently introducing a cost-basis system or custom pricing. Initial stock does not imply a purchase transaction.

## Public shop capabilities

Provide the following capabilities on Shop and the default model (final signatures/return types left to the maintainer):

- getItems: available visible products, item IDs, quantities and customer buy/sell prices.
- getBuyPrice and getSellPrice: standard price queries from the customer's perspective.
- canBuy and canSell: side-effect-free checks.
- buy, sell, buyItems and sellItems: individual and batch transactions, from the customer's perspective.
- getMissingItems: eligible shortages relative to effective catalog targets.
- Provide queries for the effective catalog, category eligibility and effective commercial percentage, with side-effect-free behavior.
- money: current balance from inventory.
- restock: overridable replenishment behavior.

## Developer-defined shop filters and eligibility

Shop listing APIs must accept an optional developer-defined predicate in addition to the built-in catalog, category, unlocked, tradable and availability filters. Evaluate the custom predicate against eligible products (with access to the registered item definition and its custom properties). It may only further restrict the built-in results; it must never make an otherwise ineligible item available. The predicate must not modify inventory state. Support applying the same predicate to every shop without duplicating game-specific rules.

For example, a game may extend ItemBaseModel with a requiredLevel property and filter shop.getItems results using the current player's level. The library must not define character levels, reputation, quest progression, or other game-specific requirements.

A listing filter is for presentation and does not by itself enforce purchase eligibility when buy/sell is called directly. For hard restrictions, document how to extend the shop model with custom commercial eligibility checks, shared through a developer-defined base shop class where appropriate. Apply custom eligibility consistently to preflight and committed single/batch trades, in addition to (never instead of) all mandatory built-in checks. Shop operations must still delegate to the inventory namespace and its transaction mechanism.

Document this pattern in the library's developer/AI-agent skill, public documentation, examples and relevant JSDoc. Explain how to reuse one predicate across all shops, when to use a custom validation rule rather than a display filter, and why game-specific mechanics should remain in the host game. Use actual implemented API signatures in the published examples.

## Trading

The default shop buys only effective-catalog items and must not purchase above its target quantity. Shop sales require available stock and effective-catalog eligibility. Locked and non-tradable items cannot be traded; locked items are hidden in normal product listings. Validate owner/item registration, availability, balances, quantities, uniqueness, item-level maxStack and applicable catalog limits. Reject invalid/self transactions and perform the entire money-and-item exchange atomically via inventory.transaction and the existing inventory APIs as defined in handoff 03. Batch trades must be all-or-nothing. Preflight checks must not alter state. Custom shop implementations remain subject to the same inventory constraints.

## Restocking

Provide an overridable restock method for each shop. Its goal is to bring actual stock toward the effective catalog target using the shop's own money.

1. Resolve the effective catalog from current inclusion/exclusion rules and item categories, deduplicate by item ID, and determine shortages (target minus actual quantity, bounded by item maxStack and global uniqueness).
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

Persist interest, all mutable category-related shop settings and actual stock/balances through the shared Pixi’VN save integration, including initialization state where necessary. Static ID/name/explicit item catalog and initial settings are code definitions, not mutable save state. Restore/rollback without replaying initialization or triggering restock.

## Acceptance criteria

- Shop objects/classes register via typed IDs and expose balance/stock without duplicate state.
- Explicit item catalog is immutable in gameplay; category rules and category percentages are mutable and restored correctly alongside the general interest.
- Including a category makes matching products eligible; any excluded alias takes precedence, including for multi-category items. Overlapping aliases do not duplicate products or stock.
- Changes to categories affect queries, trade and replenishment without discarding existing stock.
- Category-specific percentages override the general rate under a documented deterministic conflict policy.
- Initial money/items apply once and never overwrite a restored or depleted shop.
- Default prices and rounding follow the documented standard policy.
- Effective-catalog-only trading, target limits, unlocked/tradable rules, unique and maxStack are enforced.
- Custom listing predicates only narrow built-in results; custom commercial eligibility is enforced at preflight and commit when configured, including batch trades.
- Single and batch trades commit atomically or leave all state unchanged, using the inventory namespace's transaction API.
- Shop reads, checks and mutations delegate to inventory; no duplicate inventory or wallet implementation.
- Restocking spends available money toward targets, respects all limits and uses a zero minimum reserve.
- Global replenishment honors individual overrides; no internal scheduler.
- Save/load/rollback do not duplicate money or items.

The maintainer retains control over the internal source layout and final API signatures.
