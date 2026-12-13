import { inventoryState } from "../src/registries";

export * from "../src";

/** The raw committed state, to check that nothing was stored. */
export function inventoryStateForTests() {
    return inventoryState.export();
}
