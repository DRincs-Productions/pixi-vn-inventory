import { narration, newLabel } from "@drincs/pixi-vn";
import { inventory } from "@drincs/pixi-vn-inventory";
import { stall } from "./shops";

export const startLabel = newLabel("start", [
    () => {
        narration.dialogue = { character: "alice", text: "Welcome! You have 200 coins and an old key." };
    },
    () => {
        inventory.transferMoney("mc", "alice", 20);
        narration.dialogue = { character: "alice", text: "...and I keep 20 coins for the tour. Go shopping!" };
    },
    () => {
        narration.dialogue = "Use the panels on the right to trade, restock and change rules.";
    },
]);

/** Acceptance scenario: two setup steps, then a purchase. */
export const purchaseLabel = newLabel("purchase_scenario", [
    () => {
        inventory.setMoney("mc", 100);
        narration.dialogue = "Setup 1: you have 100 coins, the stall has 2 apples and 0 coins.";
    },
    () => {
        narration.dialogue = "Setup 2: next step buys one apple.";
    },
    () => {
        stall.buy("mc", "apple");
        narration.dialogue = "Purchase: you bought an apple for 12 coins. Save now.";
    },
    () => {
        narration.dialogue = "After the purchase.";
    },
]);
