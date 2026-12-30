import { RegisteredCharacters } from "@drincs/pixi-vn/characters";
import { InventoryError } from "./errors";
import { registeredInventories } from "./initialInventories";
import type { ShopId } from "./InventoryIds";
import type { Shop } from "./interfaces/Shop";
import { bindMutableProperties, freezeList, freezeRecord, freezeStaticProperties } from "./mutable";
import RegisteredItems from "./RegisteredItems";
import {
    isCount,
    validateCategories,
    validateCountRecord,
    validateId,
    validatePercentage,
    validateRecord,
} from "./validation";

/**
 * All registered shops by ID.
 * @internal
 */
export const registeredShops = new Map<string, Shop>();

/** The default general commercial percentage of a shop. */
export const DEFAULT_SHOP_INTEREST = 20;

/** @internal */
export function shopMutableSpecs(id: string) {
    return {
        interest: {
            validate: (value: unknown) => validatePercentage(value, "interest", id),
            fallback: DEFAULT_SHOP_INTEREST,
        },
        includedCategories: {
            validate: (value: unknown) => validateCategories(value, "includedCategories", id),
            fallback: [] as string[],
            output: (value: unknown) => freezeList(value as string[]),
        },
        excludedCategories: {
            validate: (value: unknown) => validateCategories(value, "excludedCategories", id),
            fallback: [] as string[],
            output: (value: unknown) => freezeList(value as string[]),
        },
        categoryInterests: {
            validate: (value: unknown) =>
                validateRecord(value, "categoryInterests", id, (entry, key) =>
                    validatePercentage(entry, `categoryInterests.${key}`, id),
                ),
            fallback: {} as Record<string, number>,
            output: (value: unknown) => freezeRecord(value as Record<string, number>),
        },
        categoryTargets: {
            validate: (value: unknown) => validateCountRecord(value, "categoryTargets", id),
            fallback: {} as Record<string, number>,
            output: (value: unknown) => freezeRecord(value as Record<string, number>),
        },
    };
}

/** @internal */
export function validateItemIds(record: Record<string, number>, property: string, ownerId: string) {
    for (const itemId of Object.keys(record)) {
        if (!RegisteredItems.has(itemId)) {
            throw new InventoryError(
                "unknown_item",
                `"${property}" of "${ownerId}" refers to item "${itemId}", which is not registered. Register items first.`,
                { ownerId, itemId, property },
            );
        }
    }
}

/** Whether an owner other than `ownerId` starts the game with an item. */
function findOtherInitialOwner(ownerId: string, itemId: string): string | undefined {
    for (const [id, shop] of registeredShops) {
        if (id !== ownerId && (shop.initialItems?.[itemId] ?? 0) > 0) return id;
    }
    for (const [id, entry] of registeredInventories) {
        if (id !== ownerId && (entry.items[itemId] ?? 0) > 0) return id;
    }
    return undefined;
}

/**
 * Check the item limits of the initial items of a shop or a character.
 * @internal
 */
export function validateInitialItems(ownerId: string, initialItems: Record<string, number>) {
    for (const [itemId, quantity] of Object.entries(initialItems)) {
        const props = RegisteredItems.getProperties(itemId);
        if (!props) continue;
        if (props.maxStack !== undefined && quantity > props.maxStack) {
            throw new InventoryError(
                "max_stack_exceeded",
                `"${ownerId}" starts with ${quantity} "${itemId}", more than its maxStack (${props.maxStack}).`,
                { ownerId, itemId, quantity },
            );
        }
        if (props.unique && quantity > 0) {
            const otherOwnerId = findOtherInitialOwner(ownerId, itemId);
            if (quantity > 1 || otherOwnerId) {
                throw new InventoryError(
                    "unique_violation",
                    `The unique item "${itemId}" is in the initial items of more than one unit.`,
                    { ownerId, itemId, otherOwnerId },
                );
            }
        }
    }
}

namespace RegisteredShops {
    /**
     * Register one or more shops. Items in their catalogs and initial items must be registered
     * first. Registration does not apply the initial money and items: a shop reads as its initial
     * configuration until its inventory changes for the first time in a game.
     *
     * Plain data properties `interest`, `includedCategories`, `excludedCategories`,
     * `categoryInterests` and `categoryTargets` become persistent and validated; `id`, `name`,
     * `products`, `initialMoney` and `initialItems` become read-only.
     * @throws {InventoryError} When a shop is invalid, its ID is already used by another shop or by
     * a registered character, or an item it refers to is not registered.
     * @example
     * ```ts
     * const market = new ShopBaseModel("market", {
     *     name: "Supermarket",
     *     initialMoney: 1000,
     *     products: { apple: 100 },
     *     initialItems: { apple: 20 },
     * });
     * RegisteredShops.add(market);
     * ```
     */
    export function add(...shops: (Shop | Shop[])[]): void {
        for (const shop of shops) {
            if (Array.isArray(shop)) {
                add(...shop);
                continue;
            }
            register(shop);
        }
    }

    function register(shop: Shop) {
        if (typeof shop !== "object" || shop === null) {
            throw new InventoryError("invalid_definition", "A shop must be an object.");
        }
        const id = validateId(shop.id, "shop");
        const existing = registeredShops.get(id);
        if (existing === shop) return;
        if (existing) {
            throw new InventoryError(
                "duplicate_id",
                `Another shop is already registered with id "${id}".`,
                { shopId: id },
            );
        }
        if (RegisteredCharacters.has(id) || registeredInventories.has(id)) {
            throw new InventoryError(
                "owner_collision",
                `The shop id "${id}" is already used by a registered character.`,
                { shopId: id },
            );
        }
        if (typeof shop.name !== "string") {
            throw new InventoryError(
                "invalid_definition",
                `The name of shop "${id}" must be a string.`,
                { shopId: id },
            );
        }
        const products = validateCountRecord(shop.products, "products", id);
        const initialItems = validateCountRecord(shop.initialItems, "initialItems", id);
        if (shop.initialMoney !== undefined && !isCount(shop.initialMoney)) {
            throw new InventoryError(
                "invalid_definition",
                `The initialMoney of shop "${id}" must be a non-negative safe integer.`,
                { shopId: id },
            );
        }
        validateItemIds(products, "products", id);
        validateItemIds(initialItems, "initialItems", id);
        validateInitialItems(id, initialItems);
        const specs = shopMutableSpecs(id);
        for (const [property, spec] of Object.entries(specs)) {
            const value = (shop as unknown as Record<string, unknown>)[property];
            if (value !== undefined) spec.validate(value);
        }
        bindMutableProperties(shop, "shops", id, specs);
        // The explicit catalog and the initial configuration are static during play.
        if (shop.products) Object.freeze(shop.products);
        if (shop.initialItems) Object.freeze(shop.initialItems);
        freezeStaticProperties(shop, ["id", "name", "products", "initialMoney", "initialItems"]);
        registeredShops.set(id, shop);
    }

    /**
     * Get a registered shop by ID.
     * @returns The shop, or `undefined` when it is not registered.
     */
    export function get<T extends Shop = Shop>(id: ShopId | string): T | undefined {
        return registeredShops.get(id) as T | undefined;
    }

    /** Check whether a shop is registered. */
    export function has(id: string): boolean {
        return registeredShops.has(id);
    }

    /** @returns The IDs of all registered shops. */
    export function keys(): ShopId[] {
        return Array.from(registeredShops.keys()) as ShopId[];
    }

    /** @returns All registered shops. */
    export function values<T extends Shop = Shop>(): T[] {
        return Array.from(registeredShops.values()) as T[];
    }

    /**
     * Remove all registered shops. Used by the Vite plugin between hot reloads and by tests.
     */
    export function clear(): void {
        registeredShops.clear();
    }
}
export default RegisteredShops;
