import type { InventoryResult } from "../errors";
import type { ItemId, OwnerId, ShopId } from "../InventoryIds";
import type { Item } from "./Item";

/** An item quantity by item ID, used by batch operations. */
export type ItemQuantities = Partial<Record<ItemId, number>>;

/**
 * An item of the shop's effective catalog, with its stock and its prices from the customer's
 * point of view.
 */
export interface ShopProduct {
    readonly id: ItemId;
    /** The registered item definition, with its custom properties. */
    readonly item: Item;
    /** The units the shop currently owns. */
    readonly quantity: number;
    /** The stock the shop aims to hold (restock target and purchase limit). */
    readonly target: number;
    /** The price per unit the customer pays to buy from the shop. */
    readonly buyPrice: number;
    /** The price per unit the customer receives when selling to the shop. */
    readonly sellPrice: number;
    /** The effective commercial percentage used for both prices. */
    readonly interest: number;
}

/**
 * Options of {@link Shop.getItems}.
 */
export interface ShopProductFilter {
    /**
     * Also list catalog items the shop currently does not have in stock (useful to show what the
     * shop would buy).
     * @default false
     */
    includeOutOfStock?: boolean;
    /** Only items with at least one (`"any"`, default) or all (`"all"`) of these categories. */
    categories?: string | readonly string[];
    /** @default "any" */
    categoryMatch?: "any" | "all";
    /**
     * A developer-defined filter. It can only narrow the built-in results, and it must not
     * change the game state. It is for presentation only: to forbid a trade use
     * {@link Shop.validateTrade}.
     */
    predicate?: (product: ShopProduct) => boolean;
}

/** An entry of the shop's effective catalog. */
export interface ShopCatalogEntry {
    readonly id: ItemId;
    /** The stock target of the item in this shop. */
    readonly target: number;
    /** `true` when the item is in the explicit `products` catalog. */
    readonly explicit: boolean;
}

/** A trade to validate with {@link Shop.validateTrade}. */
export interface ShopTrade {
    /** `"buy"`: the customer buys from the shop; `"sell"`: the customer sells to the shop. */
    readonly type: "buy" | "sell";
    readonly shopId: ShopId;
    readonly customerId: OwnerId;
    /** The traded items and quantities. */
    readonly items: Readonly<Record<string, number>>;
    /** The total price of the trade. */
    readonly total: number;
}

/** Options of {@link Shop.restock}. */
export interface RestockOptions {
    /**
     * A random number generator returning numbers in `[0, 1)`, used to choose which item to buy
     * next. Pass a seeded generator for deterministic results.
     * @default Math.random
     */
    random?: () => number;
}

/** The outcome of a restock. */
export type RestockResult = InventoryResult & {
    /** Units bought, by item ID. */
    purchased: Record<string, number>;
    /** Money spent. */
    spent: number;
};

/**
 * The contract of a shop. Extend `ShopBaseModel` instead of implementing it from scratch: stock
 * and money always come from the `inventory` namespace (the shop ID is the owner ID).
 */
export interface Shop {
    /** The stable identifier: also the owner ID of the shop's inventory. */
    readonly id: ShopId;
    /** The display name. */
    readonly name: string;
    /**
     * The general commercial percentage, from 0 to 100.
     * @default 20
     */
    interest: number;
    /** The explicit catalog: item ID → target quantity. Static during play. */
    readonly products: Readonly<Record<string, number>>;
    /** The money the shop starts with in a new game. */
    readonly initialMoney?: number;
    /** The items the shop starts with in a new game. */
    readonly initialItems?: Readonly<Record<string, number>>;
    /** Items with at least one of these categories are added to the catalog. */
    includedCategories: readonly string[];
    /** Items with any of these categories are removed from the catalog (exclusions win). */
    excludedCategories: readonly string[];
    /** Category → commercial percentage; the highest matching one replaces `interest`. */
    categoryInterests: Readonly<Record<string, number>>;
    /** Category → target quantity for items not in `products`; the highest matching one wins. */
    categoryTargets: Readonly<Record<string, number>>;
    /** The current money of the shop. */
    readonly money: number;
    getItems(filter?: ShopProductFilter): ShopProduct[];
    getBuyPrice(itemId: ItemId, quantity?: number): number | undefined;
    getSellPrice(itemId: ItemId, quantity?: number): number | undefined;
    canBuy(customerId: OwnerId, itemId: ItemId, quantity?: number): InventoryResult;
    canSell(customerId: OwnerId, itemId: ItemId, quantity?: number): InventoryResult;
    canBuyItems(customerId: OwnerId, items: ItemQuantities): InventoryResult;
    canSellItems(customerId: OwnerId, items: ItemQuantities): InventoryResult;
    buy(customerId: OwnerId, itemId: ItemId, quantity?: number): InventoryResult;
    sell(customerId: OwnerId, itemId: ItemId, quantity?: number): InventoryResult;
    buyItems(customerId: OwnerId, items: ItemQuantities): InventoryResult;
    sellItems(customerId: OwnerId, items: ItemQuantities): InventoryResult;
    getMissingItems(): { id: ItemId; missing: number }[];
    getEffectiveCatalog(): ShopCatalogEntry[];
    isEligible(itemId: ItemId): boolean;
    getInterest(itemId: ItemId): number;
    getTarget(itemId: ItemId): number;
    restock(options?: RestockOptions): RestockResult;
    /**
     * Optional custom eligibility rule, checked by preflights and by committed trades (single and
     * batch) after every built-in rule. Return a failure (see `failure`) to reject the trade.
     */
    validateTrade?(trade: ShopTrade): InventoryResult | undefined;
}
