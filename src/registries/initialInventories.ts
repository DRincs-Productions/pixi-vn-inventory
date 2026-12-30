import type { ItemId } from "./InventoryIds";
import type { ItemQuantities } from "./interfaces/Shop";
import type { InventoryEntry } from "./state";

/** The money and items a character starts a new game with. See `inventory.define`. */
export interface InitialInventory {
    /**
     * A non-negative integer.
     * @default 0
     */
    money?: number;
    /** Quantities by item ID. */
    items?: ItemQuantities;
    /**
     * The items equipped at the start. An item that is not in `items` is not equipped, and a
     * warning is logged.
     */
    equipped?: readonly ItemId[];
}

/**
 * The initial inventories of the characters, by character ID.
 * @internal
 */
export const registeredInventories = new Map<string, InventoryEntry>();
