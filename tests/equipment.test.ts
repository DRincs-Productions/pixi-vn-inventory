import { Game, narration, newLabel, RegisteredLabels, stepHistory } from "@drincs/pixi-vn";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { registeredInventories } from "../src/registries";
import {
    equipment,
    type InitialInventory,
    type InventoryChange,
    inventory,
    inventoryStateForTests,
} from "./helpers";
import { market } from "./setup";

beforeEach(() => {
    Game.clear();
});
afterEach(() => {
    registeredInventories.clear();
    vi.restoreAllMocks();
});

describe("equipment", () => {
    test("only owned items can be equipped, whatever their categories", () => {
        expect(equipment.equip("mc", "sword")).toMatchObject({ code: "insufficient_quantity" });
        expect(inventoryStateForTests().owners).toEqual({});
        inventory.addItems("mc", { sword: 1, apple: 1 });
        expect(equipment.equip("mc", "sword").success).toBe(true);
        expect(equipment.equip("mc", "apple").success).toBe(true);
        expect(equipment.get("mc")).toEqual(["sword", "apple"]);
        expect(equipment.isEquipped("mc", "sword")).toBe(true);
        expect(equipment.isEquipped("alice", "sword")).toBe(false);
        // equipped items stay in the inventory
        expect(inventory.get("mc")).toEqual({ money: 0, items: { sword: 1, apple: 1 } });
    });

    test("invalid characters and items are rejected", () => {
        expect(equipment.equip("market", "apple")).toMatchObject({ code: "unknown_owner" });
        expect(equipment.equip("nobody", "apple")).toMatchObject({ code: "unknown_owner" });
        expect(equipment.equip("mc", "ghost")).toMatchObject({ code: "unknown_item" });
        expect(equipment.unequip("mc", "ghost")).toMatchObject({ code: "unknown_item" });
        expect(equipment.unequipAll("market")).toMatchObject({ code: "unknown_owner" });
    });

    test("equip and unequip are idempotent and keep items and money", () => {
        inventory.addItems("mc", { apple: 1, shield: 1 });
        inventory.addMoney("mc", 5);
        equipment.equip("mc", "shield");
        expect(equipment.equip("mc", "shield").success).toBe(true);
        expect(equipment.get("mc")).toEqual(["shield"]);
        expect(equipment.unequip("mc", "apple").success).toBe(true);
        equipment.unequip("mc", "shield");
        expect(equipment.get("mc")).toEqual([]);
        equipment.equip("mc", "apple");
        equipment.equip("mc", "shield");
        equipment.unequipAll("mc");
        expect(equipment.get("mc")).toEqual([]);
        expect(inventory.get("mc")).toEqual({ money: 5, items: { apple: 1, shield: 1 } });
    });

    test("getItems accepts the inventory filters", () => {
        inventory.addItems("mc", { sword: 1, shield: 1, dagger: 1 });
        equipment.equip("mc", "sword");
        equipment.equip("mc", "shield");
        expect(equipment.getItems("mc").map(({ id }) => id)).toEqual(["sword", "shield"]);
        expect(equipment.getItems("mc", { categories: "weapons" }).map(({ id }) => id)).toEqual([
            "sword",
        ]);
    });

    const removals: [string, () => unknown][] = [
        ["removeItem", () => inventory.removeItem("mc", "apple", 2)],
        ["setQuantity", () => inventory.setQuantity("mc", "apple", 0)],
        ["transferItem", () => inventory.transferItem("mc", "alice", "apple", 2)],
        ["transferAll", () => inventory.transferAll("mc", "alice")],
        ["sell", () => market.sell("mc", "apple", 2)],
        ["clearItems", () => inventory.clearItems("mc")],
        ["clear", () => inventory.clear("mc")],
        ["clearAll", () => inventory.clearAll()],
    ];
    test.each(removals)("%s of the last unit unequips the item", (_, remove) => {
        inventory.addItems("mc", { apple: 2 });
        equipment.equip("mc", "apple");
        expect(remove()).toEqual({ success: true });
        expect(inventory.hasItem("mc", "apple")).toBe(false);
        expect(equipment.get("mc")).toEqual([]);
        expect(equipment.get("alice")).toEqual([]);
        // getting it back does not equip it
        inventory.addItem("mc", "apple");
        expect(equipment.get("mc")).toEqual([]);
    });

    test("an item stays equipped while one unit is left", () => {
        inventory.addItem("mc", "apple", 2);
        equipment.equip("mc", "apple");
        inventory.removeItem("mc", "apple");
        inventory.addMoney("mc", 3);
        inventory.clearMoney("mc");
        expect(equipment.get("mc")).toEqual(["apple"]);
    });

    test("transactions commit or roll back the equipment", () => {
        inventory.addItems("mc", { sword: 1, dagger: 1 });
        equipment.equip("mc", "sword");
        const failed = inventory.transaction(() => {
            equipment.unequip("mc", "sword");
            equipment.equip("mc", "shield");
        });
        expect(failed.success).toBe(false);
        expect(equipment.get("mc")).toEqual(["sword"]);
        inventory.transaction(() => {
            equipment.unequip("mc", "sword");
            equipment.equip("mc", "dagger");
        });
        expect(equipment.get("mc")).toEqual(["dagger"]);
    });

    test("changes are reported once per change", () => {
        inventory.addItem("mc", "apple");
        const changes: InventoryChange[] = [];
        const remove = inventory.addOnChange((event) => changes.push(...event.changes));
        equipment.equip("mc", "apple");
        equipment.equip("mc", "apple");
        inventory.removeItem("mc", "apple");
        remove();
        expect(changes.filter((change) => change.type === "equipment")).toEqual([
            { type: "equipment", ownerId: "mc", itemId: "apple", equipped: true },
            { type: "equipment", ownerId: "mc", itemId: "apple", equipped: false },
        ]);
    });
});

describe("initial equipment", () => {
    test("applies until changed, and again on a new game", () => {
        inventory.define("mc", { items: { sword: 1, apple: 1 }, equipped: ["sword"] });
        expect(equipment.get("mc")).toEqual(["sword"]);
        expect(inventoryStateForTests().owners).toEqual({});
        inventory.removeItem("mc", "apple");
        expect(equipment.get("mc")).toEqual(["sword"]);
        equipment.unequip("mc", "sword");
        expect(equipment.get("mc")).toEqual([]);
        Game.clear();
        expect(equipment.get("mc")).toEqual(["sword"]);
    });

    test("items that are not in the inventory are skipped with a warning", () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        inventory.define("mc", {
            items: { sword: 1, water: 0 },
            equipped: ["sword", "shield", "water"],
        });
        expect(equipment.get("mc")).toEqual(["sword"]);
        expect(warn).toHaveBeenCalledTimes(2);
        expect(warn.mock.calls[0][0]).toMatch(/"shield".*"mc"/);
    });

    test("a value that is not a list of ids is rejected", () => {
        for (const equipped of ["sword", [1], { sword: true }]) {
            expect(() =>
                inventory.define("mc", { equipped } as unknown as InitialInventory),
            ).toThrow(expect.objectContaining({ code: "invalid_definition" }));
        }
    });
});

describe("equipment and saves", () => {
    test("is saved and loaded", async () => {
        inventory.addItem("mc", "sword");
        equipment.equip("mc", "sword");
        const save = structuredClone(await Game.exportGameState());
        Game.clear();
        expect(equipment.get("mc")).toEqual([]);
        await Game.restoreGameState(save);
        expect(equipment.get("mc")).toEqual(["sword"]);
    });

    test("saves without equipment load; unowned items are dropped; malformed data throws", async () => {
        inventory.addItem("mc", "apple");
        const save = await Game.exportGameState();
        await Game.restoreGameState(structuredClone(save));
        expect(equipment.get("mc")).toEqual([]);
        save.inventory!.owners.mc.equipped = ["apple", "sword"];
        await Game.restoreGameState(structuredClone(save));
        expect(equipment.get("mc")).toEqual(["apple"]);
        (save.inventory!.owners.mc as unknown as { equipped: unknown }).equipped = "apple";
        await expect(Game.restoreGameState(save)).rejects.toThrow(/equipment of "mc"/);
    });

    test("is rewound when the player goes back", async () => {
        RegisteredLabels.clear();
        stepHistory.goBackMode = "step";
        newLabel("equip_story", [
            () => {
                inventory.addItem("mc", "sword");
                narration.dialogue = "one";
            },
            () => {
                equipment.equip("mc", "sword");
                narration.dialogue = "two";
            },
        ]);
        await narration.call("equip_story", {});
        await narration.continue({});
        expect(equipment.isEquipped("mc", "sword")).toBe(true);
        await stepHistory.back({});
        expect(equipment.isEquipped("mc", "sword")).toBe(false);
        expect(inventory.hasItem("mc", "sword")).toBe(true);
    });
});
