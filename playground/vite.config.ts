import { vitePluginPixivn } from "@drincs/pixi-vn/vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";
// The playground uses the library sources directly, so its plugin too.
import { vitePluginInventory } from "../src/vite/index.ts";

const src = resolve(import.meta.dirname, "../src");

export default defineConfig({
    plugins: [
        react(),
        vitePluginPixivn({ testing: true, characters: "./src/content/characters.ts" }),
        vitePluginInventory({
            items: "./src/content/items.ts",
            shops: "./src/content/shops.ts",
            typeFilePath: "./src/inventory.keys.gen.ts",
        }),
    ],
    resolve: {
        // The library sources live outside the playground: without dedupe they would import the
        // root copy of Pixi'VN, with its own (empty) RegisteredCharacters.
        dedupe: ["@drincs/pixi-vn", "@drincs/pixi-vn-ink"],
        // Exact matches: the subpaths must resolve to their own entry points, so that the whole
        // library shares one registries module (as it does once published).
        alias: [
            { find: /^@drincs\/pixi-vn-inventory$/, replacement: `${src}/index.ts` },
            {
                find: /^@drincs\/pixi-vn-inventory\/registries$/,
                replacement: `${src}/registries/index.ts`,
            },
            { find: /^@drincs\/pixi-vn-inventory\/ink$/, replacement: `${src}/ink/index.ts` },
            { find: /^@\//, replacement: `${src}/` },
        ],
    },
});
