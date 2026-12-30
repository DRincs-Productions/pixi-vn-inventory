import {
    type InventoryGameState,
    InventoryError,
    inventoryState,
} from "@drincs/pixi-vn-inventory/registries";
import { logger } from "../utils/logger";
import { diffEntries, effectiveEntries, emit, inTransaction, readCommittedEntries } from "./engine";
import { parseGameState, validateDefinitionState, validateState } from "./validate";

/**
 * What happens when a restored save (or history step) breaks the current definitions — unknown
 * owners or items, a unique item owned twice, a maxStack exceeded, invalid mutable properties:
 *
 * - `"strict"` (default): the restore throws an `InventoryError` with code `invalid_state` and the
 *   current state is kept.
 * - `"report"`: the state is installed anyway (stock is never deleted), the problems are logged
 *   and can be listed with `inventory.validateAll()`; invalid or unknown mutable definition
 *   properties are dropped.
 *
 * A save that is not an inventory state at all always throws.
 */
export type RestorePolicy = "strict" | "report";

let policy: RestorePolicy = "strict";

export function getRestorePolicy(): RestorePolicy {
    return policy;
}

export function setRestorePolicy(value: RestorePolicy) {
    if (value !== "strict" && value !== "report") {
        throw new InventoryError("invalid_definition", `Unknown restore policy "${value}".`);
    }
    policy = value;
}

/** A detached copy of the inventory game state. */
export function exportInventoryState(): InventoryGameState {
    if (inTransaction()) {
        throw new InventoryError("invalid_state", "Cannot export during a transaction.");
    }
    return inventoryState.export();
}

/**
 * Validate and install a saved inventory state, atomically. `undefined` (a save made before the
 * inventory existed) restores an empty state.
 */
export function restoreInventoryState(data: unknown): void {
    if (inTransaction()) {
        throw new InventoryError("invalid_state", "Cannot restore during a transaction.");
    }
    const parsed = parseGameState(data ?? {});
    const entries = effectiveEntries(parsed.owners, new Set(parsed.initializedOwners));
    const stateIssues = validateState(entries);
    const definitionIssues = validateDefinitionState(parsed);
    const issues = [...stateIssues, ...definitionIssues];
    if (issues.length > 0) {
        if (policy === "strict") {
            throw new InventoryError(
                "invalid_state",
                `The saved inventory state is not valid: ${issues.map((issue) => issue.message).join(" ")}`,
                { issues },
            );
        }
        logger.warn("The restored inventory state has problems:", issues);
        if (definitionIssues.length > 0) dropInvalidDefinitions(parsed, definitionIssues);
    }
    const before = readCommittedEntries();
    inventoryState.restore(parsed);
    const changes = diffEntries(before, readCommittedEntries());
    emit({ reason: "restore", changes });
}

function dropInvalidDefinitions(
    state: InventoryGameState,
    issues: ReturnType<typeof validateDefinitionState>,
) {
    for (const issue of issues) {
        const details = issue.details ?? {};
        if (issue.code === "unknown_item") delete state.items[details.itemId as string];
        else if (issue.code === "unknown_shop") delete state.shops[details.shopId as string];
        else {
            const id = (details.itemId ?? details.id) as string;
            const property = details.property as string | undefined;
            const target = state.items[id] ?? state.shops[id];
            if (!target) continue;
            if (property) delete target[property.split(".")[0]];
            else delete target.value;
        }
    }
}

/** Reset the inventory system to the beginning of a new game. */
export function clearInventoryState(): void {
    const before = readCommittedEntries();
    inventoryState.clear();
    const changes = diffEntries(before, readCommittedEntries());
    emit({ reason: "clear", changes });
}
