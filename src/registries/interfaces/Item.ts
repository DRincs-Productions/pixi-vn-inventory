import type { ItemId } from "../InventoryIds";

/**
 * The contract of an item definition. Plain objects, custom classes and subclasses of
 * `ItemBaseModel` can all be registered with `RegisteredItems.add`.
 *
 * | Property | Default | Mutable during play |
 * | --- | --- | --- |
 * | `id` | required | no |
 * | `name` | required | no |
 * | `value` | required | yes |
 * | `unique` | `false` | no |
 * | `tradable` | `true` | no |
 * | `maxStack` | unset (no limit) | no |
 * | `unlocked` | `true` | yes |
 * | `categories` | `[]` | yes |
 *
 * Changes to the mutable properties are saved with the game, rewound when the player goes back
 * and reset when a new game starts.
 *
 * @example
 * ```ts
 * RegisteredItems.add({ id: "apple", name: "Apple", value: 10, categories: ["food"] });
 * ```
 */
export interface Item {
    /** The stable identifier, used everywhere to refer to the item. */
    readonly id: ItemId;
    /** The display name. */
    readonly name: string;
    /** The reference economic value: finite and non-negative. It is not a shop price. */
    value: number;
    /**
     * At most one unit can exist in the whole game (characters and shops included).
     * @default false
     */
    readonly unique?: boolean;
    /**
     * When `false` the item cannot be bought, sold or restocked by shops. Ordinary transfers are
     * still allowed.
     * @default true
     */
    readonly tradable?: boolean;
    /**
     * The maximum total quantity of this item in **one** inventory. Unset means no limit.
     */
    readonly maxStack?: number;
    /**
     * When `false` the item is hidden from ordinary listings and cannot be traded or restocked.
     * Owned units are kept.
     * @default true
     */
    unlocked?: boolean;
    /**
     * Category aliases (tags) of the item, such as `["weapons", "steel"]`. Assign a new array to
     * change them: the returned array is read-only.
     * @default []
     */
    categories?: readonly string[];
}

/**
 * The resolved properties of a registered item, with every default applied.
 */
export interface ItemProperties {
    readonly id: ItemId;
    readonly name: string;
    readonly value: number;
    readonly unique: boolean;
    readonly tradable: boolean;
    readonly maxStack: number | undefined;
    readonly unlocked: boolean;
    readonly categories: readonly string[];
}
