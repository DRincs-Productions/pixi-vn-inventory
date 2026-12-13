import { Game } from "@drincs/pixi-vn";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./content";

const root = document.getElementById("root");
if (!root) throw new Error("root element not found");

// The playground has no canvas content: only the narration, inventory and shop logic.
Game.init().then(() => {
    Game.testing.setProps({});
    createRoot(root).render(<App />);
});
