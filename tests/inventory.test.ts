import { Game } from "@drincs/pixi-vn";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { type InventoryChangeEvent, inventory, inventoryStateForTests } from "./helpers";
import { gem, sword } from "./setup";

let events: InventoryChangeEvent[] = [];
let remove: () => void;
beforeEach(() => {
    Game.clear();
    events = [];
    remove = inventory.addOnChange((event) => events.push(event));
});
afterEach(() => remove());

describe("lazy state", () => {
    test("reads and unused owners create no entry", () => {
        expect(inventory.get("mc")).toEqual({ money: 0, items: {} });
        expect(inventory.getQuantity("mc", "apple")).toBe(0);
        expect(inventory.getMoney("alice")).toBe(0);
        expect(inventory.exists("mc")).toBe(false);
        expect(inventory.canAddItem("mc", "apple").success).toBe(true);
        expect(inventoryStateForTests().owners).toEqual({});
    });

    test("failed, no-op and nonexistent removals create no entry", () => {
        expect(inventory.addItem("mc", "apple", 0).success).toBe(true);
        expect(inventory.addMoney("mc", 0).success).toBe(true);
        expect(inventory.removeItem("mc", "apple").success).toBe(false);
        expect(inventory.addItem("mc", "nope").success).toBe(false);
        expect(inventory.addItem("nobody", "apple").success).toBe(false);
        expect(inventoryStateForTests().owners).toEqual({});
        expect(events).toEqual([]);
    });

    test("writes create entries, empty ones are pruned", () => {
        inventory.addItem("mc", "apple", 2);
        expect(inventoryStateForTests().owners.mc).toEqual({ money: 0, items: { apple: 2 } });
        inventory.removeItem("mc", "apple", 2);
        expect(inventoryStateForTests().owners.mc).toBeUndefined();
        expect(events.map((e) => e.changes.map((c) => c.type))).toEqual([
            ["created", "items"],
            ["items", "removed"],
        ]);
    });
});

describe("validation", () => {
    test("owner, item, quantity and amount inputs", () => {
        expect(inventory.addItem("mc", "apple", -1)).toMatchObject({ code: "invalid_quantity" });
        expect(inventory.addItem("mc", "apple", 1.5)).toMatchObject({ code: "invalid_quantity" });
        expect(inventory.addItem("ghost", "apple")).toMatchObject({ code: "unknown_owner" });
        expect(inventory.addItem("mc", "ghost")).toMatchObject({ code: "unknown_item" });
        expect(inventory.addMoney("mc", 1.5)).toMatchObject({ code: "invalid_amount" });
        expect(inventory.addMoney("mc", Number.POSITIVE_INFINITY)).toMatchObject({
            code: "invalid_amount",
        });
        expect(inventory.removeMoney("mc", 1)).toMatchObject({ code: "insufficient_money" });
        inventory.setMoney("mc", Number.MAX_SAFE_INTEGER);
        expect(inventory.addMoney("mc", 1)).toMatchObject({ code: "overflow" });
    });

    test("maxStack is per inventory", () => {
        expect(inventory.addItem("mc", "shield", 3)).toMatchObject({
            code: "max_stack_exceeded",
        });
        expect(inventory.addItem("mc", "shield", 2).success).toBe(true);
        expect(inventory.addItem("alice", "shield", 2).success).toBe(true);
        expect(inventory.getAvailableCapacity("mc", "shield")).toBe(0);
        expect(inventory.getAvailableCapacity("bob", "shield")).toBe(2);
        expect(inventory.getAvailableCapacity("bob", "apple")).toBe(Number.POSITIVE_INFINITY);
    });

    test("unique items exist once in the whole game", () => {
        expect(inventory.addItem("mc", "sword", 2)).toMatchObject({ code: "unique_violation" });
        expect(inventory.addItem("mc", "sword").success).toBe(true);
        expect(inventory.addItem("alice", "sword")).toMatchObject({ code: "unique_violation" });
        expect(inventory.setQuantity("alice", "sword", 1)).toMatchObject({
            code: "unique_violation",
        });
        // a transfer does not create a second unit
        expect(inventory.transferItem("mc", "alice", "sword").success).toBe(true);
        expect(inventory.findOwners("sword")).toEqual(["alice"]);
        expect(inventory.getAvailableCapacity("mc", "sword")).toBe(0);
    });

    test("non-tradable and locked items can be transferred", () => {
        inventory.addItems("mc", { key: 1, gem: 1 });
        expect(inventory.transferItems("mc", "alice", { key: 1, gem: 1 }).success).toBe(true);
        expect(inventory.getQuantity("alice", "gem")).toBe(1);
    });

    test("transfers to the same owner are rejected", () => {
        inventory.addItem("mc", "apple");
        expect(inventory.transferItem("mc", "mc", "apple")).toMatchObject({ code: "same_owner" });
        expect(inventory.transferMoney("mc", "mc", 0)).toMatchObject({ code: "same_owner" });
    });
});

describe("batches and atomicity", () => {
    test("a failing batch changes nothing", () => {
        inventory.addItems("mc", { apple: 2, water: 1 });
        events = [];
        expect(inventory.removeItems("mc", { apple: 1, water: 5 }).success).toBe(false);
        expect(inventory.addItems("mc", { apple: 1, shield: 9 }).success).toBe(false);
        expect(inventory.transferItems("mc", "alice", { apple: 1, water: 2 }).success).toBe(false);
        expect(inventory.get("mc").items).toEqual({ apple: 2, water: 1 });
        expect(inventory.exists("alice")).toBe(false);
        expect(events).toEqual([]);
    });

    test("transfers conserve assets", () => {
        inventory.addMoney("mc", 100);
        inventory.addItems("mc", { apple: 3 });
        const total = inventory.getTotalMoney();
        inventory.transferMoney("mc", "alice", 40);
        inventory.transferItem("mc", "alice", "apple", 2);
        expect(inventory.getTotalMoney()).toBe(total);
        expect(inventory.getMoney("alice")).toBe(40);
        expect(inventory.getTotalQuantity("apple")).toBe(3 + 20); // + market initial stock
    });

    test("transferAll moves money and items, all or nothing", () => {
        inventory.addMoney("mc", 10);
        inventory.addItems("mc", { apple: 1, shield: 2 });
        inventory.addItem("alice", "shield", 1);
        expect(inventory.transferAll("mc", "alice")).toMatchObject({ code: "max_stack_exceeded" });
        expect(inventory.getMoney("mc")).toBe(10);
        inventory.removeItem("alice", "shield");
        expect(inventory.transferAll("mc", "alice").success).toBe(true);
        expect(inventory.exists("mc")).toBe(false);
        expect(inventory.get("alice")).toEqual({ money: 10, items: { apple: 1, shield: 2 } });
    });

    test("clear operations", () => {
        inventory.addMoney("mc", 10);
        inventory.addItem("mc", "apple");
        inventory.clearItems("mc");
        expect(inventory.get("mc")).toEqual({ money: 10, items: {} });
        inventory.clearMoney("mc");
        expect(inventory.exists("mc")).toBe(false);
        inventory.addItem("alice", "apple");
        inventory.clearAll();
        expect(inventory.getOwners()).toEqual([]);
        // shops are not re-initialized after being cleared
        expect(inventory.getMoney("market")).toBe(0);
    });
});

describe("reads", () => {
    test("snapshots are detached", () => {
        inventory.addItem("mc", "apple", 2);
        const snapshot = inventory.get("mc");
        snapshot.items.apple = 99;
        snapshot.money = 99;
        expect(inventory.get("mc")).toEqual({ money: 0, items: { apple: 2 } });
        const all = inventory.getAll();
        all.mc.items.apple = 50;
        expect(inventory.getQuantity("mc", "apple")).toBe(2);
    });

    test("locked items are hidden from listings and statistics, not from id reads", () => {
        inventory.addItems("mc", { apple: 1, gem: 2 });
        expect(inventory.get("mc").items).toEqual({ apple: 1 });
        expect(inventory.get("mc", { includeLocked: true }).items).toEqual({ apple: 1, gem: 2 });
        expect(inventory.getItems("mc").map((i) => i.id)).toEqual(["apple"]);
        expect(inventory.getQuantity("mc", "gem")).toBe(2);
        expect(inventory.hasItem("mc", "gem", 2)).toBe(true);
        expect(inventory.getItemCount("mc")).toBe(1);
        expect(inventory.getItemCount("mc", { includeLocked: true })).toBe(3);
        expect(inventory.getTotalValue("mc")).toBe(10);
        expect(inventory.getTotalValue("mc", { includeLocked: true })).toBe(110);
        // unlocking makes the stock visible again; relocking keeps it
        gem.unlocked = true;
        expect(inventory.get("mc").items).toEqual({ apple: 1, gem: 2 });
        gem.unlocked = false;
        expect(inventory.getQuantity("mc", "gem")).toBe(2);
        expect(inventory.isEmpty("bob")).toBe(true);
    });

    test("filters: flags, categories (any/all) and predicates", () => {
        inventory.addItems("mc", { apple: 1, water: 2, sword: 1, dagger: 1, key: 1, shield: 1 });
        const ids = (filter: Parameters<typeof inventory.getItems>[1]) =>
            inventory
                .getItems("mc", filter)
                .map((i) => i.id)
                .sort();
        expect(ids({ tradable: false })).toEqual(["key"]);
        expect(ids({ unique: true })).toEqual(["sword"]);
        expect(ids({ categories: "food" })).toEqual(["apple", "water"]);
        expect(ids({ categories: ["weapons", "steel"] })).toEqual(["dagger", "shield", "sword"]);
        expect(ids({ categories: ["weapons", "steel"], categoryMatch: "all" })).toEqual([
            "dagger",
            "sword",
        ]);
        expect(ids({ categories: "steel", unique: false })).toEqual(["dagger", "shield"]);
        expect(ids({ predicate: (_item, quantity) => quantity > 1 })).toEqual(["water"]);
        expect(
            ids({ predicate: (item) => (item as { requiredLevel?: number }).requiredLevel === 5 }),
        ).toEqual(["sword"]);
        expect(ids(undefined)).toEqual(["apple", "dagger", "key", "shield", "sword", "water"]);
        // changing categories changes queries, never the stock
        sword.removeCategory("steel");
        expect(ids({ categories: "steel" })).toEqual(["dagger", "shield"]);
        expect(inventory.getQuantity("mc", "sword")).toBe(1);
    });

    test("statistics", () => {
        inventory.addMoney("mc", 7);
        inventory.addItems("mc", { apple: 2, water: 1 });
        expect(inventory.getDistinctItemCount("mc")).toBe(2);
        expect(inventory.getItemCount("mc")).toBe(3);
        expect(inventory.getTotalValue("mc")).toBe(25);
        expect(inventory.getNetWorth("mc")).toBe(32);
        expect(inventory.hasItems("mc", { apple: 2, water: 1 })).toBe(true);
        expect(inventory.hasItems("mc", { apple: 3 })).toBe(false);
        expect(inventory.hasMoney("mc", 7)).toBe(true);
        expect(inventory.findOwners("apple").sort()).toEqual(["market", "mc"]);
    });
});

describe("transactions", () => {
    test("commit everything together, with one event", () => {
        inventory.addItems("mc", { apple: 3, water: 2 });
        inventory.addMoney("mc", 60);
        events = [];
        const result = inventory.transaction(() => {
            inventory.removeItem("mc", "apple", 3);
            inventory.removeItem("mc", "water", 2);
            inventory.removeMoney("mc", 50);
            // operations see the staged state
            expect(inventory.getMoney("mc")).toBe(10);
            inventory.addItem("mc", "dagger");
        });
        expect(result.success).toBe(true);
        expect(inventory.get("mc")).toEqual({ money: 10, items: { dagger: 1 } });
        expect(events).toHaveLength(1);
        expect(events[0].reason).toBe("commit");
    });

    test("an ignored failure rolls back everything", () => {
        inventory.addMoney("mc", 10);
        events = [];
        const result = inventory.transaction(() => {
            inventory.addItem("alice", "apple", 5); // would create alice
            inventory.removeMoney("mc", 50); // fails, result ignored
            inventory.addItem("mc", "apple"); // skipped: transaction aborted
        });
        expect(result).toMatchObject({ success: false, code: "insufficient_money" });
        expect(inventory.exists("alice")).toBe(false);
        expect(inventory.get("mc")).toEqual({ money: 10, items: {} });
        expect(events).toEqual([]);
    });

    test("a returned failure rolls back", () => {
        const result = inventory.transaction(() => {
            inventory.addItem("mc", "apple");
            return { success: false, code: "trade_rejected", message: "no" };
        });
        expect(result).toMatchObject({ code: "trade_rejected" });
        expect(inventory.exists("mc")).toBe(false);
    });

    test("an exception rolls back and is re-thrown", () => {
        expect(() =>
            inventory.transaction(() => {
                inventory.addItem("mc", "apple");
                throw new Error("boom");
            }),
        ).toThrow("boom");
        expect(inventory.exists("mc")).toBe(false);
        expect(inventory.inTransaction()).toBe(false);
    });

    test("async callbacks are refused", () => {
        const result = inventory.transaction(async () => {
            inventory.addItem("mc", "apple");
        });
        expect(result).toMatchObject({ code: "async_transaction" });
        expect(inventory.exists("mc")).toBe(false);
    });

    test("nested transactions join the outer one", () => {
        const result = inventory.transaction(() => {
            inventory.addItem("mc", "apple");
            const inner = inventory.transaction(() => {
                inventory.addItem("alice", "apple");
            });
            expect(inner.success).toBe(true);
            inventory.removeItem("bob", "apple");
        });
        expect(result.success).toBe(false);
        expect(inventory.exists("mc")).toBe(false);
        expect(inventory.exists("alice")).toBe(false);
    });

    test("preflight checks never change the state, even inside a transaction", () => {
        inventory.transaction(() => {
            inventory.addItem("mc", "apple", 2);
            expect(inventory.canRemoveItem("mc", "apple", 2).success).toBe(true);
            expect(inventory.canRemoveItem("mc", "apple", 3).success).toBe(false);
            expect(inventory.getQuantity("mc", "apple")).toBe(2);
            // a failed check does not abort the transaction
            expect(inventory.addItem("mc", "apple").success).toBe(true);
        });
        expect(inventory.getQuantity("mc", "apple")).toBe(3);
        expect(
            inventory.canTransaction(() => {
                inventory.removeItem("mc", "apple", 3);
                inventory.addItem("mc", "sword");
            }).success,
        ).toBe(true);
        expect(inventory.getQuantity("mc", "sword")).toBe(0);
    });
});

describe("validation of existing state", () => {
    test("a valid game has no issues", () => {
        inventory.addItem("mc", "sword");
        expect(inventory.validateAll()).toEqual([]);
        expect(inventory.validate("mc")).toEqual([]);
    });
});
