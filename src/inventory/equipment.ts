import type { CharacterIdType } from "@drincs/pixi-vn/characters";
import {
    failure,
    type InventoryResult,
    type Item,
    type ItemId,
    RegisteredShops,
    SUCCESS,
} from "@drincs/pixi-vn-inventory/registries";
import { checkItem, checkOwner, firstFailure, mutate, readEntry, writeEquipped } from "./engine";
import { type InventoryItemFilter, inventory, type OwnedItem } from "./inventory";

function checkCharacter(characterId: string): InventoryResult {
    const check = checkOwner(characterId);
    if (!check.success) return check;
    if (RegisteredShops.has(characterId)) {
        return failure("unknown_owner", `"${characterId}" is a shop: only characters equip items.`, {
            ownerId: characterId,
        });
    }
    return SUCCESS;
}

function opEquip(characterId: string, itemId: string): InventoryResult {
    const check = firstFailure(
        () => checkCharacter(characterId),
        () => checkItem(itemId),
    );
    if (!check.success) return check;
    const entry = readEntry(characterId);
    if (!entry.items[itemId]) {
        return failure(
            "insufficient_quantity",
            `"${characterId}" does not have "${itemId}" in the inventory, so it cannot be equipped.`,
            { ownerId: characterId, itemId, available: 0, required: 1 },
        );
    }
    const equipped = entry.equipped ?? [];
    if (!equipped.includes(itemId)) writeEquipped(characterId, [...equipped, itemId]);
    return SUCCESS;
}

function opUnequip(characterId: string, itemId: string): InventoryResult {
    const check = firstFailure(
        () => checkCharacter(characterId),
        () => checkItem(itemId),
    );
    if (!check.success) return check;
    const equipped = readEntry(characterId).equipped ?? [];
    if (equipped.includes(itemId)) {
        writeEquipped(
            characterId,
            equipped.filter((id) => id !== itemId),
        );
    }
    return SUCCESS;
}

/**
 * The equipment of the characters: which items of their inventory they are using.
 *
 * - Any item can be equipped, as long as the character has it in the inventory. Which items make
 *   sense to equip (a category, one per hand, a minimum level...) is decided by the game.
 * - When the last unit of an item leaves the inventory, the item is unequipped.
 * - Equipping does not move the item: it stays in the inventory and can be sold or transferred.
 * - The equipment is part of the inventory state: it follows `inventory.transaction`, saves, "go
 *   back" and new games, and its changes are reported to `inventory.addOnChange`.
 *
 * The initial equipment is set with `inventory.define`.
 * @example
 * ```ts
 * import { equipment, inventory } from "@drincs/pixi-vn-inventory";
 *
 * inventory.addItem("mc", "sword");
 * equipment.equip("mc", "sword");
 * equipment.isEquipped("mc", "sword"); // true
 * inventory.removeItem("mc", "sword");
 * equipment.isEquipped("mc", "sword"); // false
 * ```
 */
export const equipment = {
    /**
     * Equip an item of the character's inventory. Fails with `insufficient_quantity` when the
     * character does not have it. Equipping an equipped item changes nothing.
     */
    equip(characterId: CharacterIdType, itemId: ItemId): InventoryResult {
        return mutate(() => opEquip(characterId, itemId));
    },
    /** Unequip an item: it stays in the inventory. Nothing changes if it is not equipped. */
    unequip(characterId: CharacterIdType, itemId: ItemId): InventoryResult {
        return mutate(() => opUnequip(characterId, itemId));
    },
    /** Unequip every item of a character. */
    unequipAll(characterId: CharacterIdType): InventoryResult {
        return mutate(() => {
            const check = checkCharacter(characterId);
            if (check.success && readEntry(characterId).equipped) writeEquipped(characterId, []);
            return check;
        });
    },
    /** Whether the character has an item equipped (locked items included). */
    isEquipped(characterId: CharacterIdType, itemId: ItemId): boolean {
        return readEntry(characterId).equipped?.includes(itemId) ?? false;
    },
    /** The IDs of the equipped items, in the order they were equipped (locked items included). */
    get(characterId: CharacterIdType): ItemId[] {
        return [...(readEntry(characterId).equipped ?? [])] as ItemId[];
    },
    /** The equipped items with their definitions. Accepts the filters of `inventory.getItems`. */
    getItems<T extends Item = Item>(
        characterId: CharacterIdType,
        filter?: InventoryItemFilter<T>,
    ): OwnedItem<T>[] {
        return inventory
            .getItems<T>(characterId, filter)
            .filter(({ id }) => equipment.isEquipped(characterId, id));
    },
};
