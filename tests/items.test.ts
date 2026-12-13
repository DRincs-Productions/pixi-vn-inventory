import { Game } from "@drincs/pixi-vn";
import { beforeEach, describe, expect, test } from "vitest";
import { inventory, type Item, ItemBaseModel, InventoryError, RegisteredItems } from "../src";
import { apple, gem, LevelItem, sword } from "./setup";

beforeEach(() => Game.clear());

describe("registration", () => {
    test("plain objects, classes and subclasses keep identity and behavior", () => {
        expect(RegisteredItems.get("apple")).toBe(apple);
        const registered = RegisteredItems.get<LevelItem>("sword");
        expect(registered).toBe(sword);
        expect(registered).toBeInstanceOf(LevelItem);
        expect(registered?.requiredLevel).toBe(5);
        expect(registered?.hasCategory("steel")).toBe(true);

        class Custom implements Item {
            readonly id = "custom_item";
            readonly name = "Custom";
            value = 3;
            describe() {
                return `${this.name}:${this.value}`;
            }
        }
        const custom = new Custom();
        RegisteredItems.add(custom);
        expect(RegisteredItems.get<Custom>("custom_item")?.describe()).toBe("Custom:3");
        custom.value = 4;
        expect(custom.describe()).toBe("Custom:4");
    });

    test("defaults apply to plain objects", () => {
        expect(RegisteredItems.getProperties("apple")).toMatchObject({
            unique: false,
            tradable: true,
            maxStack: undefined,
            unlocked: true,
            categories: ["food"],
        });
        expect(RegisteredItems.getProperties("key")?.categories).toEqual([]);
    });

    test("bulk registration, lookup and listing", () => {
        const a = { id: "bulk_a", name: "A", value: 1 };
        const b = { id: "bulk_b", name: "B", value: 2 };
        RegisteredItems.add([a], b);
        expect(RegisteredItems.has("bulk_a")).toBe(true);
        expect(RegisteredItems.keys()).toContain("bulk_b");
        expect(RegisteredItems.values()).toContain(b);
        // the same object can be registered twice
        RegisteredItems.add(a);
    });

    test("different definitions with the same id are rejected", () => {
        expect(() => RegisteredItems.add({ id: "apple", name: "Other", value: 1 })).toThrow(
            InventoryError,
        );
    });

    test("invalid definitions are rejected", () => {
        expect(() => RegisteredItems.add({ id: "", name: "x", value: 1 })).toThrow(/non-empty/);
        expect(() => RegisteredItems.add({ id: "neg", name: "x", value: -1 })).toThrow(/value/);
        expect(() => RegisteredItems.add({ id: "nan", name: "x", value: Number.NaN })).toThrow();
        expect(() =>
            RegisteredItems.add({ id: "ms", name: "x", value: 1, maxStack: 0 }),
        ).toThrow(/maxStack/);
        expect(() =>
            RegisteredItems.add({ id: "ms2", name: "x", value: 1, maxStack: 1.5 }),
        ).toThrow(/maxStack/);
        expect(() =>
            RegisteredItems.add({ id: "un", name: "x", value: 1, unique: "yes" as never }),
        ).toThrow(/boolean/);
        expect(() =>
            RegisteredItems.add({ id: "cat", name: "x", value: 1, categories: [""] }),
        ).toThrow(/categories/);
        expect(() => new ItemBaseModel("bad", { name: "x", value: -5 })).toThrow(InventoryError);
        expect(RegisteredItems.has("neg")).toBe(false);
    });

    test("registration does not create stock", () => {
        RegisteredItems.add({ id: "fresh", name: "Fresh", value: 1 });
        expect(inventory.getTotalQuantity("fresh")).toBe(0);
        expect(inventory.getOwners()).not.toContain("mc");
    });
});

describe("mutable properties", () => {
    test("value, unlocked and categories are validated", () => {
        expect(() => {
            apple.value = -1;
        }).toThrow(InventoryError);
        expect(() => {
            (sword as { unlocked: unknown }).unlocked = "no";
        }).toThrow(InventoryError);
        expect(() => {
            apple.categories = ["", "x"];
        }).toThrow(InventoryError);
        expect(apple.value).toBe(10);
    });

    test("static properties cannot change", () => {
        expect(() => {
            (apple as { id: string }).id = "pear";
        }).toThrow();
        expect(() => {
            (apple as { name: string }).name = "Pear";
        }).toThrow();
        expect(apple.id).toBe("apple");
    });

    test("changes are reset on a new game", () => {
        apple.value = 15;
        sword.unlocked = false;
        sword.addCategory("legendary");
        expect(apple.value).toBe(15);
        expect(sword.categories).toEqual(["weapons", "steel", "legendary"]);
        Game.clear();
        expect(apple.value).toBe(10);
        expect(sword.unlocked).toBe(true);
        expect(sword.categories).toEqual(["weapons", "steel"]);
    });

    test("categories cannot be changed in place and duplicates count once", () => {
        expect(() => (apple.categories as string[]).push("x")).toThrow();
        expect(() => (sword.categories as string[]).push("x")).toThrow();
        apple.categories = ["food", "fruit", "food"];
        expect(apple.categories).toEqual(["food", "fruit"]);
        sword.removeCategory("weapons");
        expect(sword.categories).toEqual(["steel"]);
    });

    test("changes are saved and restored", async () => {
        apple.value = 12;
        gem.unlocked = true;
        apple.categories = ["food", "fruit"];
        const save = await Game.exportGameState();
        Game.clear();
        expect(apple.value).toBe(10);
        await Game.restoreGameState(save);
        expect(apple.value).toBe(12);
        expect(gem.unlocked).toBe(true);
        expect(apple.categories).toEqual(["food", "fruit"]);
        // only changed values are saved, by id
        expect(save.inventory?.items.apple).toEqual({ value: 12, categories: ["food", "fruit"] });
    });
});

describe("category lookup", () => {
    test("any and all matching, without duplicates", () => {
        const any = RegisteredItems.values({ categories: ["weapons", "steel"] }).map((i) => i.id);
        expect(any.sort()).toEqual(["dagger", "shield", "sword"]);
        const all = RegisteredItems.values({
            categories: ["weapons", "steel"],
            categoryMatch: "all",
        }).map((i) => i.id);
        expect(all.sort()).toEqual(["dagger", "sword"]);
    });

    test("membership changes update lookups immediately", () => {
        expect(RegisteredItems.values({ categories: "fruit" })).toEqual([]);
        apple.categories = ["food", "fruit"];
        expect(RegisteredItems.values({ categories: "fruit" })).toEqual([apple]);
    });

    test("custom predicates see custom properties", () => {
        const lowLevel = RegisteredItems.values<LevelItem>({
            predicate: (item) => item instanceof LevelItem && item.requiredLevel <= 2,
        });
        expect(lowLevel.map((i) => i.id)).toEqual(["dagger"]);
    });
});
