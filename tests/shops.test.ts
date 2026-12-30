import { Game } from "@drincs/pixi-vn";
import { beforeEach, describe, expect, test } from "vitest";
import {
    createSeededRandom,
    failure,
    InventoryError,
    inventory,
    inventoryStateForTests,
    pricing,
    RegisteredItems,
    RegisteredShops,
    ShopBaseModel,
    type ShopProduct,
    type ShopTrade,
} from "./helpers";
import { apple, blacksmith, dagger, gem, LevelItem, market, sword } from "./setup";

beforeEach(() => Game.clear());

describe("registration and initialization", () => {
    test("shop ids cannot collide with characters, catalogs need registered items", () => {
        expect(() => RegisteredShops.add(new ShopBaseModel("mc", { name: "MC shop" }))).toThrow(
            /character/,
        );
        expect(() =>
            RegisteredShops.add(new ShopBaseModel("s1", { name: "S", products: { ghost: 1 } })),
        ).toThrow(InventoryError);
        expect(() => new ShopBaseModel("s2", { name: "S", interest: 120 })).toThrow(/interest/);
        expect(() =>
            RegisteredShops.add(new ShopBaseModel("market", { name: "Other market" })),
        ).toThrow(/already registered/);
    });

    test("the explicit catalog is static", () => {
        expect(() => {
            (market.products as Record<string, number>).apple = 1;
        }).toThrow();
        expect(() => {
            (market as unknown as { products: object }).products = {};
        }).toThrow();
    });

    test("a shop reads as its initial configuration without storing anything", () => {
        expect(market.money).toBe(1000);
        expect(inventory.getQuantity("market", "apple")).toBe(20);
        expect(inventory.exists("market")).toBe(true);
        expect(inventoryStateForTests().owners).toEqual({});
    });

    test("initial values apply once per game, never after depletion", () => {
        inventory.addMoney("mc", 100);
        expect(market.buy("mc", "apple", 2).success).toBe(true);
        expect(inventoryStateForTests().initializedOwners).toContain("market");
        inventory.clear("market");
        expect(market.money).toBe(0);
        expect(inventory.getQuantity("market", "apple")).toBe(0);
        Game.clear();
        expect(market.money).toBe(1000);
        expect(inventory.getQuantity("market", "apple")).toBe(20);
    });
});

describe("pricing", () => {
    test("standard prices with rounding in favor of the shop", () => {
        expect(market.getBuyPrice("apple")).toBe(12);
        expect(market.getSellPrice("apple")).toBe(8);
        expect(market.getBuyPrice("apple", 3)).toBe(36);
        // shield: steel 25% → 80 * 1.25 / 0.75
        expect(blacksmith.getBuyPrice("shield")).toBe(100);
        expect(blacksmith.getSellPrice("shield")).toBe(60);
        // dagger: weapons 35% wins over steel 25% → ceil(40.5), floor(19.5)
        expect(blacksmith.getInterest("dagger")).toBe(35);
        expect(blacksmith.getBuyPrice("dagger")).toBe(41);
        expect(blacksmith.getSellPrice("dagger")).toBe(19);
        expect(pricing.buyUnitPrice(10, 20)).toBe(12);
        expect(pricing.sellUnitPrice(10, 100)).toBe(0);
        expect(pricing.restockUnitCost(0.2)).toBe(1);
    });

    test("prices follow the current value, interest and category percentages", () => {
        apple.value = 20;
        expect(market.getBuyPrice("apple")).toBe(24);
        market.interest = 50;
        expect(market.getBuyPrice("apple")).toBe(30);
        expect(market.getSellPrice("apple")).toBe(10);
        market.setCategoryInterest("food", 10);
        expect(market.getBuyPrice("apple")).toBe(22);
        expect(() => {
            market.interest = -1;
        }).toThrow(InventoryError);
        Game.clear();
        expect(market.getBuyPrice("apple")).toBe(12);
        expect(market.categoryInterests).toEqual({});
    });

    test("items that cannot be traded have no price", () => {
        expect(market.getBuyPrice("sword")).toBeUndefined();
        expect(blacksmith.getBuyPrice("gem")).toBeUndefined();
    });
});

describe("trading", () => {
    test("buy and sell move money and items atomically", () => {
        inventory.addMoney("mc", 100);
        expect(market.buy("mc", "apple", 2).success).toBe(true);
        expect(inventory.get("mc")).toEqual({ money: 76, items: { apple: 2 } });
        expect(market.money).toBe(1024);
        expect(inventory.getQuantity("market", "apple")).toBe(18);
        expect(market.sell("mc", "apple").success).toBe(true);
        expect(inventory.get("mc")).toEqual({ money: 84, items: { apple: 1 } });
        expect(market.money).toBe(1016);
    });

    test("failed trades change nothing", () => {
        inventory.addMoney("mc", 10);
        const before = inventoryStateForTests();
        expect(market.buy("mc", "apple")).toMatchObject({ code: "insufficient_money" });
        expect(market.buy("mc", "apple", 30)).toMatchObject({ code: "insufficient_money" });
        inventory.addMoney("mc", 1000);
        expect(market.buy("mc", "apple", 30)).toMatchObject({ code: "insufficient_quantity" });
        expect(market.buy("mc", "sword")).toMatchObject({ code: "not_in_catalog" });
        expect(market.buy("market", "apple")).toMatchObject({ code: "same_owner" });
        expect(market.buy("ghost", "apple")).toMatchObject({ code: "unknown_owner" });
        expect(market.sell("mc", "apple")).toMatchObject({ code: "insufficient_quantity" });
        expect(market.buyItems("mc", { apple: 1, water: 99 }).success).toBe(false);
        expect(inventoryStateForTests().owners.market).toBeUndefined();
        expect(inventory.getMoney("mc")).toBe(before.owners.mc.money + 1000);
    });

    test("locked and non-tradable items cannot be traded", () => {
        inventory.addItems("mc", { gem: 1, key: 1 });
        blacksmith.includeCategory("jewel");
        expect(blacksmith.sell("mc", "gem")).toMatchObject({ code: "item_locked" });
        expect(blacksmith.canSell("mc", "key")).toMatchObject({ code: "item_not_tradable" });
        gem.unlocked = true;
        blacksmith.setCategoryTarget("jewel", 1);
        expect(blacksmith.sell("mc", "gem").success).toBe(true);
    });

    test("the shop buys only up to its target", () => {
        inventory.addItems("mc", { shield: 2 });
        expect(blacksmith.canSell("mc", "shield", 2).success).toBe(true);
        expect(blacksmith.sell("mc", "shield", 2).success).toBe(true);
        inventory.addItem("mc", "shield");
        expect(blacksmith.sell("mc", "shield")).toMatchObject({ code: "target_exceeded" });
        // category target: the highest matching one (steel 3 > weapons 1)
        expect(blacksmith.getTarget("dagger")).toBe(3);
        // without any target, eligible items are sold but never bought
        blacksmith.includeCategory("food");
        expect(blacksmith.getTarget("apple")).toBe(0);
    });

    test("customer limits apply (maxStack, unique)", () => {
        inventory.addMoney("mc", 10_000);
        inventory.addItem("mc", "shield", 2);
        inventory.setQuantity("blacksmith", "shield", 1);
        expect(blacksmith.buy("mc", "shield")).toMatchObject({ code: "max_stack_exceeded" });
        expect(inventory.getMoney("mc")).toBe(10_000);
    });

    test("batch trades are all or nothing", () => {
        inventory.addMoney("mc", 1000);
        expect(market.buyItems("mc", { apple: 2, water: 3 }).success).toBe(true);
        expect(inventory.get("mc").items).toEqual({ apple: 2, water: 3 });
        expect(inventory.getMoney("mc")).toBe(1000 - 24 - 18);
        expect(market.sellItems("mc", { apple: 2, water: 4 }).success).toBe(false);
        expect(inventory.get("mc").items).toEqual({ apple: 2, water: 3 });
    });
});

describe("category rules", () => {
    test("included categories add items; exclusions win, even over the explicit catalog", () => {
        const ids = () =>
            blacksmith
                .getEffectiveCatalog()
                .map((entry) => entry.id)
                .sort();
        expect(ids()).toEqual(["dagger", "shield", "sword"]);
        blacksmith.excludeCategory("weapons");
        expect(ids()).toEqual(["shield"]);
        blacksmith.excludedCategories = ["armor"];
        expect(ids()).toEqual(["dagger", "sword"]);
        expect(blacksmith.isEligible("shield")).toBe(false);
    });

    test("an item with several matching categories appears once", () => {
        blacksmith.includedCategories = ["steel", "weapons"];
        const catalog = blacksmith.getEffectiveCatalog().map((entry) => entry.id);
        expect(catalog.filter((id) => id === "sword")).toHaveLength(1);
    });

    test("excluded stock is kept but not offered or traded", () => {
        inventory.addMoney("mc", 1000);
        inventory.setQuantity("blacksmith", "dagger", 2);
        blacksmith.excludeCategory("weapons");
        expect(inventory.getQuantity("blacksmith", "dagger")).toBe(2);
        expect(blacksmith.getItems().map((p) => p.id)).not.toContain("dagger");
        expect(blacksmith.buy("mc", "dagger")).toMatchObject({ code: "not_in_catalog" });
        expect(blacksmith.getMissingItems().map((m) => m.id)).not.toContain("dagger");
    });

    test("item category changes update eligibility immediately", () => {
        expect(blacksmith.isEligible("apple")).toBe(false);
        apple.categories = ["food", "steel"];
        expect(blacksmith.isEligible("apple")).toBe(true);
        expect(blacksmith.getInterest("apple")).toBe(25);
    });

    test("category settings are saved, restored and reset", async () => {
        blacksmith.excludeCategory("weapons");
        blacksmith.setCategoryInterest("armor", 50);
        const save = await Game.exportGameState();
        Game.clear();
        expect(blacksmith.excludedCategories).toEqual([]);
        await Game.restoreGameState(save);
        expect(blacksmith.excludedCategories).toEqual(["weapons"]);
        expect(blacksmith.includedCategories).toEqual(["steel"]);
        expect(blacksmith.getInterest("shield")).toBe(50);
    });
});

describe("listing filters and custom eligibility", () => {
    const playerLevel = { value: 1 };
    const forPlayerLevel = (product: ShopProduct) =>
        !(product.item instanceof LevelItem) || product.item.requiredLevel <= playerLevel.value;

    test("listings: in stock by default, predicates can only narrow", () => {
        inventory.setQuantities("blacksmith", { sword: 1, dagger: 1 });
        expect(
            blacksmith
                .getItems()
                .map((p) => p.id)
                .sort(),
        ).toEqual(["dagger", "sword"]);
        expect(blacksmith.getItems({ predicate: forPlayerLevel }).map((p) => p.id)).toEqual([
            "dagger",
        ]);
        expect(blacksmith.getItems({ predicate: () => true }).map((p) => p.id)).not.toContain(
            "apple",
        );
        expect(blacksmith.getItems({ includeOutOfStock: true }).map((p) => p.id)).toContain(
            "shield",
        );
        expect(blacksmith.getItems({ categories: "armor", includeOutOfStock: true })).toHaveLength(
            1,
        );
        // the same predicate works for every shop
        expect(market.getItems({ predicate: forPlayerLevel })).toHaveLength(2);
    });

    test("validateTrade is enforced by preflight and commit, single and batch", () => {
        class LevelShop extends ShopBaseModel {
            override validateTrade(trade: ShopTrade) {
                if (trade.type !== "buy") return undefined;
                for (const id of Object.keys(trade.items)) {
                    const item = RegisteredItems.get(id);
                    if (item instanceof LevelItem && item.requiredLevel > playerLevel.value) {
                        return failure("trade_rejected", `Level ${item.requiredLevel} required.`);
                    }
                }
                return undefined;
            }
        }
        const armory = new LevelShop("armory", {
            name: "Armory",
            initialItems: { dagger: 2 },
            includedCategories: ["weapons"],
            categoryTargets: { weapons: 2 },
        });
        RegisteredShops.add(armory);
        inventory.setQuantity("armory", "sword", 1);
        inventory.addMoney("mc", 1000);
        expect(armory.canBuy("mc", "sword")).toMatchObject({ code: "trade_rejected" });
        expect(armory.buy("mc", "sword")).toMatchObject({ code: "trade_rejected" });
        expect(armory.buyItems("mc", { dagger: 1, sword: 1 })).toMatchObject({
            code: "trade_rejected",
        });
        expect(inventory.getMoney("mc")).toBe(1000);
        expect(armory.buy("mc", "dagger").success).toBe(true);
        // built-in rules still apply
        expect(armory.buy("mc", "apple")).toMatchObject({ code: "not_in_catalog" });
        playerLevel.value = 5;
        expect(armory.buy("mc", "sword").success).toBe(true);
        expect(inventory.findOwners("sword")).toEqual(["mc"]);
    });
});

describe("restocking", () => {
    test("missing items respect targets, maxStack and uniqueness", () => {
        expect(blacksmith.getMissingItems()).toEqual([
            { id: "shield", missing: 2 },
            { id: "sword", missing: 1 },
            { id: "dagger", missing: 3 },
        ]);
        inventory.addItem("mc", "sword");
        expect(blacksmith.getMissingItems().map((m) => m.id)).not.toContain("sword");
    });

    test("buys toward targets with its own money at the item value", () => {
        const result = blacksmith.restock({ random: createSeededRandom(1) });
        expect(result).toMatchObject({
            success: true,
            spent: 370,
            purchased: { shield: 2, sword: 1, dagger: 3 },
        });
        expect(blacksmith.money).toBe(130);
        expect(blacksmith.getMissingItems()).toEqual([]);
        // nothing left to do
        expect(blacksmith.restock()).toMatchObject({ success: true, spent: 0 });
    });

    test("spends money down to zero but never below", () => {
        inventory.setMoney("blacksmith", 100);
        const result = blacksmith.restock({ random: createSeededRandom(7) });
        expect(result.success).toBe(true);
        expect(blacksmith.money).toBeGreaterThanOrEqual(0);
        expect(blacksmith.money).toBe(100 - result.spent);
        // nothing affordable remains
        expect(blacksmith.getRestockCandidates()).toEqual([]);
    });

    test("the same seed gives the same result", () => {
        inventory.setMoney("blacksmith", 150);
        const first = blacksmith.restock({ random: createSeededRandom(42) });
        Game.clear();
        inventory.setMoney("blacksmith", 150);
        const second = blacksmith.restock({ random: createSeededRandom(42) });
        expect(second).toEqual(first);
    });

    test("locked, non-tradable and zero-cost items are never restocked", () => {
        RegisteredItems.add({ id: "freebie", name: "Freebie", value: 0 });
        const shop = new ShopBaseModel("bazaar", {
            name: "Bazaar",
            initialMoney: 1000,
            products: { freebie: 5, gem: 5, key: 5, apple: 1 },
        });
        RegisteredShops.add(shop);
        const result = shop.restock();
        expect(result.purchased).toEqual({ apple: 1 });
        expect(shop.money).toBe(990);
    });

    test("restockAllShops honors overrides and isolates failures", () => {
        class BrokenShop extends ShopBaseModel {
            override restock(): never {
                throw new Error("broken");
            }
        }
        class CustomShop extends ShopBaseModel {
            override restock() {
                const result = inventory.addItem(this.id, "apple", 1);
                return { ...result, purchased: { apple: 1 }, spent: 0 };
            }
        }
        RegisteredShops.add([
            new BrokenShop("broken", { name: "Broken" }),
            new CustomShop("custom", { name: "Custom" }),
        ]);
        const results = inventory.restockAllShops({ random: createSeededRandom(3) });
        expect(results.broken).toMatchObject({ success: false, code: "exception" });
        expect(results.custom).toMatchObject({ success: true, purchased: { apple: 1 } });
        expect(results.blacksmith.success).toBe(true);
        expect(results.market).toMatchObject({ success: true, spent: 1000 });
        expect(inventory.getQuantity("market", "apple")).toBe(100);
        expect(inventory.restockShop("ghost")).toMatchObject({ code: "unknown_shop" });
    });

    test("restocking a unique item checks the whole game", () => {
        const second = new ShopBaseModel("forge", {
            name: "Forge",
            initialMoney: 1000,
            products: { sword: 1 },
        });
        RegisteredShops.add(second);
        expect(second.restock().purchased).toEqual({ sword: 1 });
        expect(blacksmith.restock().purchased.sword).toBeUndefined();
        expect(inventory.getTotalQuantity("sword")).toBe(1);
        expect(sword.id).toBe("sword");
        expect(dagger.id).toBe("dagger");
    });
});
