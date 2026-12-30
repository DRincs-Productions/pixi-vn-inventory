import { Game } from "@drincs/pixi-vn";
import { afterEach, beforeEach, expect, test } from "vitest";
import { inventory, testing } from "./helpers";

beforeEach(() => {
    Game.clear();
    testing.disable();
});
afterEach(() => testing.disable());

test("session lifecycle and window key", () => {
    const api = testing.enable({ windowKey: "inventoryTest" });
    expect((window as any).inventoryTest).toBe(api);
    expect(testing.isEnabled()).toBe(true);
    testing.enable();
    expect((window as any).inventoryTest).toBeUndefined();
    expect((window as any).inventory).toBeDefined();
    (window as any).inventory = "foreign";
    testing.disable();
    expect((window as any).inventory).toBe("foreign");
    delete (window as any).inventory;
    expect(testing.isEnabled()).toBe(false);
});

test("state is serializable and includes hidden stock and shop prices", () => {
    const api = testing.enable();
    inventory.addItems("mc", { apple: 1, gem: 1 });
    api.equipment.equip("mc", "gem");
    const state = api.getState();
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    expect(state.owners.mc.items).toEqual({ apple: 1, gem: 1 });
    expect(state.equipment).toEqual({ mc: ["gem"] });
    expect(state.items.find((item) => item.id === "sword")?.metadata).toMatchObject({
        requiredLevel: 5,
    });
    const market = state.shops.find((shop) => shop.id === "market");
    expect(market).toMatchObject({ money: 1000, stock: { apple: 20, water: 10 } });
    expect(market?.listing).toContainEqual(
        expect.objectContaining({ id: "apple", buyPrice: 12, sellPrice: 8 }),
    );
});

test("actions use the public APIs and report validation failures", () => {
    const api = testing.enable();
    const before = api.getState().owners;
    expect(api.buy("market", "mc", "apple")).toMatchObject({ code: "insufficient_money" });
    inventory.addMoney("mc", 100);
    expect(api.canBuy("market", "mc", "apple").success).toBe(true);
    expect(api.buy("market", "mc", "apple", 2).success).toBe(true);
    expect(api.buy("ghost", "mc", "apple")).toMatchObject({ code: "unknown_shop" });
    expect(api.setItemProperty("apple", "value", -1)).toMatchObject({
        code: "invalid_definition",
    });
    expect(api.setItemProperty("apple", "categories", ["food", "steel"]).success).toBe(true);
    expect(api.getShop("blacksmith")?.catalog.map((entry) => entry.id)).toContain("apple");
    expect(api.setShopProperty("blacksmith", "excludedCategories", ["food"]).success).toBe(true);
    expect(api.getShop("blacksmith")?.catalog.map((entry) => entry.id)).not.toContain("apple");
    const after = api.getState().owners;
    expect(api.diff(before, after)).toContainEqual({
        type: "money",
        ownerId: "mc",
        previous: 0,
        current: 76,
    });
    expect(api.events.length).toBeGreaterThan(0);
    api.clearEvents();
    expect(api.events).toEqual([]);
});

test("restock with a seed is deterministic", () => {
    const api = testing.enable();
    inventory.setMoney("blacksmith", 150);
    const first = api.restock("blacksmith", 9);
    Game.clear();
    inventory.setMoney("blacksmith", 150);
    expect(api.restock("blacksmith", 9)).toEqual(first);
    expect(api.restockAll(1).market.success).toBe(true);
});
