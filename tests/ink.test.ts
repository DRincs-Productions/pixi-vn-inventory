import { Game } from "@drincs/pixi-vn";
import { HashtagCommands, VariableGetter } from "@drincs/pixi-vn-ink";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createInventoryHandler } from "../src/ink";
import { equipment, inventory } from "./helpers";
import { apple, blacksmith, gem, market } from "./setup";

const failures: string[] = [];
beforeAll(() => {
    HashtagCommands.clear();
    VariableGetter.clear();
    createInventoryHandler({
        customerId: "mc",
        onFailure: (result) => failures.push(result.code),
    });
});
beforeEach(() => {
    Game.clear();
    failures.length = 0;
});

async function run(command: string) {
    await HashtagCommands.run(command, {} as never, {} as never);
}

function variable(key: string) {
    return VariableGetter.getLogichValue({
        type: "value",
        storageOperationType: "get",
        storageType: "storage",
        key,
    });
}

test("item and money commands", async () => {
    await run("add item apple to mc quantity 3");
    await run("add item water to mc");
    await run("remove item apple from mc");
    await run("transfer item apple from mc to alice");
    await run("add money 50 to mc");
    await run("remove money 5 from mc");
    await run("transfer money 15 from mc to alice");
    expect(inventory.get("mc")).toEqual({ money: 30, items: { apple: 1, water: 1 } });
    expect(inventory.get("alice")).toEqual({ money: 15, items: { apple: 1 } });
    await run("set money 7 to alice");
    expect(inventory.getMoney("alice")).toBe(7);
    expect(failures).toEqual([]);
});

test("equipment commands and variable", async () => {
    await run("equip item shield to mc");
    expect(failures).toEqual(["insufficient_quantity"]);
    await run("add item shield to mc");
    expect(variable("mc_equipped_shield")).toBe(false);
    await run("equip item shield to mc");
    expect(equipment.get("mc")).toEqual(["shield"]);
    expect(variable("mc_equipped_shield")).toBe(true);
    await run("unequip item shield from mc");
    expect(equipment.get("mc")).toEqual([]);
});

test("failures are reported and change nothing", async () => {
    await run("remove item apple from mc quantity 2");
    await run("add item sword to mc quantity 2");
    await run("remove money abc from mc");
    await run("unlock item ghost");
    expect(failures).toEqual([
        "insufficient_quantity",
        "unique_violation",
        "invalid_amount",
        "invalid_id",
    ]);
    expect(inventory.exists("mc")).toBe(false);
});

test("definition commands", async () => {
    await run("unlock item gem");
    expect(gem.unlocked).toBe(true);
    await run("lock item gem");
    expect(gem.unlocked).toBe(false);
    await run("edit item apple value 20");
    expect(apple.value).toBe(20);
    await run("add category fruit to item apple");
    await run("remove category food from item apple");
    expect(apple.categories).toEqual(["fruit"]);
    await run("edit item apple value -1");
    expect(failures).toEqual(["invalid_id"]);
});

test("shop commands", async () => {
    inventory.addMoney("mc", 100);
    await run("buy item apple from market quantity 2");
    expect(inventory.get("mc")).toEqual({ money: 76, items: { apple: 2 } });
    await run("sell item apple to market customer mc");
    expect(inventory.getQuantity("mc", "apple")).toBe(1);
    await run("exclude category weapons in shop blacksmith");
    expect(blacksmith.isEligible("sword")).toBe(false);
    await run("reset category weapons in shop blacksmith");
    expect(blacksmith.isEligible("sword")).toBe(true);
    await run("edit shop market interest 50");
    expect(market.interest).toBe(50);
    await run("set category food interest 10 in shop market");
    expect(market.getInterest("apple")).toBe(10);
    await run("set category food interest none in shop market");
    expect(market.categoryInterests).toEqual({});
    await run("set category food target 4 in shop blacksmith");
    expect(blacksmith.categoryTargets.food).toBe(4);
    await run("restock shop blacksmith");
    expect(blacksmith.getMissingItems()).toEqual([]);
    await run("restock shops");
    expect(inventory.getQuantity("market", "apple")).toBe(100);
    expect(failures).toEqual([]);
});

test("variables", () => {
    inventory.addMoney("mc", 42);
    inventory.addItems("mc", { apple: 2, water: 1, sword: 1 });
    expect(variable("mc_money")).toBe(42);
    expect(variable("mc_quantity_apple")).toBe(2);
    expect(variable("mc_category_food")).toBe(3);
    expect(variable("apple_value")).toBe(10);
    expect(variable("gem_unlocked")).toBe(false);
    expect(variable("market_buy_price_apple")).toBe(12);
    expect(variable("market_sell_price_apple")).toBe(8);
    expect(variable("market_money")).toBe(1000);
});

test("sections limit the registered commands", () => {
    const add = vi.spyOn(HashtagCommands, "add").mockImplementation(() => {});
    const getter = vi.spyOn(VariableGetter, "add").mockImplementation(() => {});
    createInventoryHandler({ sections: { money: true } });
    expect(add.mock.calls.map((call) => call[1]?.name)).toEqual(["Change money", "Transfer money"]);
    expect(getter).not.toHaveBeenCalled();
    add.mockRestore();
    getter.mockRestore();
});
