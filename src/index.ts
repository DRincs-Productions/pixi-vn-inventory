export {
    describeItem,
    describeShop,
    failure,
    getInventoryGameInfo,
    InventoryError,
    ItemStoredClass,
    RegisteredItems,
    RegisteredShops,
    ShopStoredClass,
    SUCCESS,
    DEFAULT_SHOP_INTEREST,
} from "@drincs/pixi-vn-inventory/registries";
export type {
    InitialInventory,
    InventoryEntry,
    InventoryErrorCode,
    InventoryFailure,
    InventoryGameInfo,
    InventoryGameState,
    InventoryItemIds,
    InventoryResult,
    InventoryShopIds,
    Item,
    ItemFilter,
    ItemId,
    ItemInfo,
    ItemProperties,
    ItemQuantities,
    OwnerId,
    RestockOptions,
    RestockResult,
    Shop,
    ShopCatalogEntry,
    ShopId,
    ShopInfo,
    ShopProduct,
    ShopProductFilter,
    ShopTrade,
} from "@drincs/pixi-vn-inventory/registries";
export { default as ItemBaseModel } from "./classes/ItemBaseModel";
export type { ItemBaseModelProps } from "./classes/ItemBaseModel";
export type {
    InventoryChange,
    InventoryChangeEvent,
    InventoryChangeHandler,
} from "./inventory/engine";
export { equipment } from "./inventory/equipment";
export { inventory } from "./inventory/inventory";
export type {
    InventoryIssue,
    InventoryItemFilter,
    InventorySnapshot,
    OwnedItem,
    RestorePolicy,
    VisibilityOptions,
} from "./inventory/inventory";
export { pricing } from "./shop/pricing";
export { default as ShopBaseModel } from "./shop/ShopBaseModel";
export type { RestockCandidate, ShopBaseModelProps } from "./shop/ShopBaseModel";
export { testing } from "./testing";
export type { InventoryTestingAPI, InventoryTestingState, ShopTestingInfo } from "./testing";
export { createSeededRandom } from "./utils/random";

import type { InventoryGameState } from "@drincs/pixi-vn-inventory/registries";
import { Game, type GameState, type GameStepStateData } from "@drincs/pixi-vn";
import {
    clearInventoryState,
    exportInventoryState,
    restoreInventoryState,
} from "./inventory/persistence";

declare module "@drincs/pixi-vn" {
    interface GameState {
        /** The inventory state (owners, initialized owners, changed item and shop properties). */
        inventory?: InventoryGameState;
    }
    interface GameStepStateData {
        /** The inventory state of the step, rewound when the player goes back. */
        inventory?: InventoryGameState;
    }
}

function exportState(state: GameState | GameStepStateData) {
    state.inventory = exportInventoryState();
}
function restoreState(state: GameState | GameStepStateData) {
    restoreInventoryState(state.inventory);
}

// The inventory state lives outside the Pixi'VN storage: it is saved and loaded with the game,
// rewound when the player goes back and reset when a new game starts. The whole-save restore runs
// at the default timing, so that a history step restored after a story update wins.
Game.addOnExportGameState(exportState);
Game.addOnRestoreGameState(restoreState);
Game.addOnExportGameStepState(exportState);
Game.addOnRestoreGameStepState(restoreState);
Game.addOnClear(() => {
    clearInventoryState();
});
