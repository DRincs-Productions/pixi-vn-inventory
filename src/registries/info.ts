import type { ItemProperties } from "./interfaces/Item";
import type { Shop, ShopCatalogEntry } from "./interfaces/Shop";
import RegisteredItems from "./RegisteredItems";
import RegisteredShops from "./RegisteredShops";

/** Serializable information about a registered item. */
export interface ItemInfo extends ItemProperties {
    /** Other JSON-serializable properties of the definition (description, icon, custom ones…). */
    metadata: Record<string, unknown>;
}

/** Serializable information about a registered shop and its configuration. */
export interface ShopInfo {
    id: string;
    name: string;
    interest: number;
    products: Record<string, number>;
    initialMoney: number;
    initialItems: Record<string, number>;
    includedCategories: string[];
    excludedCategories: string[];
    categoryInterests: Record<string, number>;
    categoryTargets: Record<string, number>;
    /** The effective catalog with its targets. */
    catalog: ShopCatalogEntry[];
}

/** Information about every registered item and shop. */
export interface InventoryGameInfo {
    items: ItemInfo[];
    shops: ShopInfo[];
}

const ITEM_CONTRACT = new Set([
    "id",
    "name",
    "value",
    "unique",
    "tradable",
    "maxStack",
    "unlocked",
    "categories",
]);

function isSerializable(value: unknown): boolean {
    if (value === null) return true;
    const type = typeof value;
    if (type === "string" || type === "boolean") return true;
    if (type === "number") return Number.isFinite(value);
    if (Array.isArray(value)) return value.every(isSerializable);
    if (type === "object" && Object.getPrototypeOf(value) === Object.prototype) {
        return Object.values(value as object).every(isSerializable);
    }
    return false;
}

/** @returns Serializable information about an item, or `undefined` if not registered. */
export function describeItem(id: string): ItemInfo | undefined {
    const props = RegisteredItems.getProperties(id);
    const item = RegisteredItems.get(id);
    if (!props || !item) return undefined;
    const metadata: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(item)) {
        if (ITEM_CONTRACT.has(key) || value === undefined || !isSerializable(value)) continue;
        metadata[key] = value;
    }
    return { ...props, categories: [...props.categories], metadata };
}

function safeCatalog(shop: Shop): ShopCatalogEntry[] {
    try {
        return typeof shop.getEffectiveCatalog === "function"
            ? shop.getEffectiveCatalog().map((entry) => ({ ...entry }))
            : [];
    } catch {
        return [];
    }
}

/** @returns Serializable information about a shop, or `undefined` if not registered. */
export function describeShop(id: string): ShopInfo | undefined {
    const shop = RegisteredShops.get(id);
    if (!shop) return undefined;
    return {
        id: shop.id,
        name: shop.name,
        interest: shop.interest,
        products: { ...shop.products },
        initialMoney: shop.initialMoney ?? 0,
        initialItems: { ...(shop.initialItems ?? {}) },
        includedCategories: [...shop.includedCategories],
        excludedCategories: [...shop.excludedCategories],
        categoryInterests: { ...shop.categoryInterests },
        categoryTargets: { ...shop.categoryTargets },
        catalog: safeCatalog(shop),
    };
}

/**
 * Serializable information about every registered item and shop: definitions, current mutable
 * properties, configured initial inventories and effective catalogs. It contains no stock or
 * balance: use the `inventory` namespace (or the testing bridge) for the live state.
 */
export function getInventoryGameInfo(): InventoryGameInfo {
    return {
        items: RegisteredItems.keys()
            .map((id) => describeItem(id))
            .filter((info): info is ItemInfo => info !== undefined),
        shops: RegisteredShops.keys()
            .map((id) => describeShop(id))
            .filter((info): info is ShopInfo => info !== undefined),
    };
}
