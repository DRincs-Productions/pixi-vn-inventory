import { defineConfig, type Options } from "tsup";

export default defineConfig((options) => {
    const sourcemap = Boolean(options.watch);
    const createConfig = (config: Options): Options => ({
        sourcemap,
        format: ["cjs", "esm"],
        treeshake: true,
        minify: true,
        bundle: true,
        skipNodeModulesBundle: false,
        outExtension({ format }) {
            return { js: format === "esm" ? ".mjs" : ".cjs" };
        },
        ...config,
    });

    return [
        // The registries hold the singletons (definitions and live state): every other entry
        // keeps them external so that the whole package shares one instance.
        createConfig({
            target: "es2022",
            entry: { registries: "src/registries/index.ts" },
            dts: false,
            clean: true,
            external: ["@drincs/pixi-vn"],
        }),
        createConfig({
            target: "es2022",
            entry: { index: "src/index.ts" },
            dts: false,
            clean: false,
            external: ["@drincs/pixi-vn", "@drincs/pixi-vn-inventory/registries"],
        }),
        createConfig({
            target: "es2022",
            entry: { ink: "src/ink/index.ts" },
            dts: false,
            clean: false,
            // `zod` must stay external: a second copy would break the `instanceof ZodType`
            // checks of `@drincs/pixi-vn-ink`.
            external: [
                "@drincs/pixi-vn",
                "@drincs/pixi-vn-ink",
                "@drincs/pixi-vn-inventory",
                "@drincs/pixi-vn-inventory/registries",
                "zod",
            ],
        }),
        createConfig({
            target: "node18",
            entry: { vite: "src/vite/index.ts" },
            dts: false,
            clean: false,
            // Bundle picocolors and tinyglobby; keep vite and the libraries as peer externals.
            external: [
                "vite",
                "@drincs/pixi-vn",
                "@drincs/pixi-vn-inventory",
                "@drincs/pixi-vn-inventory/registries",
            ],
        }),
        createConfig({
            target: "es2022",
            entry: {
                registries: "src/registries/index.ts",
                index: "src/index.ts",
                ink: "src/ink/index.ts",
                vite: "src/vite/index.ts",
            },
            dts: { only: true },
            clean: false,
            external: [
                "vite",
                "@drincs/pixi-vn",
                "@drincs/pixi-vn-ink",
                "@drincs/pixi-vn-inventory",
                "@drincs/pixi-vn-inventory/registries",
            ],
        }),
    ];
});
