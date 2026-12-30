import { RegisteredCharacters } from "@drincs/pixi-vn/characters";
import {
    failure,
    type InventoryEntry,
    type InventoryFailure,
    type InventoryResult,
    inventoryState,
    RegisteredItems,
    RegisteredShops,
    registeredInventories,
    SUCCESS,
    validation,
} from "@drincs/pixi-vn-inventory/registries";
import { logger } from "../utils/logger";

/** One committed change, as reported to {@link InventoryChangeHandler}s. */
export type InventoryChange =
    | {
          type: "items";
          ownerId: string;
          itemId: string;
          previous: number;
          current: number;
      }
    | { type: "money"; ownerId: string; previous: number; current: number }
    | { type: "equipment"; ownerId: string; itemId: string; equipped: boolean }
    | { type: "created"; ownerId: string }
    | { type: "removed"; ownerId: string };

/**
 * A notification sent after the inventory state changed.
 *
 * - `"commit"`: an operation or a transaction was committed.
 * - `"restore"`: a save or a history step was restored.
 * - `"clear"`: a new game started (`Game.clear`).
 */
export interface InventoryChangeEvent {
    reason: "commit" | "restore" | "clear";
    changes: InventoryChange[];
}

export type InventoryChangeHandler = (event: InventoryChangeEvent) => void;

const EMPTY_ENTRY: InventoryEntry = Object.freeze({
    money: 0,
    items: Object.freeze({}) as Record<string, number>,
}) as InventoryEntry;

interface Draft {
    owners: Record<string, InventoryEntry>;
    initialized: Set<string>;
    touched: Set<string>;
}

let draft: Draft | undefined;
let transactionFailure: InventoryFailure | undefined;
let transactionDepth = 0;
const handlers: InventoryChangeHandler[] = [];

// ── Owners ────────────────────────────────────────────────────────────────────

/** The initial inventory of an owner not yet initialized in this game. */
function initialEntry(ownerId: string): InventoryEntry {
    const shop = RegisteredShops.get(ownerId);
    if (!shop) {
        // A definition applies only once its character is registered.
        const initial = RegisteredCharacters.has(ownerId) && registeredInventories.get(ownerId);
        return initial || EMPTY_ENTRY;
    }
    const items: Record<string, number> = {};
    for (const [itemId, quantity] of Object.entries(shop.initialItems ?? {})) {
        if (quantity > 0) items[itemId] = quantity;
    }
    return { money: shop.initialMoney ?? 0, items };
}

/**
 * The effective entries of a state: stored owners plus the shops and characters not yet
 * initialized (which read as their initial inventory). Empty entries are left out.
 */
export function effectiveEntries(
    owners: Readonly<Record<string, InventoryEntry>>,
    initialized: { has(id: string): boolean },
): Record<string, InventoryEntry> {
    const result: Record<string, InventoryEntry> = { ...owners };
    for (const ownerId of [...RegisteredShops.keys(), ...registeredInventories.keys()]) {
        if (result[ownerId] || initialized.has(ownerId)) continue;
        const entry = initialEntry(ownerId);
        if (!isEmptyEntry(entry)) result[ownerId] = entry;
    }
    return result;
}

export function isEmptyEntry(entry: InventoryEntry): boolean {
    return entry.money === 0 && Object.keys(entry.items).length === 0;
}

function currentOwners(): Readonly<Record<string, InventoryEntry>> {
    return draft ? draft.owners : inventoryState.owners;
}

function isInitialized(ownerId: string): boolean {
    return draft
        ? draft.initialized.has(ownerId)
        : inventoryState.initializedOwners.includes(ownerId);
}

/** The current (staged, when inside a transaction) inventory of an owner. Never mutate it. */
export function readEntry(ownerId: string): InventoryEntry {
    const stored = currentOwners()[ownerId];
    if (stored) return stored;
    return isInitialized(ownerId) ? EMPTY_ENTRY : initialEntry(ownerId);
}

/** All current effective entries. */
export function readAllEntries(): Record<string, InventoryEntry> {
    return effectiveEntries(currentOwners(), {
        has: (id) => isInitialized(id),
    });
}

/** The total quantity of an item in the current state, across every owner. */
export function totalQuantity(itemId: string): number {
    let total = 0;
    for (const entry of Object.values(readAllEntries())) total += entry.items[itemId] ?? 0;
    return total;
}

// ── Validation ────────────────────────────────────────────────────────────────

export function checkOwner(ownerId: unknown): InventoryResult {
    if (!validation.isNonEmptyString(ownerId)) {
        return failure("invalid_id", "The owner id must be a non-empty string.", {
            ownerId: String(ownerId),
        });
    }
    const isCharacter = RegisteredCharacters.has(ownerId);
    const isShop = RegisteredShops.has(ownerId);
    if (isCharacter && isShop) {
        return failure(
            "owner_collision",
            `"${ownerId}" is registered both as a character and as a shop.`,
            { ownerId },
        );
    }
    if (!isCharacter && !isShop) {
        return failure(
            "unknown_owner",
            `"${ownerId}" is neither a registered character nor a registered shop.`,
            { ownerId },
        );
    }
    return SUCCESS;
}

export function checkItem(itemId: unknown): InventoryResult {
    if (!validation.isNonEmptyString(itemId)) {
        return failure("invalid_id", "The item id must be a non-empty string.", {
            itemId: String(itemId),
        });
    }
    if (!RegisteredItems.has(itemId)) {
        return failure("unknown_item", `Item "${itemId}" is not registered.`, { itemId });
    }
    return SUCCESS;
}

export function checkQuantity(quantity: unknown): InventoryResult {
    if (!validation.isCount(quantity)) {
        return failure("invalid_quantity", "A quantity must be a non-negative safe integer.", {
            quantity: String(quantity),
        });
    }
    return SUCCESS;
}

export function checkAmount(amount: unknown): InventoryResult {
    if (!validation.isCount(amount)) {
        return failure(
            "invalid_amount",
            "An amount of money must be a non-negative safe integer.",
            { amount: String(amount) },
        );
    }
    return SUCCESS;
}

/** Run checks in order and return the first failure. */
export function firstFailure(...checks: (() => InventoryResult)[]): InventoryResult {
    for (const check of checks) {
        const result = check();
        if (!result.success) return result;
    }
    return SUCCESS;
}

/**
 * Check the item limits for a quantity change of one owner. Only increases are checked, so that a
 * state already broken (e.g. after a game update lowered a maxStack) can still be repaired.
 */
export function checkLimits(
    ownerId: string,
    itemId: string,
    previous: number,
    next: number,
): InventoryResult {
    if (next <= previous) return SUCCESS;
    if (next > Number.MAX_SAFE_INTEGER) {
        return failure("overflow", `The quantity of "${itemId}" would overflow.`, {
            ownerId,
            itemId,
        });
    }
    const props = RegisteredItems.getProperties(itemId);
    if (!props) return checkItem(itemId);
    if (props.maxStack !== undefined && next > props.maxStack) {
        return failure(
            "max_stack_exceeded",
            `"${ownerId}" can hold at most ${props.maxStack} "${itemId}".`,
            { ownerId, itemId, maxStack: props.maxStack, quantity: next },
        );
    }
    if (props.unique) {
        const total = totalQuantity(itemId) - previous + next;
        if (total > 1) {
            return failure(
                "unique_violation",
                `"${itemId}" is unique: only one unit can exist in the game.`,
                { ownerId, itemId },
            );
        }
    }
    return SUCCESS;
}

// ── Writes (only inside `mutate`) ─────────────────────────────────────────────

function requireDraft(): Draft {
    if (!draft) throw new Error("[Pixi'VN Inventory] write outside of a transaction");
    return draft;
}

function writeEntry(ownerId: string, { money, items, equipped }: InventoryEntry) {
    const current = requireDraft();
    // An item that left the inventory is not equipped any more.
    const kept = equipped?.filter((itemId) => items[itemId]) ?? [];
    current.owners[ownerId] = { money, items, ...(kept.length > 0 && { equipped: kept }) };
    current.touched.add(ownerId);
    current.initialized.add(ownerId);
}

/** Set the quantity of an item, after checking the limits. */
export function writeQuantity(ownerId: string, itemId: string, quantity: number): InventoryResult {
    const entry = readEntry(ownerId);
    const previous = entry.items[itemId] ?? 0;
    const limits = checkLimits(ownerId, itemId, previous, quantity);
    if (!limits.success) return limits;
    if (previous === quantity) return SUCCESS;
    const items = { ...entry.items };
    if (quantity === 0) delete items[itemId];
    else items[itemId] = quantity;
    writeEntry(ownerId, { ...entry, items });
    return SUCCESS;
}

/** Set the money of an owner. */
export function writeMoney(ownerId: string, amount: number): InventoryResult {
    if (amount > Number.MAX_SAFE_INTEGER) {
        return failure("overflow", `The money of "${ownerId}" would overflow.`, { ownerId });
    }
    const entry = readEntry(ownerId);
    if (entry.money === amount) return SUCCESS;
    writeEntry(ownerId, { ...entry, money: amount });
    return SUCCESS;
}

/** Replace the equipped items of an owner (already validated). */
export function writeEquipped(ownerId: string, equipped: string[]): void {
    writeEntry(ownerId, { ...readEntry(ownerId), equipped });
}

/** Empty an inventory (money and items) and mark the owner as initialized. */
export function writeEmpty(ownerId: string): InventoryResult {
    const entry = readEntry(ownerId);
    const hasInitial = RegisteredShops.has(ownerId) || registeredInventories.has(ownerId);
    if (isEmptyEntry(entry) && (!hasInitial || isInitialized(ownerId))) return SUCCESS;
    writeEntry(ownerId, { money: 0, items: {} });
    return SUCCESS;
}

// ── Transactions ──────────────────────────────────────────────────────────────

export function inTransaction(): boolean {
    return transactionDepth > 0;
}

function newDraft(): Draft {
    return {
        owners: { ...inventoryState.owners },
        initialized: new Set(inventoryState.initializedOwners),
        touched: new Set(),
    };
}

/**
 * Run an operation against the staged state. Outside a transaction it is committed on success;
 * inside one, a failure aborts the whole transaction.
 */
export function mutate(operation: () => InventoryResult): InventoryResult {
    if (inTransaction()) {
        if (transactionFailure) return abortedResult();
        const result = operation();
        if (!result.success) transactionFailure = result;
        return result;
    }
    draft = newDraft();
    try {
        const result = operation();
        if (result.success) commitDraft(draft);
        return result;
    } finally {
        draft = undefined;
    }
}

/**
 * Run a callback like a transaction against a throwaway copy of the current (staged) state, then
 * discard every change: used by the preflight checks. It never changes the state, never sends
 * events and never changes the status of a running transaction. Exceptions become failures.
 */
export function dryRun(callback: () => unknown): InventoryResult {
    if (transactionFailure) return abortedResult();
    const saved = draft;
    const savedDepth = transactionDepth;
    draft = saved
        ? {
              owners: { ...saved.owners },
              initialized: new Set(saved.initialized),
              touched: new Set(saved.touched),
          }
        : newDraft();
    transactionDepth = savedDepth + 1;
    try {
        const result = runCallback(callback);
        return transactionFailure ?? result;
    } catch (error) {
        return failure(
            "exception",
            `The check threw: ${error instanceof Error ? error.message : String(error)}`,
        );
    } finally {
        draft = saved;
        transactionFailure = undefined;
        transactionDepth = savedDepth;
    }
}

function abortedResult(): InventoryResult {
    return failure(
        "transaction_aborted",
        `The transaction was already aborted: ${transactionFailure?.message ?? ""}`,
        { cause: transactionFailure?.code },
    );
}

/** See `inventory.transaction`. */
export function transaction(callback: () => unknown): InventoryResult {
    if (inTransaction()) {
        // Nested transactions join the outer one: they commit or roll back together.
        if (transactionFailure) return abortedResult();
        const result = runCallback(callback);
        if (!result.success && !transactionFailure) transactionFailure = result;
        return result;
    }
    draft = newDraft();
    transactionFailure = undefined;
    transactionDepth = 1;
    try {
        const result = runCallback(callback);
        const finalResult = transactionFailure ?? result;
        if (finalResult.success) commitDraft(draft);
        return finalResult;
    } finally {
        draft = undefined;
        transactionFailure = undefined;
        transactionDepth = 0;
    }
}

function runCallback(callback: () => unknown): InventoryResult {
    let value: unknown;
    try {
        value = callback();
    } catch (error) {
        const result = failure(
            "exception",
            `The transaction callback threw: ${error instanceof Error ? error.message : String(error)}`,
        );
        transactionFailure ??= result;
        throw error;
    }
    if (value && typeof (value as PromiseLike<unknown>).then === "function") {
        const result = failure(
            "async_transaction",
            "Transaction callbacks must be synchronous: the changes were rolled back.",
        );
        transactionFailure ??= result;
        return result;
    }
    if (
        value &&
        typeof value === "object" &&
        (value as InventoryResult).success === false &&
        typeof (value as InventoryFailure).code === "string"
    ) {
        transactionFailure ??= value as InventoryFailure;
        return value as InventoryFailure;
    }
    return transactionFailure ?? SUCCESS;
}

function commitDraft(staged: Draft) {
    if (staged.touched.size === 0) return;
    const before = readCommittedEntries();
    const owners = { ...staged.owners };
    // Empty inventories are pruned; owners stay marked as initialized.
    for (const ownerId of staged.touched) {
        const entry = owners[ownerId];
        if (entry && isEmptyEntry(entry)) delete owners[ownerId];
    }
    inventoryState.commit(owners, Array.from(staged.initialized));
    const after = readCommittedEntries();
    const changes = diffEntries(before, after, staged.touched);
    if (changes.length > 0) emit({ reason: "commit", changes });
}

export function readCommittedEntries(): Record<string, InventoryEntry> {
    const initialized = new Set(inventoryState.initializedOwners);
    return effectiveEntries(inventoryState.owners, initialized);
}

/** The changes between two sets of effective entries. */
export function diffEntries(
    before: Record<string, InventoryEntry>,
    after: Record<string, InventoryEntry>,
    only?: Set<string>,
): InventoryChange[] {
    const changes: InventoryChange[] = [];
    const ownerIds = only ?? new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const ownerId of ownerIds) {
        const previous = before[ownerId];
        const current = after[ownerId];
        if (!previous && current) changes.push({ type: "created", ownerId });
        const previousEntry = previous ?? EMPTY_ENTRY;
        const currentEntry = current ?? EMPTY_ENTRY;
        if (previousEntry.money !== currentEntry.money) {
            changes.push({
                type: "money",
                ownerId,
                previous: previousEntry.money,
                current: currentEntry.money,
            });
        }
        const itemIds = new Set([
            ...Object.keys(previousEntry.items),
            ...Object.keys(currentEntry.items),
        ]);
        for (const itemId of itemIds) {
            const a = previousEntry.items[itemId] ?? 0;
            const b = currentEntry.items[itemId] ?? 0;
            if (a !== b) changes.push({ type: "items", ownerId, itemId, previous: a, current: b });
        }
        const equipmentIds = new Set([
            ...(previousEntry.equipped ?? []),
            ...(currentEntry.equipped ?? []),
        ]);
        for (const itemId of equipmentIds) {
            const equipped = currentEntry.equipped?.includes(itemId) ?? false;
            if (equipped !== (previousEntry.equipped?.includes(itemId) ?? false)) {
                changes.push({ type: "equipment", ownerId, itemId, equipped });
            }
        }
        if (previous && !current) changes.push({ type: "removed", ownerId });
    }
    return changes;
}

// ── Events ────────────────────────────────────────────────────────────────────

export function emit(event: InventoryChangeEvent) {
    for (const handler of handlers.slice()) {
        try {
            handler(event);
        } catch (error) {
            logger.error("An inventory change handler threw", error);
        }
    }
}

export function addOnChange(handler: InventoryChangeHandler): () => void {
    handlers.push(handler);
    return () => removeOnChange(handler);
}

export function removeOnChange(handler: InventoryChangeHandler): void {
    const index = handlers.lastIndexOf(handler);
    if (index >= 0) handlers.splice(index, 1);
}
