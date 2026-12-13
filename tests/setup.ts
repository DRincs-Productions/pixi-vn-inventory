import { CharacterBaseModel, Game, RegisteredCharacters } from "@drincs/pixi-vn";
import { ItemBaseModel, RegisteredItems, RegisteredShops, ShopBaseModel } from "../src";

export const mc = new CharacterBaseModel("mc", { name: "Liam" });
export const alice = new CharacterBaseModel("alice", { name: "Alice" });
export const bob = new CharacterBaseModel("bob", { name: "Bob" });
RegisteredCharacters.add([mc, alice, bob]);

/** A game-specific item class, as a developer would write it. */
export class LevelItem extends ItemBaseModel {
    constructor(
        id: string,
        props: ConstructorParameters<typeof ItemBaseModel>[1] & { requiredLevel: number },
    ) {
        super(id, props);
        this.requiredLevel = props.requiredLevel;
    }
    readonly requiredLevel: number;
}

export const sword = new LevelItem("sword", {
    name: "Sword",
    value: 120,
    unique: true,
    categories: ["weapons", "steel"],
    requiredLevel: 5,
});
export const shield = new ItemBaseModel("shield", {
    name: "Shield",
    value: 80,
    maxStack: 2,
    categories: ["armor", "steel"],
});
export const apple = { id: "apple", name: "Apple", value: 10, categories: ["food"] };
export const water = { id: "water", name: "Water", value: 5, categories: ["food", "drink"] };
export const key = { id: "key", name: "Key", value: 0, tradable: false };
export const gem = new ItemBaseModel("gem", {
    name: "Gem",
    value: 50,
    unlocked: false,
    categories: ["jewel"],
});
export const dagger = new LevelItem("dagger", {
    name: "Dagger",
    value: 30,
    categories: ["weapons", "steel"],
    requiredLevel: 1,
});
RegisteredItems.add([sword, shield, apple, water, key, gem, dagger]);

export const market = new ShopBaseModel("market", {
    name: "Supermarket",
    initialMoney: 1000,
    products: { apple: 100, water: 50 },
    initialItems: { apple: 20, water: 10 },
});
export const blacksmith = new ShopBaseModel("blacksmith", {
    name: "Blacksmith",
    initialMoney: 500,
    products: { shield: 2 },
    includedCategories: ["steel"],
    categoryTargets: { steel: 3, weapons: 1 },
    categoryInterests: { weapons: 35, steel: 25 },
});
RegisteredShops.add([market, blacksmith]);

Game.init();
