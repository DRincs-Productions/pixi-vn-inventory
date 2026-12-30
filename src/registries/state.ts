/**
 * The money and items of one owner. Item quantities are keyed by item ID; zero quantities are
 * never stored.
 */
export interface InventoryEntry {
    money: number;
    items: Record<string, number>;
    /** The equipped item IDs, always present in `items`. Left out when nothing is equipped. */
    equipped?: string[];
}

/**
 * The game state of the inventory system: everything it keeps outside the item and shop
 * definitions. It is saved with the game, rewound when the player goes back and reset when a new
 * game starts.
 */
export interface InventoryGameState {
    /** Money and items by owner ID. Empty inventories are not stored. */
    owners: Record<string, InventoryEntry>;
    /**
     * The owners whose inventory was already changed in this game. Until then a shop or a character
     * reads as its initial inventory.
     */
    initializedOwners: string[];
    /** Changed mutable item properties (`value`, `unlocked`, `categories`) by item ID. */
    items: Record<string, Record<string, unknown>>;
    /** Changed mutable shop properties (interest and category rules) by shop ID. */
    shops: Record<string, Record<string, unknown>>;
}

export type DefinitionKind = "items" | "shops";

function defaultState(): InventoryGameState {
    return { owners: {}, initializedOwners: [], items: {}, shops: {} };
}

/** A deep copy of JSON-like data. */
export function cloneData<T>(data: T): T {
    return data === undefined ? data : (JSON.parse(JSON.stringify(data)) as T);
}

let state: InventoryGameState = defaultState();

/**
 * The live committed state. Used internally by the inventory system: to change it, use the
 * `inventory` namespace and the item/shop properties instead.
 * @internal
 */
export const inventoryState = {
    /** The committed owners. Never mutate the returned object. */
    get owners(): Readonly<Record<string, InventoryEntry>> {
        return state.owners;
    },
    get initializedOwners(): readonly string[] {
        return state.initializedOwners;
    },
    /** Replace the committed owners and initialized owners (already validated). */
    commit(owners: Record<string, InventoryEntry>, initializedOwners: string[]) {
        state = { ...state, owners, initializedOwners };
    },
    getDefinitionProperty<T>(kind: DefinitionKind, id: string, property: string): T | undefined {
        const value = state[kind][id]?.[property];
        return value === undefined ? undefined : cloneData(value as T);
    },
    setDefinitionProperty(kind: DefinitionKind, id: string, property: string, value: unknown) {
        const current = { ...(state[kind][id] ?? {}) };
        if (value === undefined) {
            delete current[property];
        } else {
            current[property] = cloneData(value);
        }
        const next = { ...state[kind] };
        if (Object.keys(current).length === 0) {
            delete next[id];
        } else {
            next[id] = current;
        }
        state = { ...state, [kind]: next };
    },
    /** @returns A detached copy of the whole state, safe to put in a save or a history step. */
    export(): InventoryGameState {
        return cloneData(state);
    },
    /** Replace the whole state with a copy of `data` (already validated). */
    restore(data: InventoryGameState) {
        state = { ...defaultState(), ...cloneData(data) };
    },
    /** Reset to the beginning of a new game. */
    clear() {
        state = defaultState();
    },
};
