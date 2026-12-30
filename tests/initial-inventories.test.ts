import { Game, narration, newLabel, RegisteredLabels, stepHistory } from "@drincs/pixi-vn";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { registeredInventories } from "../src/registries";
import {
    type InitialInventory,
    inventory,
    inventoryStateForTests,
    RegisteredShops,
    ShopBaseModel,
} from "./helpers";
import "./setup";

const INITIAL = { money: 20, items: { apple: 1 } };

beforeEach(() => {
    Game.clear();
    inventory.define("mc", INITIAL);
});
afterEach(() => {
    registeredInventories.clear();
});

describe("inventory.define", () => {
    test("a character reads as its initial inventory without storing anything", () => {
        expect(inventory.get("mc")).toEqual(INITIAL);
        expect(inventory.exists("mc")).toBe(true);
        expect(inventory.getOwners()).toContain("mc");
        expect(inventory.findOwners("apple")).toContain("mc");
        expect(inventoryStateForTests().owners).toEqual({});
        expect(inventoryStateForTests().initializedOwners).toEqual([]);
    });

    test("characters without a definition start empty", () => {
        expect(inventory.isEmpty("alice")).toBe(true);
        inventory.addItem("alice", "apple");
        expect(inventory.get("alice")).toEqual({ money: 0, items: { apple: 1 } });
    });

    test("the first change starts from the initial inventory", () => {
        inventory.addItem("mc", "apple", 2);
        expect(inventory.get("mc")).toEqual({ money: 20, items: { apple: 3 } });
        expect(inventory.removeMoney("mc", 5).success).toBe(true);
        expect(inventory.getMoney("mc")).toBe(15);
    });

    test("used-up items and money do not come back until a new game", () => {
        inventory.removeItem("mc", "apple");
        inventory.removeMoney("mc", 20);
        expect(inventory.exists("mc")).toBe(false);
        expect(inventory.get("mc")).toEqual({ money: 0, items: {} });
        Game.clear();
        expect(inventory.get("mc")).toEqual(INITIAL);
    });

    test("clear and clearAll do not bring it back", () => {
        inventory.clear("mc");
        expect(inventory.isEmpty("mc")).toBe(true);
        Game.clear();
        inventory.clearAll();
        expect(inventory.isEmpty("mc")).toBe(true);
    });

    test("a rolled back transaction leaves the inventory uninitialized", () => {
        const result = inventory.transaction(() => {
            inventory.removeItem("mc", "apple");
            inventory.removeMoney("mc", 1000);
        });
        expect(result.success).toBe(false);
        expect(inventory.get("mc")).toEqual(INITIAL);
        expect(inventoryStateForTests().initializedOwners).toEqual([]);
    });

    test("defining again replaces the previous definition, zero quantities are dropped", () => {
        inventory.define("mc", { items: { water: 2, apple: 0 } });
        expect(inventory.get("mc")).toEqual({ money: 0, items: { water: 2 } });
    });

    test("later changes to the given object have no effect", () => {
        const initial = { items: { apple: 1 } };
        inventory.define("mc", initial);
        initial.items.apple = 9;
        expect(inventory.getQuantity("mc", "apple")).toBe(1);
    });
});

describe("initial inventories and saves", () => {
    test("an emptied inventory stays empty after a load", async () => {
        inventory.clear("mc");
        const save = structuredClone(await Game.exportGameState());
        Game.clear();
        await Game.restoreGameState(save);
        expect(inventory.isEmpty("mc")).toBe(true);
    });

    test("a save with initializedShops loads: used inventories win, unused ones are initial", async () => {
        const save = await Game.exportGameState();
        (save as unknown as { inventory: unknown }).inventory = {
            owners: { mc: { money: 7, items: {} } },
            initializedShops: ["market"],
            items: {},
            shops: {},
        };
        inventory.define("alice", { money: 3 });
        await Game.restoreGameState(save);
        expect(inventory.get("mc")).toEqual({ money: 7, items: {} });
        expect(inventory.getMoney("alice")).toBe(3);
        expect(inventory.isEmpty("market")).toBe(true);
    });

    test("going back returns to the initial inventory", async () => {
        RegisteredLabels.clear();
        stepHistory.goBackMode = "step";
        newLabel("initial_story", [
            () => {
                narration.dialogue = "one";
            },
            () => {
                inventory.removeItem("mc", "apple");
                narration.dialogue = "two";
            },
        ]);
        await narration.call("initial_story", {});
        await narration.continue({});
        expect(inventory.hasItem("mc", "apple")).toBe(false);
        await stepHistory.back({});
        expect(inventory.get("mc")).toEqual(INITIAL);
    });
});

describe("invalid definitions", () => {
    test("an unregistered character is ignored, and reported by validateAll", async () => {
        inventory.define("nobody", INITIAL);
        expect(inventory.isEmpty("nobody" as never)).toBe(true);
        expect(inventory.getOwners()).not.toContain("nobody");
        expect(inventory.validateAll()).toMatchObject([{ code: "unknown_owner" }]);
        // it does not prevent loading a save
        await Game.restoreGameState(await Game.exportGameState());
    });

    const cases: [string, string, unknown, string][] = [
        ["an empty id", "", {}, "invalid_id"],
        ["a shop", "market", {}, "owner_collision"],
        ["a value that is not an object", "alice", [], "invalid_definition"],
        ["invalid money", "alice", { money: -1 }, "invalid_definition"],
        ["an invalid quantity", "alice", { items: { apple: 1.5 } }, "invalid_definition"],
        ["an unregistered item", "alice", { items: { ghost: 1 } }, "unknown_item"],
        ["more than maxStack", "alice", { items: { shield: 3 } }, "max_stack_exceeded"],
        ["two units of a unique item", "alice", { items: { sword: 2 } }, "unique_violation"],
    ];
    test.each(cases)("%s is rejected", (_, ownerId, initial, code) => {
        expect(() => inventory.define(ownerId, initial as InitialInventory)).toThrow(
            expect.objectContaining({ code }),
        );
        expect(registeredInventories.has(ownerId)).toBe(false);
    });

    test("a unique item can be in one initial inventory only, shops included", () => {
        inventory.define("mc", { items: { sword: 1 } });
        inventory.define("mc", { items: { sword: 1 } });
        const unique = expect.objectContaining({ code: "unique_violation" });
        expect(() => inventory.define("alice", { items: { sword: 1 } })).toThrow(unique);
        const armory = new ShopBaseModel("armory", {
            name: "Armory",
            products: {},
            initialItems: { sword: 1 },
        });
        expect(() => RegisteredShops.add(armory)).toThrow(unique);
    });
});
