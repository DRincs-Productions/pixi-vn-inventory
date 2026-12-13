import { InventoryError } from "./errors";
import type { ItemId } from "./InventoryIds";
import type { Item, ItemProperties } from "./interfaces/Item";
import { bindMutableProperties, freezeList, freezeStaticProperties } from "./mutable";
import {
    validateBoolean,
    validateCategories,
    validateId,
    validateItemValue,
    validateMaxStack,
} from "./validation";

/**
 * Filter of item definitions. Every set field must match.
 */
export interface ItemFilter<T extends Item = Item> {
    tradable?: boolean;
    unique?: boolean;
    unlocked?: boolean;
    /** One or more category aliases. */
    categories?: string | readonly string[];
    /**
     * `"any"`: the item has at least one of the categories; `"all"`: it has every one.
     * @default "any"
     */
    categoryMatch?: "any" | "all";
    /** A custom condition, with access to the definition and its custom properties. */
    predicate?: (item: T) => boolean;
}

interface StaticItemProperties {
    readonly unique: boolean;
    readonly tradable: boolean;
    readonly maxStack: number | undefined;
}

/**
 * All registered items by ID.
 * @internal
 */
export const registeredItems = new Map<string, Item>();
const staticProperties = new Map<string, StaticItemProperties>();

/** @internal */
export function matchesCategories(
    itemCategories: readonly string[],
    categories: string | readonly string[] | undefined,
    mode: "any" | "all" = "any",
): boolean {
    if (categories === undefined) return true;
    const wanted = typeof categories === "string" ? [categories] : categories;
    if (wanted.length === 0) return true;
    return mode === "all"
        ? wanted.every((category) => itemCategories.includes(category))
        : wanted.some((category) => itemCategories.includes(category));
}

namespace RegisteredItems {
    /**
     * Register one or more item definitions. Plain objects, custom classes and `ItemBaseModel`
     * subclasses keep their identity, methods and custom properties. Registration does not give
     * the item to anyone.
     *
     * Plain data properties `value`, `unlocked` and `categories` become persistent (saved with the
     * game, rewound on go-back, reset on a new game) and validated; `id`, `name`, `unique`,
     * `tradable` and `maxStack` become read-only.
     * @throws {InventoryError} When a definition is invalid or another definition already uses
     * its ID. Registering the same object twice is allowed.
     * @example
     * ```ts
     * RegisteredItems.add([
     *     { id: "apple", name: "Apple", value: 10, categories: ["food"] },
     *     new ItemBaseModel("sword", { name: "Sword", value: 120, unique: true }),
     * ]);
     * ```
     */
    export function add(...items: (Item | Item[])[]): void {
        for (const item of items) {
            if (Array.isArray(item)) {
                add(...item);
                continue;
            }
            register(item);
        }
    }

    function register(item: Item) {
        if (typeof item !== "object" || item === null) {
            throw new InventoryError("invalid_definition", "An item must be an object.");
        }
        const id = validateId(item.id, "item");
        const existing = registeredItems.get(id);
        if (existing === item) return;
        if (existing) {
            throw new InventoryError(
                "duplicate_id",
                `Another item is already registered with id "${id}".`,
                { itemId: id },
            );
        }
        if (typeof item.name !== "string") {
            throw new InventoryError(
                "invalid_definition",
                `The name of item "${id}" must be a string.`,
                { itemId: id },
            );
        }
        validateItemValue(item.value, id);
        const unique =
            item.unique === undefined ? false : validateBoolean(item.unique, "unique", id);
        const tradable =
            item.tradable === undefined ? true : validateBoolean(item.tradable, "tradable", id);
        const maxStack = validateMaxStack(item.maxStack, id);
        if (item.unlocked !== undefined) validateBoolean(item.unlocked, "unlocked", id);
        validateCategories(item.categories, "categories", id);

        bindMutableProperties(item, "items", id, {
            value: { validate: (value) => validateItemValue(value, id), fallback: 0 },
            unlocked: {
                validate: (value) => validateBoolean(value, "unlocked", id),
                fallback: true,
            },
            categories: {
                validate: (value) => validateCategories(value, "categories", id),
                fallback: [],
                output: (value) => freezeList(value as string[]),
            },
        });
        freezeStaticProperties(item, ["id", "name", "unique", "tradable", "maxStack"]);
        staticProperties.set(id, Object.freeze({ unique, tradable, maxStack }));
        registeredItems.set(id, item);
    }

    /**
     * Get a registered item by ID.
     * @returns The item, or `undefined` when it is not registered.
     * @example
     * ```ts
     * const sword = RegisteredItems.get<MyItem>("sword");
     * ```
     */
    export function get<T extends Item = Item>(id: ItemId | string): T | undefined {
        return registeredItems.get(id) as T | undefined;
    }

    /** Check whether an item is registered. */
    export function has(id: string): boolean {
        return registeredItems.has(id);
    }

    /** @returns The IDs of all registered items. */
    export function keys(): ItemId[] {
        return Array.from(registeredItems.keys()) as ItemId[];
    }

    /**
     * List registered definitions, locked ones included, optionally filtered.
     * @example
     * ```ts
     * const weapons = RegisteredItems.values({ categories: "weapons" });
     * const steelWeapons = RegisteredItems.values({ categories: ["weapons", "steel"], categoryMatch: "all" });
     * ```
     */
    export function values<T extends Item = Item>(filter?: ItemFilter<T>): T[] {
        const result: T[] = [];
        for (const item of registeredItems.values()) {
            if (!filter || matches(item.id, filter as ItemFilter)) result.push(item as T);
        }
        return result;
    }

    /**
     * Check whether a registered item matches a filter.
     */
    export function matches(id: string, filter: ItemFilter): boolean {
        const props = getProperties(id);
        if (!props) return false;
        if (filter.tradable !== undefined && props.tradable !== filter.tradable) return false;
        if (filter.unique !== undefined && props.unique !== filter.unique) return false;
        if (filter.unlocked !== undefined && props.unlocked !== filter.unlocked) return false;
        if (!matchesCategories(props.categories, filter.categories, filter.categoryMatch)) {
            return false;
        }
        if (filter.predicate && !filter.predicate(registeredItems.get(id) as Item)) return false;
        return true;
    }

    /**
     * Get the resolved properties of a registered item, with every default applied. Mutable
     * properties are read from the definition, so they reflect the current game.
     */
    export function getProperties(id: string): ItemProperties | undefined {
        const item = registeredItems.get(id);
        const fixed = staticProperties.get(id);
        if (!item || !fixed) return undefined;
        return {
            id: item.id,
            name: item.name,
            value: item.value,
            unique: fixed.unique,
            tradable: fixed.tradable,
            maxStack: fixed.maxStack,
            unlocked: item.unlocked ?? true,
            categories: item.categories ?? [],
        };
    }

    /**
     * Remove all registered items. Used by the Vite plugin between hot reloads and by tests.
     */
    export function clear(): void {
        registeredItems.clear();
        staticProperties.clear();
    }
}
export default RegisteredItems;
