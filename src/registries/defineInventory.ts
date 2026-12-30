import { InventoryError } from "./errors";
import { type InitialInventory, registeredInventories } from "./initialInventories";
import { registeredShops, validateInitialItems, validateItemIds } from "./RegisteredShops";
import { isCount, isNonEmptyString, validateCountRecord, validateId } from "./validation";
import { logger } from "../utils/logger";

/**
 * Validate and register the initial inventory of a character. See `inventory.define`.
 * @internal
 */
export function defineInventory(ownerId: string, initial: InitialInventory): void {
    const id = validateId(ownerId, "owner");
    if (registeredShops.has(id)) {
        throw new InventoryError(
            "owner_collision",
            `"${id}" is a shop: set its initialMoney and initialItems instead.`,
            { ownerId: id },
        );
    }
    // The character is not checked here: Vite's server-side content loading can use another copy of
    // Pixi'VN, where the character is not registered. See `initialEntry` in the engine.
    if (typeof initial !== "object" || initial === null || Array.isArray(initial)) {
        throw new InventoryError(
            "invalid_definition",
            `The initial inventory of "${id}" must be an object.`,
            { ownerId: id },
        );
    }
    const money = initial.money ?? 0;
    if (!isCount(money)) {
        throw new InventoryError(
            "invalid_definition",
            `The initial money of "${id}" must be a non-negative safe integer.`,
            { ownerId: id },
        );
    }
    const items = validateCountRecord(initial.items, "items", id);
    validateItemIds(items, "items", id);
    validateInitialItems(id, items);
    for (const [itemId, quantity] of Object.entries(items)) {
        if (quantity === 0) delete items[itemId];
    }
    const requested: unknown = initial.equipped ?? [];
    if (!Array.isArray(requested) || !requested.every(isNonEmptyString)) {
        throw new InventoryError(
            "invalid_definition",
            `The initial equipment of "${id}" must be an array of item ids.`,
            { ownerId: id },
        );
    }
    const equipped = [...new Set(requested)].filter((itemId) => {
        if (items[itemId]) return true;
        logger.warn(
            `"${itemId}" is in the initial equipment of "${id}" but not in its initial items: it is not equipped.`,
        );
        return false;
    });
    registeredInventories.set(id, {
        money,
        items,
        ...(equipped.length > 0 && { equipped }),
    });
}
