import {
    failure,
    freezeList,
    freezeRecord,
    type InventoryResult,
    type ItemId,
    type ItemQuantities,
    matchesCategories,
    type OwnerId,
    RegisteredItems,
    RegisteredShops,
    type RestockOptions,
    type RestockResult,
    type Shop,
    type ShopCatalogEntry,
    type ShopId,
    type ShopProduct,
    type ShopProductFilter,
    ShopStoredClass,
    type ShopTrade,
    SUCCESS,
    shopMutableSpecs,
    validation,
} from "@drincs/pixi-vn-inventory/registries";
import { checkOwner, firstFailure } from "../inventory/engine";
import { inventory } from "../inventory/inventory";
import { pricing } from "./pricing";

/**
 * The properties of {@link ShopBaseModel}.
 */
export interface ShopBaseModelProps {
    /** The display name. */
    name: string;
    /** The money the shop starts with in a new game. @default 0 */
    initialMoney?: number;
    /** The general commercial percentage (0-100). @default 20 */
    interest?: number;
    /** The explicit catalog: item ID → target quantity. Static during play. */
    products?: Partial<Record<ItemId, number>>;
    /** The items the shop starts with in a new game. */
    initialItems?: Partial<Record<ItemId, number>>;
    /** Initial categories whose items are added to the catalog. */
    includedCategories?: string[];
    /** Initial categories whose items are removed from the catalog (exclusions win). */
    excludedCategories?: string[];
    /** Initial category → commercial percentage. */
    categoryInterests?: Record<string, number>;
    /** Initial category → target quantity, for items not in `products`. */
    categoryTargets?: Record<string, number>;
}

/** An item the shop is missing, used by the restock. */
export interface RestockCandidate {
    readonly id: ItemId;
    /** Units missing to reach the target (bounded by maxStack and uniqueness). */
    readonly missing: number;
    readonly target: number;
    /** The cost of one unit. */
    readonly cost: number;
}

type TradeType = ShopTrade["type"];

/**
 * The default extensible implementation of {@link Shop}. Its stock and money live in the
 * `inventory` namespace (owner ID = shop ID): every read, check and change goes through it, and
 * trades and restocks are committed with `inventory.transaction`.
 *
 * - **Catalog** — an item is offered if it is in `products` or has one of `includedCategories`,
 *   and has none of `excludedCategories` (exclusions win). Locked and non-tradable items are
 *   never traded.
 * - **Targets** — `products[id]`, otherwise the highest `categoryTargets` value among the item's
 *   categories, otherwise 0 (the shop sells its stock but does not buy or restock the item).
 * - **Prices** — see `pricing`. The commercial percentage is the highest `categoryInterests` value
 *   among the item's categories, otherwise `interest`.
 *
 * `interest` and the category rules are persistent (saved, rewound, reset on a new game).
 * @example
 * ```ts
 * const blacksmith = new ShopBaseModel("blacksmith", {
 *     name: "Blacksmith",
 *     initialMoney: 500,
 *     products: { sword: 1 },
 *     includedCategories: ["steel"],
 *     categoryTargets: { steel: 5 },
 *     categoryInterests: { weapons: 35 },
 * });
 * RegisteredShops.add(blacksmith);
 *
 * blacksmith.buy("mc", "sword"); // the player buys a sword
 * inventory.restockShop("blacksmith"); // e.g. when a new day starts
 * ```
 */
export default class ShopBaseModel extends ShopStoredClass implements Shop {
    /**
     * @param id The unique, stable identifier of the shop (also its inventory owner ID).
     * @param props The properties of the shop.
     */
    constructor(id: string, props: ShopBaseModelProps) {
        super(id);
        const specs = shopMutableSpecs(id);
        this.name = props.name;
        this.products = freezeRecord(
            validation.validateCountRecord(props.products, "products", id),
        );
        this.initialItems = freezeRecord(
            validation.validateCountRecord(props.initialItems, "initialItems", id),
        );
        this.initialMoney = props.initialMoney ?? 0;
        this.defaultInterest =
            props.interest === undefined
                ? specs.interest.fallback
                : specs.interest.validate(props.interest);
        this.defaultIncludedCategories = freezeList(
            specs.includedCategories.validate(props.includedCategories),
        );
        this.defaultExcludedCategories = freezeList(
            specs.excludedCategories.validate(props.excludedCategories),
        );
        this.defaultCategoryInterests = freezeRecord(
            specs.categoryInterests.validate(props.categoryInterests),
        );
        this.defaultCategoryTargets = freezeRecord(
            specs.categoryTargets.validate(props.categoryTargets),
        );
    }
    declare readonly id: ShopId;
    readonly name: string;
    readonly products: Readonly<Record<string, number>>;
    readonly initialItems: Readonly<Record<string, number>>;
    readonly initialMoney: number;

    // ── Persistent settings ──────────────────────────────────────────────────

    private setSetting(property: keyof ReturnType<typeof shopMutableSpecs>, value: unknown) {
        const spec = shopMutableSpecs(this.id)[property];
        this.setStoredProperty(property, value === undefined ? undefined : spec.validate(value));
    }

    readonly defaultInterest: number;
    /** The general commercial percentage (0-100). `undefined` restores the initial value. */
    get interest(): number {
        return this.getStoredProperty<number>("interest") ?? this.defaultInterest;
    }
    set interest(value: number | undefined) {
        this.setSetting("interest", value);
    }

    readonly defaultIncludedCategories: readonly string[];
    /** Categories whose items join the catalog (read-only array: assign a new one). */
    get includedCategories(): readonly string[] {
        return freezeList(
            this.getStoredProperty<string[]>("includedCategories") ??
                this.defaultIncludedCategories,
        );
    }
    set includedCategories(value: readonly string[] | undefined) {
        this.setSetting("includedCategories", value);
    }

    readonly defaultExcludedCategories: readonly string[];
    /** Categories whose items leave the catalog, even if listed or included. */
    get excludedCategories(): readonly string[] {
        return freezeList(
            this.getStoredProperty<string[]>("excludedCategories") ??
                this.defaultExcludedCategories,
        );
    }
    set excludedCategories(value: readonly string[] | undefined) {
        this.setSetting("excludedCategories", value);
    }

    readonly defaultCategoryInterests: Readonly<Record<string, number>>;
    /** Category → commercial percentage (read-only object: assign a new one). */
    get categoryInterests(): Readonly<Record<string, number>> {
        return freezeRecord(
            this.getStoredProperty<Record<string, number>>("categoryInterests") ??
                this.defaultCategoryInterests,
        );
    }
    set categoryInterests(value: Readonly<Record<string, number>> | undefined) {
        this.setSetting("categoryInterests", value);
    }

    readonly defaultCategoryTargets: Readonly<Record<string, number>>;
    /** Category → target quantity (read-only object: assign a new one). */
    get categoryTargets(): Readonly<Record<string, number>> {
        return freezeRecord(
            this.getStoredProperty<Record<string, number>>("categoryTargets") ??
                this.defaultCategoryTargets,
        );
    }
    set categoryTargets(value: Readonly<Record<string, number>> | undefined) {
        this.setSetting("categoryTargets", value);
    }

    /** Add a category to `includedCategories` (and remove it from `excludedCategories`). */
    includeCategory(category: string): void {
        this.excludedCategories = this.excludedCategories.filter((c) => c !== category);
        this.includedCategories = [...this.includedCategories, category];
    }
    /** Add a category to `excludedCategories` (and remove it from `includedCategories`). */
    excludeCategory(category: string): void {
        this.includedCategories = this.includedCategories.filter((c) => c !== category);
        this.excludedCategories = [...this.excludedCategories, category];
    }
    /** Remove a category from both `includedCategories` and `excludedCategories`. */
    resetCategory(category: string): void {
        this.includedCategories = this.includedCategories.filter((c) => c !== category);
        this.excludedCategories = this.excludedCategories.filter((c) => c !== category);
    }
    /** Set (or remove, with `undefined`) the commercial percentage of a category. */
    setCategoryInterest(category: string, interest: number | undefined): void {
        const next = { ...this.categoryInterests };
        if (interest === undefined) delete next[category];
        else next[category] = interest;
        this.categoryInterests = next;
    }
    /** Set (or remove, with `undefined`) the target quantity of a category. */
    setCategoryTarget(category: string, target: number | undefined): void {
        const next = { ...this.categoryTargets };
        if (target === undefined) delete next[category];
        else next[category] = target;
        this.categoryTargets = next;
    }

    // ── Stock and catalog ────────────────────────────────────────────────────

    /** The current money of the shop, from `inventory`. */
    get money(): number {
        return inventory.getMoney(this.id);
    }

    /**
     * Whether an item is in the effective catalog (explicit or included by category, and not
     * excluded). It does not consider `unlocked`/`tradable`.
     */
    isEligible(itemId: ItemId): boolean {
        const props = RegisteredItems.getProperties(itemId);
        if (!props) return false;
        if (props.categories.some((category) => this.excludedCategories.includes(category))) {
            return false;
        }
        return (
            Object.hasOwn(this.products, itemId) ||
            props.categories.some((category) => this.includedCategories.includes(category))
        );
    }

    /** The stock target of an item in this shop (0 when not eligible). */
    getTarget(itemId: ItemId): number {
        if (!this.isEligible(itemId)) return 0;
        if (Object.hasOwn(this.products, itemId)) return this.products[itemId];
        const categories = RegisteredItems.getProperties(itemId)?.categories ?? [];
        const targets = this.categoryTargets;
        return categories.reduce(
            (max, category) =>
                Object.hasOwn(targets, category) ? Math.max(max, targets[category]) : max,
            0,
        );
    }

    /**
     * The effective commercial percentage of an item: the highest `categoryInterests` value
     * among its categories, otherwise `interest`.
     */
    getInterest(itemId: ItemId): number {
        const categories = RegisteredItems.getProperties(itemId)?.categories ?? [];
        const interests = this.categoryInterests;
        let result: number | undefined;
        for (const category of categories) {
            if (Object.hasOwn(interests, category)) {
                result = Math.max(result ?? 0, interests[category]);
            }
        }
        return result ?? this.interest;
    }

    /** The effective catalog, resolved now from the current rules and item categories. */
    getEffectiveCatalog(): ShopCatalogEntry[] {
        const ids = new Set<string>(Object.keys(this.products));
        const included = this.includedCategories;
        if (included.length > 0) {
            for (const item of RegisteredItems.values({ categories: included })) ids.add(item.id);
        }
        const result: ShopCatalogEntry[] = [];
        for (const id of ids) {
            if (!this.isEligible(id)) continue;
            result.push({
                id: id as ItemId,
                target: this.getTarget(id),
                explicit: Object.hasOwn(this.products, id),
            });
        }
        return result;
    }

    /** Whether an item can be traded here at all (catalog, unlocked, tradable). */
    protected checkTradable(itemId: string): InventoryResult {
        const props = RegisteredItems.getProperties(itemId);
        if (!props)
            return failure("unknown_item", `Item "${itemId}" is not registered.`, { itemId });
        if (!props.unlocked) {
            return failure("item_locked", `Item "${itemId}" is locked.`, { itemId });
        }
        if (!props.tradable) {
            return failure("item_not_tradable", `Item "${itemId}" is not tradable.`, { itemId });
        }
        if (!this.isEligible(itemId)) {
            return failure(
                "not_in_catalog",
                `Item "${itemId}" is not in the catalog of shop "${this.id}".`,
                { shopId: this.id, itemId },
            );
        }
        return SUCCESS;
    }

    /**
     * The products of the shop: catalog items that are unlocked and tradable, with stock and
     * prices. By default only items in stock are listed.
     * @example
     * ```ts
     * // a reusable, game-specific presentation filter
     * const forPlayerLevel = (product: ShopProduct) =>
     *     (product.item as MyItem).requiredLevel <= player.level;
     * shop.getItems({ predicate: forPlayerLevel });
     * ```
     */
    getItems(filter?: ShopProductFilter): ShopProduct[] {
        const result: ShopProduct[] = [];
        for (const entry of this.getEffectiveCatalog()) {
            if (!this.checkTradable(entry.id).success) continue;
            const props = RegisteredItems.getProperties(entry.id);
            const item = RegisteredItems.get(entry.id);
            if (!props || !item) continue;
            const quantity = inventory.getQuantity(this.id, entry.id);
            if (quantity === 0 && !filter?.includeOutOfStock) continue;
            if (!matchesCategories(props.categories, filter?.categories, filter?.categoryMatch)) {
                continue;
            }
            const interest = this.getInterest(entry.id);
            const product: ShopProduct = Object.freeze({
                id: entry.id,
                item,
                quantity,
                target: entry.target,
                interest,
                buyPrice: pricing.buyUnitPrice(props.value, interest),
                sellPrice: pricing.sellUnitPrice(props.value, interest),
            });
            if (filter?.predicate && !filter.predicate(product)) continue;
            result.push(product);
        }
        return result;
    }

    /**
     * What a customer pays to buy `quantity` units, or `undefined` when the item cannot be
     * traded here.
     */
    getBuyPrice(itemId: ItemId, quantity = 1): number | undefined {
        if (!this.checkTradable(itemId).success) return undefined;
        const value = RegisteredItems.getProperties(itemId)?.value ?? 0;
        return pricing.buyUnitPrice(value, this.getInterest(itemId)) * quantity;
    }

    /**
     * What a customer receives for selling `quantity` units, or `undefined` when the item cannot
     * be traded here.
     */
    getSellPrice(itemId: ItemId, quantity = 1): number | undefined {
        if (!this.checkTradable(itemId).success) return undefined;
        const value = RegisteredItems.getProperties(itemId)?.value ?? 0;
        return pricing.sellUnitPrice(value, this.getInterest(itemId)) * quantity;
    }

    /**
     * The eligible items below their target, with the missing units (bounded by maxStack and
     * uniqueness). Locked and non-tradable items are left out.
     */
    getMissingItems(): { id: ItemId; missing: number }[] {
        const result: { id: ItemId; missing: number }[] = [];
        for (const entry of this.getEffectiveCatalog()) {
            if (!this.checkTradable(entry.id).success) continue;
            const owned = inventory.getQuantity(this.id, entry.id);
            const missing = Math.min(
                entry.target - owned,
                inventory.getAvailableCapacity(this.id, entry.id),
            );
            if (missing > 0) result.push({ id: entry.id, missing });
        }
        return result;
    }

    // ── Trading ──────────────────────────────────────────────────────────────

    /**
     * Optional custom eligibility rule, checked after every built-in rule by preflights and by
     * committed trades. Override it (e.g. in a shared base class of your shops) to forbid trades
     * with game-specific rules. Return a failure to reject the trade.
     * @example
     * ```ts
     * class MyShop extends ShopBaseModel {
     *     override validateTrade(trade: ShopTrade) {
     *         if (trade.type === "buy" && Object.keys(trade.items).some((id) => tooHighLevel(id))) {
     *             return failure("trade_rejected", "Your level is too low.");
     *         }
     *     }
     * }
     * ```
     */
    validateTrade(_trade: ShopTrade): InventoryResult | undefined {
        return SUCCESS;
    }

    /** Validate a trade and compute its total, without changing anything. */
    protected prepareTrade(
        type: TradeType,
        customerId: OwnerId,
        items: ItemQuantities,
    ): { result: InventoryResult; trade?: ShopTrade } {
        const shopCheck =
            RegisteredShops.get(this.id) === this
                ? SUCCESS
                : failure("unknown_shop", `Shop "${this.id}" is not registered.`, {
                      shopId: this.id,
                  });
        const check = firstFailure(
            () => shopCheck,
            () => checkOwner(customerId),
            () =>
                customerId === this.id
                    ? failure("same_owner", "A shop cannot trade with itself.", {
                          shopId: this.id,
                      })
                    : SUCCESS,
            () =>
                typeof items === "object" && items !== null && !Array.isArray(items)
                    ? SUCCESS
                    : failure("invalid_quantity", "A trade needs an object of item quantities."),
        );
        if (!check.success) return { result: check };
        let total = 0;
        const lines: Record<string, number> = {};
        for (const [itemId, quantity] of Object.entries(items)) {
            if (!validation.isCount(quantity)) {
                return {
                    result: failure(
                        "invalid_quantity",
                        "A quantity must be a non-negative safe integer.",
                        {
                            itemId,
                            quantity: String(quantity),
                        },
                    ),
                };
            }
            const tradable = this.checkTradable(itemId);
            if (!tradable.success) return { result: tradable };
            if (quantity === 0) continue;
            if (type === "sell") {
                const target = this.getTarget(itemId);
                const owned = inventory.getQuantity(this.id, itemId);
                if (owned + quantity > target) {
                    return {
                        result: failure(
                            "target_exceeded",
                            `Shop "${this.id}" buys at most ${Math.max(0, target - owned)} more "${itemId}".`,
                            { shopId: this.id, itemId, target, owned, quantity },
                        ),
                    };
                }
            }
            const unit =
                type === "buy" ? (this.getBuyPrice(itemId) ?? 0) : (this.getSellPrice(itemId) ?? 0);
            total += unit * quantity;
            lines[itemId] = quantity;
        }
        if (!Number.isSafeInteger(total)) {
            return { result: failure("overflow", "The total price is too high.") };
        }
        const trade: ShopTrade = Object.freeze({
            type,
            shopId: this.id,
            customerId,
            items: Object.freeze(lines),
            total,
        });
        const custom = this.validateTrade(trade);
        if (custom && !custom.success) return { result: custom };
        return { result: SUCCESS, trade };
    }

    /** Validate and commit a trade atomically through `inventory.transaction`. */
    protected executeTrade(
        type: TradeType,
        customerId: OwnerId,
        items: ItemQuantities,
        commit: boolean,
    ): InventoryResult {
        const run = () => {
            const { result, trade } = this.prepareTrade(type, customerId, items);
            if (!result.success || !trade) return result;
            if (Object.keys(trade.items).length === 0) return SUCCESS;
            if (type === "buy") {
                return firstFailure(
                    () => inventory.transferMoney(customerId, this.id, trade.total),
                    () => inventory.transferItems(this.id, customerId, trade.items),
                );
            }
            return firstFailure(
                () => inventory.transferItems(customerId, this.id, trade.items),
                () => inventory.transferMoney(this.id, customerId, trade.total),
            );
        };
        return commit ? inventory.transaction(run) : inventory.canTransaction(run);
    }

    /** Check, without changing anything, whether a customer can buy an item. */
    canBuy(customerId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return this.executeTrade("buy", customerId, { [itemId]: quantity }, false);
    }
    /** Check, without changing anything, whether a customer can sell an item to the shop. */
    canSell(customerId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return this.executeTrade("sell", customerId, { [itemId]: quantity }, false);
    }
    /** Check whether a customer can buy several items at once. */
    canBuyItems(customerId: OwnerId, items: ItemQuantities): InventoryResult {
        return this.executeTrade("buy", customerId, items, false);
    }
    /** Check whether a customer can sell several items at once. */
    canSellItems(customerId: OwnerId, items: ItemQuantities): InventoryResult {
        return this.executeTrade("sell", customerId, items, false);
    }
    /** The customer buys units of an item from the shop: money and item move atomically. */
    buy(customerId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return this.executeTrade("buy", customerId, { [itemId]: quantity }, true);
    }
    /** The customer sells units of an item to the shop: money and item move atomically. */
    sell(customerId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return this.executeTrade("sell", customerId, { [itemId]: quantity }, true);
    }
    /** The customer buys several items at once: all or nothing. */
    buyItems(customerId: OwnerId, items: ItemQuantities): InventoryResult {
        return this.executeTrade("buy", customerId, items, true);
    }
    /** The customer sells several items at once: all or nothing. */
    sellItems(customerId: OwnerId, items: ItemQuantities): InventoryResult {
        return this.executeTrade("sell", customerId, items, true);
    }

    // ── Restocking ───────────────────────────────────────────────────────────

    /**
     * The items the restock can buy now: missing, with a positive unit cost the shop can afford.
     * Items whose value rounds to a cost of 0 are never restocked (no free stock).
     */
    getRestockCandidates(): RestockCandidate[] {
        const money = this.money;
        const result: RestockCandidate[] = [];
        for (const { id, missing } of this.getMissingItems()) {
            const value = RegisteredItems.getProperties(id)?.value ?? 0;
            const cost = pricing.restockUnitCost(value);
            if (cost <= 0 || cost > money) continue;
            result.push({ id, missing, target: this.getTarget(id), cost });
        }
        return result;
    }

    /**
     * Choose the next item to buy during a restock. By default a weighted random choice that
     * favors greater relative shortages (`missing / target`). Override it to change the strategy.
     */
    selectRestockItem(candidates: RestockCandidate[], random: () => number): RestockCandidate {
        const weights = candidates.map((candidate) => candidate.missing / candidate.target);
        const total = weights.reduce((a, b) => a + b, 0);
        let roll = Math.min(Math.max(random(), 0), 0.999999999) * total;
        for (let index = 0; index < candidates.length; index++) {
            roll -= weights[index];
            if (roll < 0) return candidates[index];
        }
        return candidates[candidates.length - 1];
    }

    /**
     * Bring the stock toward the catalog targets using the shop's own money: one unit at a time,
     * at the current `item.value` (rounded up), until every target is met or nothing else can be
     * afforded. The shop may spend all its money but never goes below zero. The whole restock is
     * one atomic `inventory.transaction`.
     *
     * Call it when your game decides (e.g. a new day): there is no automatic schedule. With the
     * default `Math.random`, restocking again after going back may choose different items; pass a
     * seeded `random` for deterministic results.
     */
    restock(options?: RestockOptions): RestockResult {
        const random = options?.random ?? Math.random;
        const purchased: Record<string, number> = {};
        let spent = 0;
        const result = inventory.transaction(() => {
            // Each iteration buys one unit, so the loop ends: money or missing units decrease.
            // The guard only protects against broken overrides of the candidate methods.
            for (let guard = 0; guard < 1_000_000; guard++) {
                const candidates = this.getRestockCandidates();
                if (candidates.length === 0) return SUCCESS;
                const choice = this.selectRestockItem(candidates, random);
                const bought = firstFailure(
                    () => inventory.removeMoney(this.id, choice.cost),
                    () => inventory.addItem(this.id, choice.id, 1),
                );
                if (!bought.success) return bought;
                purchased[choice.id] = (purchased[choice.id] ?? 0) + 1;
                spent += choice.cost;
            }
            return SUCCESS;
        });
        return result.success
            ? { ...result, purchased, spent }
            : { ...result, purchased: {}, spent: 0 };
    }
}
