import { CharacterBaseModel, RegisteredCharacters } from "@drincs/pixi-vn";

export const mc = new CharacterBaseModel("mc", { name: "Player", color: "#4a8" });
export const alice = new CharacterBaseModel("alice", { name: "Alice", color: "#c55" });
RegisteredCharacters.add([mc, alice]);

/** The player's level: game-specific state, kept in the game (not in the library). */
export const player = { level: 1 };
