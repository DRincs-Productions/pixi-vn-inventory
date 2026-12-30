import {
    failure,
    type InventoryEntry,
    type InventoryFailure,
    type InventoryGameState,
    InventoryError,
    RegisteredItems,
    RegisteredShops,
    shopMutableSpecs,
    validation,
} from "@drincs/pixi-vn-inventory/registries";
import { RegisteredCharacters } from "@drincs/pixi-vn/characters";
import { checkOwner } from "./engine";

/** A problem found by `inventory.validate` / `inventory.validateAll`. */
export type InventoryIssue = InventoryFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Check one owner of a set of effective entries. */
export function validateOwner(
    ownerId: string,
    entries: Record<string, InventoryEntry>,
): InventoryIssue[] {
    const issues: InventoryIssue[] = [];
    const entry = entries[ownerId];
    const owner = checkOwner(ownerId);
    if (!owner.success && entry) issues.push(owner);
    if (!entry) return issues;
    if (!validation.isCount(entry.money)) {
        issues.push(failure("invalid_amount", `"${ownerId}" has invalid money.`, { ownerId }));
    }
    for (const [itemId, quantity] of Object.entries(entry.items)) {
        const props = RegisteredItems.getProperties(itemId);
        if (!props) {
            issues.push(
                failure("unknown_item", `"${ownerId}" owns unregistered item "${itemId}".`, {
                    ownerId,
                    itemId,
                }),
            );
            continue;
        }
        if (!validation.isCount(quantity) || quantity === 0) {
            issues.push(
                failure("invalid_quantity", `"${ownerId}" has an invalid "${itemId}" quantity.`, {
                    ownerId,
                    itemId,
                }),
            );
            continue;
        }
        if (props.maxStack !== undefined && quantity > props.maxStack) {
            issues.push(
                failure(
                    "max_stack_exceeded",
                    `"${ownerId}" has ${quantity} "${itemId}", more than its maxStack (${props.maxStack}).`,
                    { ownerId, itemId, quantity, maxStack: props.maxStack },
                ),
            );
        }
        if (props.unique) {
            const total = Object.values(entries).reduce(
                (sum, other) => sum + (other.items[itemId] ?? 0),
                0,
            );
            if (total > 1) {
                issues.push(
                    failure(
                        "unique_violation",
                        `The unique item "${itemId}" exists ${total} times in the game.`,
                        { ownerId, itemId, total },
                    ),
                );
            }
        }
    }
    return issues;
}

/** Check every owner, plus shop/character ID collisions. */
export function validateState(entries: Record<string, InventoryEntry>): InventoryIssue[] {
    const issues: InventoryIssue[] = [];
    for (const ownerId of Object.keys(entries)) issues.push(...validateOwner(ownerId, entries));
    for (const shopId of RegisteredShops.keys()) {
        if (!entries[shopId] && RegisteredCharacters.has(shopId)) {
            issues.push(
                failure(
                    "owner_collision",
                    `"${shopId}" is registered both as a character and as a shop.`,
                    { ownerId: shopId },
                ),
            );
        }
    }
    return issues;
}

function invalidState(message: string): never {
    throw new InventoryError("invalid_state", `Invalid saved inventory state: ${message}`);
}

/**
 * Check the structure of a saved state and return a normalized copy. Throws when the data is not
 * a valid inventory state at all (whatever the restore policy).
 */
export function parseGameState(data: unknown): InventoryGameState {
    if (!isRecord(data)) invalidState("not an object");
    const owners: InventoryGameState["owners"] = {};
    if (!isRecord(data.owners ?? {})) invalidState("owners is not an object");
    for (const [ownerId, entry] of Object.entries((data.owners ?? {}) as object)) {
        if (!isRecord(entry) || !validation.isCount(entry.money) || !isRecord(entry.items ?? {})) {
            invalidState(`the inventory of "${ownerId}" is malformed`);
        }
        const items: Record<string, number> = {};
        for (const [itemId, quantity] of Object.entries((entry.items ?? {}) as object)) {
            if (!validation.isCount(quantity)) {
                invalidState(`"${ownerId}" has an invalid quantity of "${itemId}"`);
            }
            if (quantity > 0) items[itemId] = quantity;
        }
        const equipped = entry.equipped ?? [];
        if (!Array.isArray(equipped) || !equipped.every(validation.isNonEmptyString)) {
            invalidState(`the equipment of "${ownerId}" is not a list of ids`);
        }
        const owned = [...new Set(equipped as string[])].filter((itemId) => items[itemId]);
        owners[ownerId] = {
            money: entry.money as number,
            items,
            ...(owned.length > 0 && { equipped: owned }),
        };
    }
    // Saves of version 0.1.0 have `initializedShops`.
    const initializedOwners = data.initializedOwners ?? data.initializedShops ?? [];
    if (
        !Array.isArray(initializedOwners) ||
        !initializedOwners.every(validation.isNonEmptyString)
    ) {
        invalidState("initializedOwners is not a list of ids");
    }
    const items = (data.items ?? {}) as Record<string, Record<string, unknown>>;
    const shops = (data.shops ?? {}) as Record<string, Record<string, unknown>>;
    if (!isRecord(items) || !Object.values(items).every(isRecord)) {
        invalidState("items is malformed");
    }
    if (!isRecord(shops) || !Object.values(shops).every(isRecord)) {
        invalidState("shops is malformed");
    }
    return {
        owners,
        initializedOwners: [...new Set(initializedOwners as string[])],
        items,
        shops,
    };
}

/**
 * Check the mutable definition properties of a saved state against the registered definitions.
 * Invalid values are reported; properties of unregistered definitions are ignored (reported).
 */
export function validateDefinitionState(state: InventoryGameState): InventoryIssue[] {
    const issues: InventoryIssue[] = [];
    for (const [itemId, props] of Object.entries(state.items)) {
        if (!RegisteredItems.has(itemId)) {
            issues.push(
                failure("unknown_item", `The save changes unregistered item "${itemId}".`, {
                    itemId,
                }),
            );
            continue;
        }
        const checks: Record<string, (value: unknown) => unknown> = {
            value: (value) => validation.validateItemValue(value, itemId),
            unlocked: (value) => validation.validateBoolean(value, "unlocked", itemId),
            categories: (value) => validation.validateCategories(value, "categories", itemId),
        };
        for (const [property, value] of Object.entries(props)) {
            try {
                checks[property]?.(value);
            } catch (error) {
                if (error instanceof InventoryError) issues.push(error.toResult());
                else throw error;
            }
        }
    }
    for (const [shopId, props] of Object.entries(state.shops)) {
        if (!RegisteredShops.has(shopId)) {
            issues.push(
                failure("unknown_shop", `The save changes unregistered shop "${shopId}".`, {
                    shopId,
                }),
            );
            continue;
        }
        const specs = shopMutableSpecs(shopId) as Record<
            string,
            { validate(value: unknown): unknown }
        >;
        for (const [property, value] of Object.entries(props)) {
            try {
                specs[property]?.validate(value);
            } catch (error) {
                if (error instanceof InventoryError) issues.push(error.toResult());
                else throw error;
            }
        }
    }
    return issues;
}
