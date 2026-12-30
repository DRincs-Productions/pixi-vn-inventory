import {
    Game,
    type GameState,
    narration,
    newLabel,
    RegisteredLabels,
    stepHistory,
} from "@drincs/pixi-vn";
import { beforeEach, describe, expect, test, vi } from "vitest";
import {
    type InventoryChangeEvent,
    InventoryError,
    inventory,
    RegisteredShops,
    ShopBaseModel,
} from "./helpers";
import { apple, market } from "./setup";

const stall = new ShopBaseModel("stall", {
    name: "Stall",
    products: { apple: 5 },
    initialItems: { apple: 2 },
});
RegisteredShops.add(stall);

const calls = { purchase: 0 };
const restock = vi.spyOn(stall, "restock");

const setup1 = () => {
    inventory.setMoney("mc", 100);
    narration.dialogue = "setup 1";
};
const setup2 = () => {
    narration.dialogue = "setup 2";
};
const purchase = () => {
    calls.purchase++;
    stall.buy("mc", "apple");
    narration.dialogue = "purchase";
};
const purchaseChanged = () => {
    narration.dialogue = "purchase (changed)";
};
const after = () => {
    narration.dialogue = "after";
};

beforeEach(() => {
    Game.clear();
    RegisteredLabels.clear();
    stepHistory.goBackMode = "step";
    calls.purchase = 0;
    inventory.restorePolicy = "strict";
});

/** Simulates closing the game, installing an update and loading the save. */
async function loadAfterUpdate(save: GameState, update: () => void) {
    Game.clear();
    RegisteredLabels.clear();
    update();
    await Game.restoreGameState(structuredClone(save));
}

function balances() {
    return {
        mc: inventory.get("mc"),
        stall: inventory.get("stall"),
    };
}

const PRE_PURCHASE = {
    mc: { money: 100, items: {} },
    stall: { money: 0, items: { apple: 2 } },
};
const POST_PURCHASE = {
    mc: { money: 88, items: { apple: 1 } },
    stall: { money: 12, items: { apple: 1 } },
};

describe("acceptance: load a purchase save after a story update", () => {
    async function playToPurchase() {
        newLabel("shop_story", [setup1, setup2, purchase, after]);
        await narration.call("shop_story", {});
        await narration.continue({});
        expect(balances()).toEqual(PRE_PURCHASE);
        await narration.continue({});
        expect(narration.dialogue?.text).toBe("purchase");
        expect(balances()).toEqual(POST_PURCHASE);
        return structuredClone(await Game.exportGameState());
    }

    test("unchanged story: resumes at the purchase with post-purchase state", async () => {
        const save = await playToPurchase();
        restock.mockClear();
        await loadAfterUpdate(save, () =>
            newLabel("shop_story", [setup1, setup2, purchase, after]),
        );
        expect(narration.dialogue?.text).toBe("purchase");
        expect(balances()).toEqual(POST_PURCHASE);
        expect(calls.purchase).toBe(1);
        expect(restock).not.toHaveBeenCalled();
    });

    test("purchase step replaced: rewinds to the previous step and its inventory", async () => {
        const save = await playToPurchase();
        restock.mockClear();
        await loadAfterUpdate(save, () =>
            newLabel("shop_story", [setup1, setup2, purchaseChanged, after]),
        );
        expect(narration.dialogue?.text).toBe("setup 2");
        expect(balances()).toEqual(PRE_PURCHASE);
        expect(calls.purchase).toBe(1);
        expect(restock).not.toHaveBeenCalled();
        await narration.continue({});
        expect(narration.dialogue?.text).toBe("purchase (changed)");
        expect(balances()).toEqual(PRE_PURCHASE);
    });
});

describe("go back", () => {
    test("going back rewinds the inventory of each step", async () => {
        newLabel("back_story", [setup1, setup2, purchase, after]);
        await narration.call("back_story", {});
        await narration.continue({});
        await narration.continue({});
        expect(balances()).toEqual(POST_PURCHASE);
        await stepHistory.back({});
        expect(narration.dialogue?.text).toBe("setup 2");
        expect(balances()).toEqual(PRE_PURCHASE);
        await narration.continue({});
        expect(balances()).toEqual(POST_PURCHASE);
    });

    test("changes made between two steps are undone by going back", async () => {
        newLabel("between_story", [setup1, setup2, after]);
        await narration.call("between_story", {});
        // e.g. the player trades from the shop UI, outside a narration step
        expect(stall.buy("mc", "apple").success).toBe(true);
        apple.value = 30;
        market.interest = 40;
        await narration.continue({});
        expect(inventory.getQuantity("mc", "apple")).toBe(1);
        await stepHistory.back({});
        expect(balances()).toEqual(PRE_PURCHASE);
        expect(apple.value).toBe(10);
        expect(market.interest).toBe(20);
    });
});

describe("save and load", () => {
    test("JSON round trip, events and new game", async () => {
        inventory.addMoney("mc", 50);
        inventory.addItem("alice", "sword");
        stall.buy("alice", "apple"); // fails: no money
        const json = JSON.stringify(await Game.exportGameState());
        const events: InventoryChangeEvent[] = [];
        const remove = inventory.addOnChange((event) => events.push(event));
        Game.clear();
        expect(inventory.getOwners()).toEqual(["market", "blacksmith", "stall"]);
        await Game.restoreGameState(Game.jsonToGameState(json));
        remove();
        expect(inventory.getMoney("mc")).toBe(50);
        expect(inventory.getQuantity("alice", "sword")).toBe(1);
        expect(events.map((event) => event.reason)).toEqual(["clear", "restore"]);
        expect(events[1].changes).toContainEqual({
            type: "items",
            ownerId: "alice",
            itemId: "sword",
            previous: 0,
            current: 1,
        });
    });

    test("the saved state refers to definitions by id only", async () => {
        inventory.addItem("mc", "apple", 3);
        const save = await Game.exportGameState();
        expect(save.inventory).toEqual({
            owners: { mc: { money: 0, items: { apple: 3 } } },
            initializedOwners: ["mc"],
            items: {},
            shops: {},
        });
    });

    test("a save made without the inventory loads as a new game", async () => {
        inventory.addItem("mc", "apple");
        const save = await Game.exportGameState();
        delete save.inventory;
        await Game.restoreGameState(save);
        expect(inventory.exists("mc")).toBe(false);
        expect(inventory.getMoney("market")).toBe(1000);
    });

    test("an invalid save is rejected by the strict policy, installed by the report policy", async () => {
        inventory.addItem("mc", "sword");
        const save = await Game.exportGameState();
        const broken = structuredClone(save);
        broken.inventory!.owners.alice = { money: 0, items: { sword: 1, ghost: 2 } };
        broken.inventory!.items.apple = { value: -3 };
        inventory.addMoney("bob", 5);
        await expect(Game.restoreGameState(structuredClone(broken))).rejects.toThrow(
            InventoryError,
        );
        // the current state is kept
        expect(inventory.getMoney("bob")).toBe(5);

        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        inventory.restorePolicy = "report";
        await Game.restoreGameState(structuredClone(broken));
        warn.mockRestore();
        // stock is never deleted; the problems are reported
        expect(inventory.getQuantity("alice", "sword")).toBe(1);
        expect(inventory.getQuantity("alice", "ghost")).toBe(2);
        expect(apple.value).toBe(10);
        expect(inventory.validateAll().map((issue) => issue.code).sort()).toEqual([
            "unique_violation",
            "unique_violation",
            "unknown_item",
        ]);
        // a broken state can be repaired, but not made worse
        expect(inventory.addItem("bob", "sword")).toMatchObject({ code: "unique_violation" });
        expect(inventory.removeItem("alice", "sword").success).toBe(true);
    });

    test("malformed data always throws", async () => {
        const save = await Game.exportGameState();
        (save as unknown as { inventory: unknown }).inventory = { owners: { mc: { money: -1 } } };
        await expect(Game.restoreGameState(save)).rejects.toThrow(/Invalid saved inventory/);
    });
});
