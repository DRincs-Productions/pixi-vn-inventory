import {
    describeItem,
    describeShop,
    failure,
    getInventoryGameInfo,
    InventoryError,
    type InventoryGameInfo,
    type InventoryResult,
    type ItemInfo,
    type ItemQuantities,
    RegisteredItems,
    RegisteredShops,
    type RestockResult,
    type ShopInfo,
    SUCCESS,
} from "@drincs/pixi-vn-inventory/registries";
import { diffEntries, type InventoryChange, type InventoryChangeEvent } from "./inventory/engine";
import { equipment } from "./inventory/equipment";
import { type InventorySnapshot, inventory } from "./inventory/inventory";
import { createSeededRandom } from "./utils/random";

/** Live, serializable information about a shop. */
export interface ShopTestingInfo extends ShopInfo {
    money: number;
    /** All the shop's stock, locked items included. */
    stock: Record<string, number>;
    /** The products listed by `shop.getItems({ includeOutOfStock: true })`. */
    listing: {
        id: string;
        quantity: number;
        target: number;
        buyPrice: number;
        sellPrice: number;
        interest: number;
    }[];
}

/** A serializable snapshot of the whole inventory system, hidden stock included. */
export interface InventoryTestingState {
    /** Money and items by owner (locked items included). */
    owners: Record<string, InventorySnapshot>;
    /** The equipped item IDs by character, for the characters that have any. */
    equipment: Record<string, string[]>;
    /** Every registered item with its current properties. */
    items: ItemInfo[];
    /** Every registered shop with its current settings, stock and prices. */
    shops: ShopTestingInfo[];
}

/**
 * The object attached to `window` by {@link testing}.enable. Every action goes through the public
 * APIs (`inventory`, item and shop properties, shop methods), so the usual validation applies;
 * actions never throw for invalid input: they return an `InventoryResult`.
 */
export interface InventoryTestingAPI {
    /** The `inventory` namespace, for any operation not covered below. */
    readonly inventory: typeof inventory;
    /** The `equipment` namespace. */
    readonly equipment: typeof equipment;
    readonly RegisteredItems: typeof RegisteredItems;
    readonly RegisteredShops: typeof RegisteredShops;
    /** A serializable snapshot of owners, equipment, items and shops (hidden stock included). */
    getState(): InventoryTestingState;
    /** Static and current definition information (no stock). */
    getGameInfo(): InventoryGameInfo;
    getItem(itemId: string): ItemInfo | undefined;
    getShop(shopId: string): ShopTestingInfo | undefined;
    /** Change `value`, `unlocked` or `categories` of an item through its setter. */
    setItemProperty(
        itemId: string,
        property: "value" | "unlocked" | "categories",
        value: unknown,
    ): InventoryResult;
    /** Change `interest`, `includedCategories`, `excludedCategories`, `categoryInterests` or `categoryTargets` of a shop. */
    setShopProperty(
        shopId: string,
        property:
            | "interest"
            | "includedCategories"
            | "excludedCategories"
            | "categoryInterests"
            | "categoryTargets",
        value: unknown,
    ): InventoryResult;
    buy(shopId: string, customerId: string, itemId: string, quantity?: number): InventoryResult;
    sell(shopId: string, customerId: string, itemId: string, quantity?: number): InventoryResult;
    buyItems(shopId: string, customerId: string, items: ItemQuantities): InventoryResult;
    sellItems(shopId: string, customerId: string, items: ItemQuantities): InventoryResult;
    canBuy(shopId: string, customerId: string, itemId: string, quantity?: number): InventoryResult;
    canSell(shopId: string, customerId: string, itemId: string, quantity?: number): InventoryResult;
    /** Restock a shop; pass a seed for a deterministic choice of items. */
    restock(shopId: string, seed?: number): RestockResult;
    /** Restock every shop; pass a seed for a deterministic choice of items. */
    restockAll(seed?: number): Record<string, RestockResult>;
    /** The changes between two `getState().owners` snapshots. */
    diff(
        before: Record<string, InventorySnapshot>,
        after: Record<string, InventorySnapshot>,
    ): InventoryChange[];
    /** The change events received since `enable()` (or the last `clearEvents()`). */
    readonly events: InventoryChangeEvent[];
    clearEvents(): void;
}

function attempt(run: () => void): InventoryResult {
    try {
        run();
        return SUCCESS;
    } catch (error) {
        if (error instanceof InventoryError) return error.toResult();
        return failure("exception", error instanceof Error ? error.message : String(error));
    }
}

function shopInfo(shopId: string): ShopTestingInfo | undefined {
    const info = describeShop(shopId);
    const shop = RegisteredShops.get(shopId);
    if (!info || !shop) return undefined;
    return {
        ...info,
        money: inventory.getMoney(shopId),
        stock: inventory.get(shopId, { includeLocked: true }).items,
        listing: shop.getItems({ includeOutOfStock: true }).map((product) => ({
            id: product.id,
            quantity: product.quantity,
            target: product.target,
            buyPrice: product.buyPrice,
            sellPrice: product.sellPrice,
            interest: product.interest,
        })),
    };
}

function withShop<T>(
    shopId: string,
    run: (shop: NonNullable<ReturnType<typeof RegisteredShops.get>>) => T,
    fallback: (result: InventoryResult) => T,
): T {
    const shop = RegisteredShops.get(shopId);
    if (!shop)
        return fallback(failure("unknown_shop", `Shop "${shopId}" is not registered.`, { shopId }));
    return run(shop);
}

function createTesting() {
    let active: { key: string; api: InventoryTestingAPI; remove: () => void } | undefined;

    function createApi(): { api: InventoryTestingAPI; remove: () => void } {
        const events: InventoryChangeEvent[] = [];
        const remove = inventory.addOnChange((event) => {
            events.push(JSON.parse(JSON.stringify(event)));
        });
        const api: InventoryTestingAPI = {
            inventory,
            equipment,
            RegisteredItems,
            RegisteredShops,
            getState: () => ({
                owners: inventory.getAll({ includeLocked: true }),
                equipment: Object.fromEntries(
                    inventory
                        .getOwners()
                        .map((id) => [id, equipment.get(id)] as const)
                        .filter(([, ids]) => ids.length > 0),
                ),
                items: getInventoryGameInfo().items,
                shops: RegisteredShops.keys()
                    .map((id) => shopInfo(id))
                    .filter((info): info is ShopTestingInfo => info !== undefined),
            }),
            getGameInfo: () => getInventoryGameInfo(),
            getItem: (itemId) => describeItem(itemId),
            getShop: (shopId) => shopInfo(shopId),
            setItemProperty(itemId, property, value) {
                const item = RegisteredItems.get(itemId);
                if (!item)
                    return failure("unknown_item", `Item "${itemId}" is not registered.`, {
                        itemId,
                    });
                return attempt(() => {
                    (item as unknown as Record<string, unknown>)[property] = value;
                });
            },
            setShopProperty(shopId, property, value) {
                return withShop(
                    shopId,
                    (shop) =>
                        attempt(() => {
                            (shop as unknown as Record<string, unknown>)[property] = value;
                        }),
                    (result) => result,
                );
            },
            buy: (shopId, customerId, itemId, quantity) =>
                withShop(
                    shopId,
                    (shop) => shop.buy(customerId, itemId, quantity),
                    (r) => r,
                ),
            sell: (shopId, customerId, itemId, quantity) =>
                withShop(
                    shopId,
                    (shop) => shop.sell(customerId, itemId, quantity),
                    (r) => r,
                ),
            buyItems: (shopId, customerId, items) =>
                withShop(
                    shopId,
                    (shop) => shop.buyItems(customerId, items),
                    (r) => r,
                ),
            sellItems: (shopId, customerId, items) =>
                withShop(
                    shopId,
                    (shop) => shop.sellItems(customerId, items),
                    (r) => r,
                ),
            canBuy: (shopId, customerId, itemId, quantity) =>
                withShop(
                    shopId,
                    (shop) => shop.canBuy(customerId, itemId, quantity),
                    (r) => r,
                ),
            canSell: (shopId, customerId, itemId, quantity) =>
                withShop(
                    shopId,
                    (shop) => shop.canSell(customerId, itemId, quantity),
                    (r) => r,
                ),
            restock: (shopId, seed) =>
                inventory.restockShop(
                    shopId,
                    seed === undefined ? undefined : { random: createSeededRandom(seed) },
                ),
            restockAll: (seed) =>
                inventory.restockAllShops(
                    seed === undefined ? undefined : { random: createSeededRandom(seed) },
                ),
            diff: (before, after) => diffEntries(before, after),
            events,
            clearEvents() {
                events.length = 0;
            },
        };
        return { api, remove };
    }

    /** Detach the API from `window` and stop recording events. */
    function disable() {
        if (active) {
            active.remove();
            if (typeof window !== "undefined") {
                const target = window as unknown as Record<string, unknown>;
                if (target[active.key] === active.api) delete target[active.key];
            }
        }
        active = undefined;
    }

    /**
     * Create the testing API and attach it to `window[windowKey]` (default `"inventory"`).
     * `vitePluginInventory` does it automatically while its dev server runs. Never enable it in
     * production builds.
     */
    function enable(options?: { windowKey?: string }): InventoryTestingAPI {
        disable();
        const { api, remove } = createApi();
        const key = options?.windowKey ?? "inventory";
        if (typeof window !== "undefined") {
            (window as unknown as Record<string, unknown>)[key] = api;
        }
        active = { key, api, remove };
        return api;
    }

    return {
        enable,
        disable,
        /** Whether the testing API is enabled. */
        isEnabled: () => active !== undefined,
    };
}

/**
 * Opt-in testing bridge for AI agents and browser scripts: inspect inventories, definitions and
 * shops, and drive inventory and shop operations, through `window.inventory`. It works together
 * with Pixi'VN's `window.pixiVN` bridge (`Game.testing`), which drives narration and saves.
 */
export const testing = createTesting();
