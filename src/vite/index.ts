import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, isAbsolute, resolve } from "node:path";
import pc from "picocolors";
import { glob } from "tinyglobby";
import type { Plugin, ResolvedConfig, ViteDevServer } from "vite";

const PLUGIN_PREFIX = pc.cyan("(pixi-vn-inventory)");
const REGISTRIES_MODULE = "@drincs/pixi-vn-inventory/registries";
const TESTING_VIRTUAL_ID = "virtual:pixi-vn-inventory-testing";
const RESOLVED_TESTING_VIRTUAL_ID = `\0${TESTING_VIRTUAL_ID}`;

/** GET: registered items, with their properties and metadata (read-only). */
export const INVENTORY_DEV_API_ITEMS = "/__pixi-vn-inventory/items";
/** GET: registered shops, with configuration and effective catalogs (read-only). */
export const INVENTORY_DEV_API_SHOPS = "/__pixi-vn-inventory/shops";
/** GET: `{ items, shops }` in one call (read-only). */
export const INVENTORY_DEV_API_INFO = "/__pixi-vn-inventory/info";

interface ItemInfoLike {
    id: string;
}
interface GameInfo {
    items: ItemInfoLike[];
    shops: ItemInfoLike[];
}

/** Shape of `@drincs/pixi-vn-inventory/registries` as seen through SSR. */
type RegistriesMod = {
    RegisteredItems?: { keys(): string[]; clear?(): void };
    RegisteredShops?: { keys(): string[]; clear?(): void };
    registeredInventories?: { clear(): void };
    getInventoryGameInfo?: () => GameInfo;
};

/** The part of the `vite-plugin-pixi-vn` API this plugin uses. */
type PixivnPlugin = Plugin & {
    api?: {
        contentLoaded?: Promise<void>;
        onReload?: (cb: () => void) => void;
    };
};

function asArray(value: string | string[] | undefined): string[] {
    if (!value) return [];
    return Array.isArray(value) ? value : [value];
}

/**
 * Options for {@link vitePluginInventory}.
 */
export interface VitePluginInventoryOptions {
    /**
     * Glob / path of module(s) whose side effects register items with `RegisteredItems.add`.
     * Not needed when the same files are already loaded by `vitePluginPixivn`'s `content`.
     * @example "./src/content/items.ts"
     */
    items?: string | string[];
    /**
     * Glob / path of module(s) whose side effects register shops with `RegisteredShops.add`.
     * @example "./src/content/shops.ts"
     */
    shops?: string | string[];
    /**
     * Path (absolute or relative to Vite `root`) of the generated TypeScript file. It exports
     * `inventoryItemIds` / `inventoryShopIds` (`as const` arrays, e.g. for
     * `createInventoryHandler`), `inventoryItemIdsEnum` / `inventoryShopIdsEnum`, and augments
     * `InventoryItemIds` / `InventoryShopIds` so that `ItemId` and `ShopId` become unions of the
     * known IDs. It is regenerated when content changes and never triggers HMR.
     * @example "./src/inventory.keys.gen.ts"
     */
    typeFilePath?: string;
    /**
     * Enable the `window.inventory` testing bridge (`testing.enable()`) on every page load while
     * the dev server runs. Never injected in `vite build`.
     * @default true
     */
    testing?: boolean | { windowKey?: string };
}

/**
 * Vite plugin for Pixi'VN Inventory. Use it together with `vitePluginPixivn`:
 *
 * - generates typed item and shop IDs ({@link VitePluginInventoryOptions.typeFilePath});
 * - serves read-only game information while the dev server runs:
 *   `GET /__pixi-vn-inventory/items`, `GET /__pixi-vn-inventory/shops`,
 *   `GET /__pixi-vn-inventory/info` — definitions, current configured properties, initial
 *   inventories and effective catalogs (static information, no live stock or balances: use the
 *   `window.inventory` testing bridge for those);
 * - enables the `window.inventory` testing bridge in development.
 *
 * When `vitePluginPixivn` is present it waits for its content to be loaded and regenerates the
 * IDs after each of its reloads, so a single `content` barrel can register characters, labels,
 * items and shops.
 * @example
 * ```ts
 * // vite.config.ts
 * import { vitePluginPixivn } from "@drincs/pixi-vn/vite";
 * import { vitePluginInventory } from "@drincs/pixi-vn-inventory/vite";
 *
 * export default defineConfig({
 *     plugins: [
 *         vitePluginPixivn({ content: "./src/content/index.ts", typeFilePath: "./src/pixi-vn.keys.gen.ts" }),
 *         vitePluginInventory({ typeFilePath: "./src/inventory.keys.gen.ts" }),
 *     ],
 * });
 * ```
 */
export function vitePluginInventory(options?: VitePluginInventoryOptions): Plugin {
    let resolvedConfig: ResolvedConfig | undefined;
    let pixivnPlugin: PixivnPlugin | undefined;
    let contentLoadedResolve!: () => void;
    const contentLoaded = new Promise<void>((res) => {
        contentLoadedResolve = res;
    });
    const allPatterns = [...asArray(options?.items), ...asArray(options?.shops)];
    const watchedFiles = new Set<string>();
    let info: GameInfo = { items: [], shops: [] };
    const testingDisabled = options?.testing === false;
    const testingWindowKey =
        typeof options?.testing === "object" ? options.testing.windowKey : undefined;

    function getAbsTypeFilePath(): string | null {
        if (!options?.typeFilePath || !resolvedConfig) return null;
        const p = options.typeFilePath;
        return isAbsolute(p) ? p : resolve(resolvedConfig.root, p);
    }

    function tryWriteTypeFile(): void {
        const absPath = getAbsTypeFilePath();
        if (!absPath) return;
        try {
            writeTypeFile(
                absPath,
                info.items.map((item) => item.id),
                info.shops.map((shop) => shop.id),
            );
        } catch (error) {
            resolvedConfig?.logger.error(`${PLUGIN_PREFIX} Failed to write "${absPath}".`, {
                error: error instanceof Error ? error : new Error(String(error)),
                timestamp: true,
            });
        }
    }

    function readRegistries(mod: RegistriesMod) {
        try {
            info = mod.getInventoryGameInfo?.() ?? {
                items: (mod.RegisteredItems?.keys() ?? []).map((id) => ({ id })),
                shops: (mod.RegisteredShops?.keys() ?? []).map((id) => ({ id })),
            };
        } catch {
            info = { items: [], shops: [] };
        }
        resolvedConfig?.logger.info(
            `${PLUGIN_PREFIX} ${pc.dim(`${info.items.length} item(s), ${info.shops.length} shop(s)`)}`,
            { timestamp: true },
        );
    }

    async function readSsrState(load: (url: string) => Promise<unknown>): Promise<void> {
        let mod: RegistriesMod = {};
        try {
            mod = (await load(REGISTRIES_MODULE)) as RegistriesMod;
        } catch {
            /* the registries module is not available in this SSR context */
        }
        readRegistries(mod);
    }

    async function loadOwnModules(load: (url: string) => Promise<unknown>, root: string) {
        const files = await glob(allPatterns, { cwd: root, absolute: true, onlyFiles: true });
        for (const file of files) {
            watchedFiles.add(file);
            try {
                await load(file);
            } catch (error) {
                resolvedConfig?.logger.warn(
                    `${PLUGIN_PREFIX} Failed to load "${file}": ${error instanceof Error ? error.message : String(error)}`,
                    { timestamp: true },
                );
            }
        }
    }

    async function reloadContent(server: ViteDevServer): Promise<void> {
        for (const file of watchedFiles) {
            for (const mod of server.moduleGraph.getModulesByFile(file) ?? []) {
                server.moduleGraph.invalidateModule(mod);
            }
        }
        try {
            const mod = (await server.ssrLoadModule(REGISTRIES_MODULE)) as RegistriesMod;
            mod.RegisteredItems?.clear?.();
            mod.RegisteredShops?.clear?.();
            mod.registeredInventories?.clear();
        } catch {
            /* ignore */
        }
        await loadOwnModules((p) => server.ssrLoadModule(p), resolvedConfig?.root ?? process.cwd());
        await readSsrState((p) => server.ssrLoadModule(p));
        tryWriteTypeFile();
    }

    function jsonHandler(read: () => unknown) {
        return (req: IncomingMessage, res: ServerResponse): void => {
            res.setHeader("Content-Type", "application/json");
            if (req.method !== "GET") {
                res.statusCode = 405;
                res.setHeader("Allow", "GET");
                res.end(JSON.stringify({ error: "Read-only endpoint" }));
                return;
            }
            res.statusCode = 200;
            res.end(JSON.stringify(read()));
        };
    }

    return {
        name: "vite-plugin-pixi-vn-inventory",
        // See vitePluginNqtr: "post" would deadlock with vite-plugin-ink's "pre" buildStart.
        enforce: "pre",
        api: {
            /** Resolves once the inventory content is loaded and the type file written. */
            contentLoaded,
            /** The last game information read from the registries. */
            get info() {
                return info;
            },
        },

        config(_, env) {
            // Also when only `vitePluginPixivn` loads the content: otherwise the content would fill
            // another copy of the registries than the one read by this plugin.
            if (env.command === "serve") {
                return {
                    ssr: { noExternal: ["@drincs/pixi-vn-inventory", "@drincs/pixi-vn"] },
                };
            }
        },

        configResolved(config) {
            resolvedConfig = config;
            pixivnPlugin = config.plugins.find((p) => p.name === "vite-plugin-pixi-vn") as
                | PixivnPlugin
                | undefined;
            if (allPatterns.length === 0 && !pixivnPlugin?.api?.contentLoaded) {
                contentLoadedResolve();
            }
        },

        resolveId(id) {
            if (id === TESTING_VIRTUAL_ID) return RESOLVED_TESTING_VIRTUAL_ID;
        },

        load(id) {
            if (id === RESOLVED_TESTING_VIRTUAL_ID) {
                const args = testingWindowKey
                    ? JSON.stringify({ windowKey: testingWindowKey })
                    : "";
                return `import { testing } from "@drincs/pixi-vn-inventory";\ntesting.enable(${args});\n`;
            }
        },

        transformIndexHtml() {
            if (testingDisabled || resolvedConfig?.command !== "serve") return [];
            return [
                {
                    tag: "script",
                    attrs: { type: "module", src: `/@id/${TESTING_VIRTUAL_ID}` },
                    injectTo: "head-prepend",
                },
            ];
        },

        async buildStart() {
            if (resolvedConfig?.command !== "build") return;
            const pixivnContentLoaded = pixivnPlugin?.api?.contentLoaded;
            if (pixivnContentLoaded) await pixivnContentLoaded;
            try {
                if (allPatterns.length > 0) {
                    const { createServer } = await import("vite");
                    const tempServer = await createServer({
                        root: resolvedConfig.root,
                        configFile: false,
                        resolve: resolvedConfig.resolve,
                        server: { middlewareMode: true },
                        appType: "custom",
                        logLevel: "silent",
                        optimizeDeps: { noDiscovery: true },
                        ssr: { noExternal: ["@drincs/pixi-vn-inventory", "@drincs/pixi-vn"] },
                    });
                    try {
                        await loadOwnModules(
                            (p) => tempServer.ssrLoadModule(p),
                            resolvedConfig.root,
                        );
                        await readSsrState((p) => tempServer.ssrLoadModule(p));
                    } finally {
                        await tempServer.close();
                    }
                } else if (pixivnContentLoaded) {
                    // pixi-vn loaded the content; the registries are in Node's own module cache.
                    readRegistries((await import(REGISTRIES_MODULE)) as RegistriesMod);
                }
                tryWriteTypeFile();
            } catch {
                /* keep the previous type file */
            } finally {
                contentLoadedResolve();
            }
        },

        configureServer(server) {
            server.middlewares.use(
                INVENTORY_DEV_API_ITEMS,
                jsonHandler(() => info.items),
            );
            server.middlewares.use(
                INVENTORY_DEV_API_SHOPS,
                jsonHandler(() => info.shops),
            );
            server.middlewares.use(
                INVENTORY_DEV_API_INFO,
                jsonHandler(() => info),
            );
            const setup = async () => {
                const pixivnContentLoaded = pixivnPlugin?.api?.contentLoaded;
                if (pixivnContentLoaded) await pixivnContentLoaded;
                if (allPatterns.length > 0) {
                    await loadOwnModules(
                        (p) => server.ssrLoadModule(p),
                        resolvedConfig?.root ?? process.cwd(),
                    );
                }
                await readSsrState((p) => server.ssrLoadModule(p));
                tryWriteTypeFile();
                contentLoadedResolve();
                pixivnPlugin?.api?.onReload?.(() => {
                    void readSsrState((p) => server.ssrLoadModule(p)).then(() =>
                        tryWriteTypeFile(),
                    );
                });
            };
            void setup().catch(() => contentLoadedResolve());
        },

        hotUpdate({ file, server }) {
            const normalized = file.replace(/\\/g, "/");
            const typeFile = getAbsTypeFilePath()?.replace(/\\/g, "/");
            if (typeFile && normalized === typeFile) return [];
            if (
                allPatterns.length > 0 &&
                [...watchedFiles].some((w) => w.replace(/\\/g, "/") === normalized)
            ) {
                void reloadContent(server).catch((error) => {
                    resolvedConfig?.logger.error(`${PLUGIN_PREFIX} Failed to reload content.`, {
                        error: error instanceof Error ? error : new Error(String(error)),
                        timestamp: true,
                    });
                });
                return [];
            }
        },
    };
}

/**
 * Write the generated ID file. Unchanged content is not rewritten, so watchers are not triggered.
 * @internal
 */
export function writeTypeFile(filePath: string, itemIds: string[], shopIds: string[]): void {
    const enumOf = (ids: string[]) =>
        ids.length === 0
            ? "{}"
            : `{ ${ids.map((id) => `${JSON.stringify(id)}: ${JSON.stringify(id)}`).join(", ")} }`;
    const lines: string[] = [
        "// @ts-nocheck",
        "/* eslint-disable */",
        "// noinspection JSUnusedGlobalSymbols",
        "// This file is auto-generated by @drincs/pixi-vn-inventory vite plugin. Do not edit manually.",
        "",
        `export const inventoryItemIds = ${JSON.stringify(itemIds)} as const;`,
        `export const inventoryShopIds = ${JSON.stringify(shopIds)} as const;`,
        `export const inventoryItemIdsEnum = ${enumOf(itemIds)} as const;`,
        `export const inventoryShopIdsEnum = ${enumOf(shopIds)} as const;`,
        "",
        `declare module "@drincs/pixi-vn-inventory/registries" {`,
    ];
    for (const [name, ids] of [
        ["InventoryItemIds", itemIds],
        ["InventoryShopIds", shopIds],
    ] as const) {
        if (ids.length === 0) continue;
        lines.push(`    interface ${name} {`);
        for (const id of ids) lines.push(`        ${JSON.stringify(id)}: never;`);
        lines.push("    }");
    }
    lines.push("}", "");
    const content = lines.join("\n");
    mkdirSync(dirname(filePath), { recursive: true });
    try {
        if (readFileSync(filePath, "utf-8") === content) return;
    } catch {
        /* the file does not exist yet */
    }
    writeFileSync(filePath, content, "utf-8");
}
