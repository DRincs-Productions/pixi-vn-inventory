import { ItemBaseModel, type ItemBaseModelProps, RegisteredItems } from "@drincs/pixi-vn-inventory";

/** A game-specific item class: the library knows nothing about levels. */
export class GameItem extends ItemBaseModel {
    constructor(id: string, props: ItemBaseModelProps & { requiredLevel?: number }) {
        super(id, props);
        this.requiredLevel = props.requiredLevel ?? 0;
    }
    readonly requiredLevel: number;
}

RegisteredItems.add([
    new GameItem("apple", { name: "Apple", value: 10, categories: ["food"], icon: "🍎" }),
    new GameItem("water", { name: "Water", value: 5, categories: ["food", "drink"], icon: "💧" }),
    new GameItem("bread", { name: "Bread", value: 7, categories: ["food"], icon: "🍞" }),
    new GameItem("sword", {
        name: "Legendary sword",
        value: 120,
        unique: true,
        categories: ["weapons", "steel"],
        requiredLevel: 3,
        icon: "🗡️",
    }),
    new GameItem("dagger", {
        name: "Dagger",
        value: 30,
        categories: ["weapons", "steel"],
        requiredLevel: 1,
        icon: "🔪",
    }),
    new GameItem("shield", {
        name: "Shield",
        value: 80,
        maxStack: 2,
        categories: ["armor", "steel"],
        icon: "🛡️",
    }),
    new GameItem("gem", { name: "Gem", value: 50, unlocked: false, categories: ["jewel"], icon: "💎" }),
    new GameItem("key", { name: "Old key", value: 0, tradable: false, icon: "🗝️" }),
]);
