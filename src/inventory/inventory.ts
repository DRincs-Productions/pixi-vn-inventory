import {
    defineInventory,
    failure,
    type InitialInventory,
    type InventoryResult,
    type Item,
    type ItemFilter,
    type ItemId,
    type ItemQuantities,
    type OwnerId,
    RegisteredItems,
    RegisteredShops,
    type RestockOptions,
    type RestockResult,
    registeredInventories,
    type ShopId,
    SUCCESS,
} from "@drincs/pixi-vn-inventory/registries";
import {
    addOnChange,
    checkAmount,
    checkItem,
    checkOwner,
    checkQuantity,
    dryRun,
    firstFailure,
    inTransaction,
    mutate,
    readAllEntries,
    readEntry,
    removeOnChange,
    totalQuantity,
    transaction,
    writeEmpty,
    writeMoney,
    writeQuantity,
} from "./engine";
import { getRestorePolicy, type RestorePolicy, setRestorePolicy } from "./persistence";
import { type InventoryIssue, validateOwner, validateState } from "./validate";

/**
 * Options of the reads that list or count items.
 */
export interface VisibilityOptions {
    /**
     * Include locked items (`unlocked: false`). Ordinary listings, snapshots and statistics hide
     * them; reads by item ID (`getQuantity`, `hasItem`, `findOwners`, `getTotalQuantity`) always
     * see them.
     * @default false
     */
    includeLocked?: boolean;
}

/**
 * Filter of {@link inventory.getItems}. Every set field must match.
 */
export interface InventoryItemFilter<T extends Item = Item>
    extends Omit<ItemFilter<T>, "predicate">,
        VisibilityOptions {
    /** A custom condition with access to the definition (and its custom properties). */
    predicate?: (item: T, quantity: number) => boolean;
}

/** An item owned by someone. */
export interface OwnedItem<T extends Item = Item> {
    readonly id: ItemId;
    readonly quantity: number;
    /** The registered definition. */
    readonly item: T;
}

/** A detached copy of one inventory. Changing it does not change the game. */
export interface InventorySnapshot {
    money: number;
    items: Record<string, number>;
}

function isVisible(itemId: string, options?: VisibilityOptions): boolean {
    if (options?.includeLocked) return true;
    return RegisteredItems.getProperties(itemId)?.unlocked ?? false;
}

function snapshotOf(ownerId: string, options?: VisibilityOptions): InventorySnapshot {
    const entry = readEntry(ownerId);
    const items: Record<string, number> = {};
    for (const [itemId, quantity] of Object.entries(entry.items)) {
        if (isVisible(itemId, options)) items[itemId] = quantity;
    }
    return { money: entry.money, items };
}

function entriesOf(record: ItemQuantities): [string, unknown][] {
    if (typeof record !== "object" || record === null) return [];
    return Object.entries(record);
}

function checkRecord(record: ItemQuantities): InventoryResult {
    if (typeof record !== "object" || record === null || Array.isArray(record)) {
        return failure("invalid_quantity", "Batch operations need an object of item quantities.");
    }
    for (const [itemId, quantity] of entriesOf(record)) {
        const result = firstFailure(
            () => checkItem(itemId),
            () => checkQuantity(quantity),
        );
        if (!result.success) return result;
    }
    return SUCCESS;
}

// ── Operations (shared by mutations and preflight checks) ─────────────────────

function opAddItem(ownerId: string, itemId: string, quantity: number): InventoryResult {
    const check = firstFailure(
        () => checkOwner(ownerId),
        () => checkItem(itemId),
        () => checkQuantity(quantity),
    );
    if (!check.success) return check;
    if (quantity === 0) return SUCCESS;
    const previous = readEntry(ownerId).items[itemId] ?? 0;
    return writeQuantity(ownerId, itemId, previous + quantity);
}

function opRemoveItem(ownerId: string, itemId: string, quantity: number): InventoryResult {
    const check = firstFailure(
        () => checkOwner(ownerId),
        () => checkItem(itemId),
        () => checkQuantity(quantity),
    );
    if (!check.success) return check;
    if (quantity === 0) return SUCCESS;
    const previous = readEntry(ownerId).items[itemId] ?? 0;
    if (previous < quantity) {
        return failure(
            "insufficient_quantity",
            `"${ownerId}" has ${previous} "${itemId}", ${quantity} needed.`,
            { ownerId, itemId, available: previous, required: quantity },
        );
    }
    return writeQuantity(ownerId, itemId, previous - quantity);
}

function opTransferItem(
    fromId: string,
    toId: string,
    itemId: string,
    quantity: number,
): InventoryResult {
    const check = firstFailure(
        () => checkOwner(fromId),
        () => checkOwner(toId),
        () =>
            fromId === toId
                ? failure("same_owner", "Cannot transfer to the same owner.", { ownerId: fromId })
                : SUCCESS,
    );
    if (!check.success) return check;
    const removed = opRemoveItem(fromId, itemId, quantity);
    if (!removed.success) return removed;
    return opAddItem(toId, itemId, quantity);
}

function opBatch(
    record: ItemQuantities,
    operation: (itemId: string, quantity: number) => InventoryResult,
): InventoryResult {
    const check = checkRecord(record);
    if (!check.success) return check;
    for (const [itemId, quantity] of entriesOf(record)) {
        const result = operation(itemId, quantity as number);
        if (!result.success) return result;
    }
    return SUCCESS;
}

function opSetQuantity(ownerId: string, itemId: string, quantity: number): InventoryResult {
    const check = firstFailure(
        () => checkOwner(ownerId),
        () => checkItem(itemId),
        () => checkQuantity(quantity),
    );
    if (!check.success) return check;
    return writeQuantity(ownerId, itemId, quantity);
}

function opAddMoney(ownerId: string, amount: number): InventoryResult {
    const check = firstFailure(
        () => checkOwner(ownerId),
        () => checkAmount(amount),
    );
    if (!check.success) return check;
    if (amount === 0) return SUCCESS;
    return writeMoney(ownerId, readEntry(ownerId).money + amount);
}

function opRemoveMoney(ownerId: string, amount: number): InventoryResult {
    const check = firstFailure(
        () => checkOwner(ownerId),
        () => checkAmount(amount),
    );
    if (!check.success) return check;
    const money = readEntry(ownerId).money;
    if (money < amount) {
        return failure("insufficient_money", `"${ownerId}" has ${money} money, ${amount} needed.`, {
            ownerId,
            available: money,
            required: amount,
        });
    }
    if (amount === 0) return SUCCESS;
    return writeMoney(ownerId, money - amount);
}

function opTransferMoney(fromId: string, toId: string, amount: number): InventoryResult {
    const check = firstFailure(
        () => checkOwner(fromId),
        () => checkOwner(toId),
        () =>
            fromId === toId
                ? failure("same_owner", "Cannot transfer to the same owner.", { ownerId: fromId })
                : SUCCESS,
    );
    if (!check.success) return check;
    const removed = opRemoveMoney(fromId, amount);
    if (!removed.success) return removed;
    return opAddMoney(toId, amount);
}

function opClear(ownerId: string, part: "all" | "items" | "money"): InventoryResult {
    const check = checkOwner(ownerId);
    if (!check.success) return check;
    if (part === "all") return writeEmpty(ownerId);
    if (part === "money") return writeMoney(ownerId, 0);
    const entry = readEntry(ownerId);
    for (const itemId of Object.keys(entry.items)) {
        const result = writeQuantity(ownerId, itemId, 0);
        if (!result.success) return result;
    }
    return SUCCESS;
}

function opTransferAll(fromId: string, toId: string): InventoryResult {
    const entry = readEntry(fromId);
    const items = { ...entry.items };
    const money = entry.money;
    return firstFailure(
        () => opTransferItems(fromId, toId, items),
        () => opTransferMoney(fromId, toId, money),
    );
}

function opTransferItems(fromId: string, toId: string, record: ItemQuantities): InventoryResult {
    return opBatch(record, (itemId, quantity) => opTransferItem(fromId, toId, itemId, quantity));
}

/**
 * The inventory system: money and items of every character and shop, kept in one global state
 * keyed by owner ID. Owners are registered Pixi'VN characters and registered shops.
 *
 * - Reads never create state: an unused owner reads as its initial inventory
 *   ({@link inventory.define}, or the initial values of a shop), empty by default.
 * - Mutations validate everything first and return an {@link InventoryResult}: a failure leaves
 *   the state unchanged.
 * - Groups of operations can be committed atomically with {@link inventory.transaction}.
 * - The state is saved with the game, rewound when the player goes back and reset on a new game.
 *
 * Money is an integer amount of one currency. Locked items are hidden from listings, snapshots
 * and statistics unless `includeLocked` is set; reads by item ID always see them.
 *
 * @example
 * ```ts
 * import { inventory } from "@drincs/pixi-vn-inventory";
 *
 * inventory.addMoney("mc", 100);
 * inventory.addItem("mc", "apple", 3);
 * inventory.transferItem("mc", "alice", "apple");
 * inventory.getQuantity("mc", "apple"); // 2
 * ```
 */
export const inventory = {
    // ── Definition ───────────────────────────────────────────────────────────
    /**
     * Define the money, items and equipment a character starts with. Call it at initialization, after
     * registering the items. It does not change the running game: a character
     * reads as its initial inventory until its inventory changes for the first time in a game,
     * then the initial inventory is not applied again until a new game. Characters without one
     * start empty; defining the same character again replaces it.
     *
     * An `equipped` item that is not in `items` is not equipped, and a warning is logged.
     *
     * Shops use `initialMoney` and `initialItems` instead.
     * @throws {InventoryError} When the owner is a shop, an item is not registered,
     * a quantity or the money is not valid, or an item limit is exceeded.
     * @example
     * ```ts
     * inventory.define("mc", {
     *     money: 20,
     *     items: { apple: 1, sword: 1 },
     *     equipped: ["sword"],
     * });
     * ```
     */
    define(ownerId: OwnerId, initial: InitialInventory): void {
        defineInventory(ownerId, initial);
    },

    // ── Inventory reads ──────────────────────────────────────────────────────
    /**
     * A detached snapshot of an owner's inventory (locked items hidden unless `includeLocked`).
     */
    get(ownerId: OwnerId, options?: VisibilityOptions): InventorySnapshot {
        return snapshotOf(ownerId, options);
    },
    /** Detached snapshots of every non-empty inventory, by owner ID. */
    getAll(options?: VisibilityOptions): Record<string, InventorySnapshot> {
        const result: Record<string, InventorySnapshot> = {};
        for (const ownerId of Object.keys(readAllEntries())) {
            result[ownerId] = snapshotOf(ownerId, options);
        }
        return result;
    },
    /** Whether the owner has any money or item (hidden items included). */
    exists(ownerId: OwnerId): boolean {
        return ownerId in readAllEntries();
    },
    /** Whether the owner has no money and no (visible, unless `includeLocked`) item. */
    isEmpty(ownerId: OwnerId, options?: VisibilityOptions): boolean {
        const snapshot = snapshotOf(ownerId, options);
        return snapshot.money === 0 && Object.keys(snapshot.items).length === 0;
    },
    /** The IDs of every owner with a non-empty inventory. */
    getOwners(): OwnerId[] {
        return Object.keys(readAllEntries()) as OwnerId[];
    },

    // ── Item reads ───────────────────────────────────────────────────────────
    /**
     * The items of an owner, optionally filtered. Each item appears once, whatever the number of
     * matching categories.
     * @example
     * ```ts
     * inventory.getItems("mc", { categories: ["weapons", "armor"] });
     * inventory.getItems("mc", { categories: ["weapons", "steel"], categoryMatch: "all" });
     * inventory.getItems<MyItem>("mc", { tradable: true, predicate: (item) => item.weight < 5 });
     * ```
     */
    getItems<T extends Item = Item>(
        ownerId: OwnerId,
        filter?: InventoryItemFilter<T>,
    ): OwnedItem<T>[] {
        const result: OwnedItem<T>[] = [];
        for (const [itemId, quantity] of Object.entries(readEntry(ownerId).items)) {
            if (!isVisible(itemId, filter)) continue;
            const item = RegisteredItems.get<T>(itemId);
            if (!item) continue;
            if (filter) {
                const { predicate, includeLocked: _, ...itemFilter } = filter;
                if (!RegisteredItems.matches(itemId, itemFilter as ItemFilter)) continue;
                if (predicate && !predicate(item, quantity)) continue;
            }
            result.push({ id: itemId as ItemId, quantity, item });
        }
        return result;
    },
    /** The quantity of an item owned (locked items included). */
    getQuantity(ownerId: OwnerId, itemId: ItemId): number {
        return readEntry(ownerId).items[itemId] ?? 0;
    },
    /** Whether the owner has at least `quantity` units of an item. */
    hasItem(ownerId: OwnerId, itemId: ItemId, quantity = 1): boolean {
        return (readEntry(ownerId).items[itemId] ?? 0) >= quantity;
    },
    /** Whether the owner has at least the given quantity of every item. */
    hasItems(ownerId: OwnerId, items: ItemQuantities): boolean {
        const owned = readEntry(ownerId).items;
        return entriesOf(items).every(
            ([itemId, quantity]) => (owned[itemId] ?? 0) >= (quantity as number),
        );
    },

    // ── Item mutations ───────────────────────────────────────────────────────
    /** Add units of an item. */
    addItem(ownerId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return mutate(() => opAddItem(ownerId, itemId, quantity));
    },
    /** Add several items at once: all or nothing. */
    addItems(ownerId: OwnerId, items: ItemQuantities): InventoryResult {
        return mutate(() => opBatch(items, (id, q) => opAddItem(ownerId, id, q)));
    },
    /** Remove units of an item. Fails when the owner has fewer units. */
    removeItem(ownerId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return mutate(() => opRemoveItem(ownerId, itemId, quantity));
    },
    /** Remove several items at once: all or nothing. */
    removeItems(ownerId: OwnerId, items: ItemQuantities): InventoryResult {
        return mutate(() => opBatch(items, (id, q) => opRemoveItem(ownerId, id, q)));
    },
    /** Set the exact quantity of an item (0 removes it). */
    setQuantity(ownerId: OwnerId, itemId: ItemId, quantity: number): InventoryResult {
        return mutate(() => opSetQuantity(ownerId, itemId, quantity));
    },
    /** Set the exact quantity of several items at once: all or nothing. */
    setQuantities(ownerId: OwnerId, items: ItemQuantities): InventoryResult {
        return mutate(() => opBatch(items, (id, q) => opSetQuantity(ownerId, id, q)));
    },
    /**
     * Move units of an item between owners. Non-tradable and locked items can be transferred.
     */
    transferItem(fromId: OwnerId, toId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return mutate(() => opTransferItem(fromId, toId, itemId, quantity));
    },
    /** Move several items between owners at once: all or nothing. */
    transferItems(fromId: OwnerId, toId: OwnerId, items: ItemQuantities): InventoryResult {
        return mutate(() => opTransferItems(fromId, toId, items));
    },
    /** Remove every item of an owner (locked ones included). Money is kept. */
    clearItems(ownerId: OwnerId): InventoryResult {
        return mutate(() => opClear(ownerId, "items"));
    },

    // ── Money ────────────────────────────────────────────────────────────────
    /** The money of an owner. */
    getMoney(ownerId: OwnerId): number {
        return readEntry(ownerId).money;
    },
    /** Whether the owner has at least `amount` money. */
    hasMoney(ownerId: OwnerId, amount: number): boolean {
        return readEntry(ownerId).money >= amount;
    },
    /** Add money (a non-negative integer). */
    addMoney(ownerId: OwnerId, amount: number): InventoryResult {
        return mutate(() => opAddMoney(ownerId, amount));
    },
    /** Remove money. Fails when the owner has less; money never goes below zero. */
    removeMoney(ownerId: OwnerId, amount: number): InventoryResult {
        return mutate(() => opRemoveMoney(ownerId, amount));
    },
    /** Set the exact money of an owner. */
    setMoney(ownerId: OwnerId, amount: number): InventoryResult {
        return mutate(() =>
            firstFailure(
                () => checkOwner(ownerId),
                () => checkAmount(amount),
                () => writeMoney(ownerId, amount),
            ),
        );
    },
    /** Move money between owners. */
    transferMoney(fromId: OwnerId, toId: OwnerId, amount: number): InventoryResult {
        return mutate(() => opTransferMoney(fromId, toId, amount));
    },
    /** Set the money of an owner to zero. Items are kept. */
    clearMoney(ownerId: OwnerId): InventoryResult {
        return mutate(() => opClear(ownerId, "money"));
    },

    // ── Preflight ────────────────────────────────────────────────────────────
    /** Check, without changing anything, whether {@link inventory.addItem} would succeed. */
    canAddItem(ownerId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return dryRun(() => opAddItem(ownerId, itemId, quantity));
    },
    /** Check whether {@link inventory.addItems} would succeed. */
    canAddItems(ownerId: OwnerId, items: ItemQuantities): InventoryResult {
        return dryRun(() => opBatch(items, (id, q) => opAddItem(ownerId, id, q)));
    },
    /** Check whether {@link inventory.removeItem} would succeed. */
    canRemoveItem(ownerId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return dryRun(() => opRemoveItem(ownerId, itemId, quantity));
    },
    /** Check whether {@link inventory.removeItems} would succeed. */
    canRemoveItems(ownerId: OwnerId, items: ItemQuantities): InventoryResult {
        return dryRun(() => opBatch(items, (id, q) => opRemoveItem(ownerId, id, q)));
    },
    /** Check whether {@link inventory.transferItem} would succeed. */
    canTransferItem(fromId: OwnerId, toId: OwnerId, itemId: ItemId, quantity = 1): InventoryResult {
        return dryRun(() => opTransferItem(fromId, toId, itemId, quantity));
    },
    /** Check whether {@link inventory.transferItems} would succeed. */
    canTransferItems(fromId: OwnerId, toId: OwnerId, items: ItemQuantities): InventoryResult {
        return dryRun(() => opTransferItems(fromId, toId, items));
    },
    /**
     * How many more units of an item the owner can receive, considering `maxStack` and
     * uniqueness. `Infinity` when there is no limit; `0` for invalid owners or items.
     */
    getAvailableCapacity(ownerId: OwnerId, itemId: ItemId): number {
        if (!checkOwner(ownerId).success) return 0;
        const props = RegisteredItems.getProperties(itemId);
        if (!props) return 0;
        const owned = readEntry(ownerId).items[itemId] ?? 0;
        let capacity = Number.POSITIVE_INFINITY;
        if (props.maxStack !== undefined) capacity = Math.max(0, props.maxStack - owned);
        if (props.unique) capacity = Math.min(capacity, totalQuantity(itemId) > 0 ? 0 : 1);
        if (capacity === Number.POSITIVE_INFINITY) {
            capacity = Number.MAX_SAFE_INTEGER - owned;
            return capacity === Number.MAX_SAFE_INTEGER ? Number.POSITIVE_INFINITY : capacity;
        }
        return capacity;
    },

    // ── Queries and statistics ───────────────────────────────────────────────
    /** The owners that have at least `quantity` units of an item. */
    findOwners(itemId: ItemId, quantity = 1): OwnerId[] {
        return Object.entries(readAllEntries())
            .filter(([, entry]) => (entry.items[itemId] ?? 0) >= quantity)
            .map(([ownerId]) => ownerId as OwnerId);
    },
    /** The total units of an item in the whole game. */
    getTotalQuantity(itemId: ItemId): number {
        return totalQuantity(itemId);
    },
    /** The total money in the whole game. */
    getTotalMoney(): number {
        return Object.values(readAllEntries()).reduce((sum, entry) => sum + entry.money, 0);
    },
    /** The number of units an owner has (sum of quantities). */
    getItemCount(ownerId: OwnerId, options?: VisibilityOptions): number {
        return Object.values(snapshotOf(ownerId, options).items).reduce((a, b) => a + b, 0);
    },
    /** The number of different items an owner has. */
    getDistinctItemCount(ownerId: OwnerId, options?: VisibilityOptions): number {
        return Object.keys(snapshotOf(ownerId, options).items).length;
    },
    /** The current reference value (`item.value`) of everything an owner has. */
    getTotalValue(ownerId: OwnerId, options?: VisibilityOptions): number {
        return Object.entries(snapshotOf(ownerId, options).items).reduce(
            (sum, [itemId, quantity]) =>
                sum + (RegisteredItems.getProperties(itemId)?.value ?? 0) * quantity,
            0,
        );
    },
    /** Money plus {@link inventory.getTotalValue}. */
    getNetWorth(ownerId: OwnerId, options?: VisibilityOptions): number {
        return readEntry(ownerId).money + inventory.getTotalValue(ownerId, options);
    },

    // ── Transactions ─────────────────────────────────────────────────────────
    /**
     * Run several inventory operations atomically. Inside the callback every operation sees the
     * staged changes and uses the usual validation. Everything is committed only if every
     * operation succeeds: a failed operation (even if its result is ignored), a returned failure
     * or an exception rolls back all the changes. Change events are sent once, after the commit.
     *
     * - The callback must be synchronous: returning a promise rolls back and fails with
     *   `async_transaction`.
     * - A nested `transaction` joins the outer one: they commit or roll back together.
     * - An exception is re-thrown after the rollback.
     * - Atomicity covers the inventory state only, not other side effects of the callback.
     * @example
     * ```ts
     * const result = inventory.transaction(() => {
     *     inventory.removeItem("mc", "iron", 3);
     *     inventory.removeItem("mc", "wood", 2);
     *     inventory.removeMoney("mc", 50);
     *     inventory.addItem("mc", "sword");
     * });
     * if (!result.success) console.warn(result.message);
     * ```
     */
    transaction(callback: () => unknown): InventoryResult {
        return transaction(callback);
    },
    /**
     * Check, without changing anything, whether {@link inventory.transaction} with the same
     * callback would succeed. The callback runs against a throwaway copy of the state.
     */
    canTransaction(callback: () => unknown): InventoryResult {
        return dryRun(callback);
    },
    /** Whether a transaction is running. */
    inTransaction(): boolean {
        return inTransaction();
    },

    // ── Management ───────────────────────────────────────────────────────────
    /** Remove all money and items of an owner. Its initial inventory is not applied again. */
    clear(ownerId: OwnerId): InventoryResult {
        return mutate(() => opClear(ownerId, "all"));
    },
    /** Remove all money and items of every owner, shops included. */
    clearAll(): InventoryResult {
        return mutate(() => {
            const ownerIds = new Set([
                ...Object.keys(readAllEntries()),
                ...RegisteredShops.keys(),
                ...registeredInventories.keys(),
            ]);
            for (const ownerId of ownerIds) {
                const result = writeEmpty(ownerId);
                if (!result.success) return result;
            }
            return SUCCESS;
        });
    },
    /** Move all money and items of an owner to another one: all or nothing. */
    transferAll(fromId: OwnerId, toId: OwnerId): InventoryResult {
        return mutate(() => opTransferAll(fromId, toId));
    },
    /**
     * Check an owner's inventory against the current definitions (unknown owner/items, unique
     * items owned twice, maxStack exceeded). Nothing is changed or deleted.
     * @returns The problems found; empty when the inventory is valid.
     */
    validate(ownerId: OwnerId): InventoryIssue[] {
        return validateOwner(ownerId, readAllEntries());
    },
    /** Check every inventory, initial inventory and registered shop. See {@link inventory.validate}. */
    validateAll(): InventoryIssue[] {
        const issues = validateState(readAllEntries());
        for (const ownerId of registeredInventories.keys()) {
            const check = checkOwner(ownerId);
            if (!check.success) issues.push(check);
        }
        return issues;
    },

    // ── Shops ────────────────────────────────────────────────────────────────
    /**
     * Run the restock of a shop (its own, possibly overridden, `restock` method).
     */
    restockShop(shopId: ShopId, options?: RestockOptions): RestockResult {
        const shop = RegisteredShops.get(shopId);
        if (!shop) {
            return {
                ...failure("unknown_shop", `Shop "${shopId}" is not registered.`, { shopId }),
                purchased: {},
                spent: 0,
            };
        }
        return runRestock(shopId, () => shop.restock(options));
    },
    /**
     * Restock every registered shop, in registration order, each with its own `restock` method.
     * A shop that fails (or throws) does not stop the others.
     * @returns The result of each shop, by shop ID.
     */
    restockAllShops(options?: RestockOptions): Record<string, RestockResult> {
        const results: Record<string, RestockResult> = {};
        for (const shop of RegisteredShops.values()) {
            results[shop.id] = runRestock(shop.id, () => shop.restock(options));
        }
        return results;
    },

    // ── Events ───────────────────────────────────────────────────────────────
    /**
     * Register a handler called after every committed change, restore and new game, with the
     * list of changes. It never sees intermediate transaction states.
     * @returns A function that removes the handler.
     * @example
     * ```ts
     * const remove = inventory.addOnChange(({ reason, changes }) => {
     *     for (const change of changes) {
     *         if (change.type === "money") console.log(change.ownerId, change.current);
     *     }
     * });
     * ```
     */
    addOnChange,
    /** Remove a handler registered with {@link inventory.addOnChange}. */
    removeOnChange,

    /**
     * What happens when a restored save breaks the current definitions. See {@link RestorePolicy}.
     * @default "strict"
     */
    get restorePolicy(): RestorePolicy {
        return getRestorePolicy();
    },
    set restorePolicy(value: RestorePolicy) {
        setRestorePolicy(value);
    },
};

function runRestock(shopId: string, run: () => RestockResult): RestockResult {
    try {
        return run();
    } catch (error) {
        return {
            ...failure(
                "exception",
                `The restock of shop "${shopId}" threw: ${error instanceof Error ? error.message : String(error)}`,
                { shopId },
            ),
            purchased: {},
            spent: 0,
        };
    }
}

export type { InventoryIssue, RestorePolicy };
