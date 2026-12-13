import { inventoryState } from "./state";

/**
 * Base class for item classes that implement mutable properties with their own getters and
 * setters. Values written with {@link setStoredProperty} live in the inventory game state, so
 * they are saved with the game, rewound when the player goes back and reset on a new game.
 *
 * `ItemBaseModel` extends it; extend `ItemBaseModel` unless you need a completely different
 * implementation.
 * @example
 * ```ts
 * class Potion extends ItemStoredClass implements Item {
 *     constructor(readonly id: string, readonly name: string, private readonly baseValue: number) {
 *         super(id);
 *     }
 *     get value(): number {
 *         return this.getStoredProperty<number>("value") ?? this.baseValue;
 *     }
 *     set value(value: number) {
 *         if (!Number.isFinite(value) || value < 0) throw new Error("invalid value");
 *         this.setStoredProperty("value", value);
 *     }
 * }
 * ```
 */
export class ItemStoredClass {
    readonly id: string;
    constructor(id: string) {
        this.id = id;
    }
    /** Read a persistent property; `undefined` when it was never changed in this game. */
    protected getStoredProperty<T>(propertyName: string): T | undefined {
        return inventoryState.getDefinitionProperty<T>("items", this.id, propertyName);
    }
    /**
     * Write a persistent property (it must be JSON-serializable). `undefined` restores the
     * initial value. Validate the value before calling it.
     */
    protected setStoredProperty(propertyName: string, value: unknown): void {
        inventoryState.setDefinitionProperty("items", this.id, propertyName, value);
    }
}

/**
 * Base class for shop classes that implement mutable properties with their own getters and
 * setters. See {@link ItemStoredClass}.
 */
export class ShopStoredClass {
    readonly id: string;
    constructor(id: string) {
        this.id = id;
    }
    /** Read a persistent property; `undefined` when it was never changed in this game. */
    protected getStoredProperty<T>(propertyName: string): T | undefined {
        return inventoryState.getDefinitionProperty<T>("shops", this.id, propertyName);
    }
    /**
     * Write a persistent property (it must be JSON-serializable). `undefined` restores the
     * initial value. Validate the value before calling it.
     */
    protected setStoredProperty(propertyName: string, value: unknown): void {
        inventoryState.setDefinitionProperty("shops", this.id, propertyName, value);
    }
}
