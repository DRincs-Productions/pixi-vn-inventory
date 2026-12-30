import {
    freezeList,
    type Item,
    type ItemId,
    ItemStoredClass,
    validation,
} from "@drincs/pixi-vn-inventory/registries";

/**
 * The properties of {@link ItemBaseModel}.
 */
export interface ItemBaseModelProps {
    /** The display name. */
    name: string;
    /** The initial reference value: finite and non-negative. */
    value: number;
    /** @default false */
    unique?: boolean;
    /** @default true */
    tradable?: boolean;
    /** Maximum quantity in one inventory. Unset means no limit. */
    maxStack?: number;
    /** Initial visibility. @default true */
    unlocked?: boolean;
    /** Initial category aliases. @default [] */
    categories?: string[];
    /** Optional display description. */
    description?: string;
    /** Optional icon (URL or asset alias). */
    icon?: string;
    /** Optional image (URL or asset alias). */
    image?: string;
    /** Optional rarity label. It has no built-in gameplay effect. */
    rarity?: string;
    /** Optional weight. It has no built-in gameplay effect. */
    weight?: number;
    /** Optional hint for your UI. It has no built-in gameplay effect. @default true */
    discardable?: boolean;
}

/**
 * The default extensible implementation of {@link Item}. `value`, `unlocked` and `categories` are
 * persistent: their changes are validated, saved with the game, rewound when the player goes back
 * and reset on a new game.
 *
 * Extend it to add your own properties (they are not persisted automatically: use
 * `getStoredProperty`/`setStoredProperty` for mutable ones).
 * @example
 * ```ts
 * import { ItemBaseModel, RegisteredItems } from "@drincs/pixi-vn-inventory";
 *
 * const apple = new ItemBaseModel("apple", { name: "Apple", value: 10, categories: ["food"] });
 * const sword = new ItemBaseModel("sword", {
 *     name: "Sword",
 *     value: 120,
 *     unique: true,
 *     categories: ["weapons", "steel"],
 * });
 * RegisteredItems.add([apple, sword]);
 *
 * sword.unlocked = false; // hidden from listings, cannot be traded
 * sword.addCategory("legendary");
 * ```
 */
export default class ItemBaseModel extends ItemStoredClass implements Item {
    /**
     * @param id The unique, stable identifier of the item.
     * @param props The properties of the item.
     */
    constructor(id: string, props: ItemBaseModelProps) {
        super(id);
        this.name = props.name;
        this.defaultValue = validation.validateItemValue(props.value, id);
        this.unique = props.unique ?? false;
        this.tradable = props.tradable ?? true;
        this.maxStack = validation.validateMaxStack(props.maxStack, id);
        this.defaultUnlocked =
            props.unlocked === undefined
                ? true
                : validation.validateBoolean(props.unlocked, "unlocked", id);
        this.defaultCategories = validation.validateCategories(props.categories, "categories", id);
        this.description = props.description;
        this.icon = props.icon;
        this.image = props.image;
        this.rarity = props.rarity;
        this.weight = props.weight;
        this.discardable = props.discardable ?? true;
    }
    declare readonly id: ItemId;
    readonly name: string;
    readonly unique: boolean;
    readonly tradable: boolean;
    readonly maxStack: number | undefined;
    readonly description?: string;
    readonly icon?: string;
    readonly image?: string;
    readonly rarity?: string;
    readonly weight?: number;
    readonly discardable: boolean;

    /** The value the item has at the start of a new game. */
    readonly defaultValue: number;
    /**
     * The current reference value. Setting `undefined` restores {@link defaultValue}.
     * @throws {InventoryError} When the value is not finite and non-negative.
     */
    get value(): number {
        return this.getStoredProperty<number>("value") ?? this.defaultValue;
    }
    set value(value: number | undefined) {
        this.setStoredProperty(
            "value",
            value === undefined ? undefined : validation.validateItemValue(value, this.id),
        );
    }

    /** The visibility the item has at the start of a new game. */
    readonly defaultUnlocked: boolean;
    /**
     * Whether the item is visible in ordinary listings and can be traded. Setting `undefined`
     * restores {@link defaultUnlocked}.
     */
    get unlocked(): boolean {
        return this.getStoredProperty<boolean>("unlocked") ?? this.defaultUnlocked;
    }
    set unlocked(value: boolean | undefined) {
        this.setStoredProperty(
            "unlocked",
            value === undefined
                ? undefined
                : validation.validateBoolean(value, "unlocked", this.id),
        );
    }

    /** The categories the item has at the start of a new game. */
    readonly defaultCategories: readonly string[];
    /**
     * The category aliases (read-only array). Assign a new array, or use {@link addCategory} and
     * {@link removeCategory}, to change them. Setting `undefined` restores
     * {@link defaultCategories}.
     */
    get categories(): readonly string[] {
        return freezeList(this.getStoredProperty<string[]>("categories") ?? this.defaultCategories);
    }
    set categories(value: readonly string[] | undefined) {
        this.setStoredProperty(
            "categories",
            value === undefined
                ? undefined
                : validation.validateCategories(value, "categories", this.id),
        );
    }
    /** Add one or more category aliases (duplicates are ignored). */
    addCategory(...categories: string[]): void {
        this.categories = [...this.categories, ...categories];
    }
    /** Remove one or more category aliases. */
    removeCategory(...categories: string[]): void {
        this.categories = this.categories.filter((category) => !categories.includes(category));
    }
    /** Check whether the item has a category alias. */
    hasCategory(category: string): boolean {
        return this.categories.includes(category);
    }
}
