import {
    failure,
    RegisteredItems,
    RegisteredShops,
    ShopBaseModel,
    type ShopProduct,
    type ShopTrade,
} from "@drincs/pixi-vn-inventory";
import { player } from "./characters";
import { GameItem } from "./items";

/** A presentation filter shared by every shop: hide items above the player's level. */
export const forPlayerLevel = (product: ShopProduct) =>
    !(product.item instanceof GameItem) || product.item.requiredLevel <= player.level;

/** The game's own base shop: a hard level rule, on top of the built-in checks. */
export class GameShop extends ShopBaseModel {
    override validateTrade(trade: ShopTrade) {
        if (trade.type !== "buy") return undefined;
        for (const id of Object.keys(trade.items)) {
            const item = RegisteredItems.get(id);
            if (item instanceof GameItem && item.requiredLevel > player.level) {
                return failure("trade_rejected", `You need level ${item.requiredLevel} for ${item.name}.`);
            }
        }
        return undefined;
    }
}

export const market = new GameShop("market", {
    name: "Supermarket",
    initialMoney: 1000,
    products: { apple: 100, water: 50 },
    initialItems: { apple: 20, water: 10 },
    includedCategories: ["food"],
    categoryTargets: { food: 30 },
});
export const blacksmith = new GameShop("blacksmith", {
    name: "Blacksmith",
    initialMoney: 500,
    products: { shield: 2 },
    initialItems: { dagger: 1 },
    includedCategories: ["steel"],
    categoryTargets: { steel: 3, weapons: 1 },
    categoryInterests: { weapons: 35, steel: 25 },
});
/** A shop with no money and two apples: the save/load acceptance scenario. */
export const stall = new GameShop("stall", {
    name: "Fruit stall",
    products: { apple: 5 },
    initialItems: { apple: 2 },
});
RegisteredShops.add([market, blacksmith, stall]);
