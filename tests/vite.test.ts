import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { getInventoryGameInfo } from "../src/registries";
import { vitePluginInventory, writeTypeFile } from "../src/vite";

const dirs: string[] = [];
afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function tempFile() {
    const dir = mkdtempSync(join(tmpdir(), "inventory-vite-"));
    dirs.push(dir);
    return join(dir, "nested", "inventory.keys.gen.ts");
}

describe("generated type file", () => {
    test("exports ids, enums and the module augmentation", () => {
        const file = tempFile();
        writeTypeFile(file, ["apple", "sword"], ["market"]);
        const content = readFileSync(file, "utf-8");
        expect(content).toContain('export const inventoryItemIds = ["apple","sword"] as const;');
        expect(content).toContain('export const inventoryShopIdsEnum = { "market": "market" } as const;');
        expect(content).toContain('declare module "@drincs/pixi-vn-inventory/registries"');
        expect(content).toContain('interface InventoryItemIds {\n        "apple": never;');
    });

    test("empty registries still export every constant", () => {
        const file = tempFile();
        writeTypeFile(file, [], []);
        const content = readFileSync(file, "utf-8");
        expect(content).toContain("export const inventoryItemIdsEnum = {} as const;");
        expect(content).not.toContain("interface InventoryItemIds");
        expect(existsSync(file)).toBe(true);
    });
});

describe("plugin", () => {
    test("is not 'post' and injects testing only while serving", () => {
        const plugin = vitePluginInventory();
        expect(plugin.enforce).toBe("pre");
        const configResolved = plugin.configResolved as (config: unknown) => void;
        configResolved({ command: "build", plugins: [], root: "." });
        expect((plugin.transformIndexHtml as () => unknown[])()).toEqual([]);
        configResolved({ command: "serve", plugins: [], root: "." });
        expect((plugin.transformIndexHtml as () => unknown[])()).toHaveLength(1);
        const disabled = vitePluginInventory({ testing: false });
        (disabled.configResolved as (config: unknown) => void)({
            command: "serve",
            plugins: [],
            root: ".",
        });
        expect((disabled.transformIndexHtml as () => unknown[])()).toEqual([]);
    });

    test("shares the registries with the content loaded by the Pixi'VN plugin while serving", () => {
        const config = vitePluginInventory().config as (config: unknown, env: unknown) => unknown;
        expect(config({}, { command: "serve" })).toEqual({
            ssr: { noExternal: ["@drincs/pixi-vn-inventory", "@drincs/pixi-vn"] },
        });
        expect(config({}, { command: "build" })).toBeUndefined();
    });

    test("the testing virtual module enables the bridge with the window key", () => {
        const plugin = vitePluginInventory({ testing: { windowKey: "inv" } });
        const id = (plugin.resolveId as (id: string) => string)("virtual:pixi-vn-inventory-testing");
        expect((plugin.load as (id: string) => string)(id)).toContain(
            'testing.enable({"windowKey":"inv"})',
        );
    });

    test("the game information is serializable static data", () => {
        const info = getInventoryGameInfo();
        expect(JSON.parse(JSON.stringify(info))).toEqual(info);
        const blacksmith = info.shops.find((shop) => shop.id === "blacksmith");
        expect(blacksmith).toMatchObject({
            includedCategories: ["steel"],
            categoryInterests: { weapons: 35, steel: 25 },
            initialMoney: 500,
        });
        expect(blacksmith?.catalog.map((entry) => entry.id).sort()).toEqual([
            "dagger",
            "shield",
            "sword",
        ]);
        expect(info.items.find((item) => item.id === "apple")).toMatchObject({
            categories: ["food"],
            value: 10,
        });
    });
});
