# Setup of @drincs/pixi-vn-inventory

## Install

```bash
npm install @drincs/pixi-vn-inventory
```

Peer dependencies: `@drincs/pixi-vn` (required); `@drincs/pixi-vn-ink` and `zod` only for the
`/ink` module; `vite` only for the `/vite` plugin.

Importing `@drincs/pixi-vn-inventory` once (for example in your content files) registers its save,
go-back and new-game hooks with Pixi'VN. Nothing else is needed for persistence.

## Content files

Register items first, then initial inventories and shops, at initialization:

```ts
// src/content/items.ts
import { ItemBaseModel, RegisteredItems } from "@drincs/pixi-vn-inventory";

RegisteredItems.add([
    new ItemBaseModel("apple", { name: "Apple", value: 10, categories: ["food"] }),
    { id: "key", name: "Old key", value: 0, tradable: false },
]);
```

```ts
// src/content/inventories.ts
import { inventory } from "@drincs/pixi-vn-inventory";
import "./characters";
import "./items";

inventory.define("mc", { money: 20, items: { apple: 1 } });
```

```ts
// src/content/shops.ts
import { RegisteredShops, ShopBaseModel } from "@drincs/pixi-vn-inventory";
import "./items";

RegisteredShops.add(
    new ShopBaseModel("market", {
        name: "Supermarket",
        initialMoney: 1000,
        products: { apple: 100 },
        initialItems: { apple: 20 },
    }),
);
```

## Vite plugin

```ts
// vite.config.ts
import { vitePluginPixivn } from "@drincs/pixi-vn/vite";
import { vitePluginInventory } from "@drincs/pixi-vn-inventory/vite";

export default defineConfig({
    plugins: [
        vitePluginPixivn({
            content: "./src/content/index.ts",
            typeFilePath: "./src/pixi-vn.keys.gen.ts",
        }),
        vitePluginInventory({ typeFilePath: "./src/inventory.keys.gen.ts" }),
    ],
});
```

| Option           | Meaning                                                                                                                                                              |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `items`, `shops` | Globs of files that register items/shops. Not needed when `vitePluginPixivn`'s `content` already loads them.                                                         |
| `typeFilePath`   | Generated file with `inventoryItemIds`, `inventoryShopIds`, `*Enum` objects and the augmentation that types `ItemId`/`ShopId`. Include it in the TypeScript project. |
| `testing`        | `true` (default) enables `window.inventory` while the dev server runs; `{ windowKey }` renames it; `false` disables it. Never injected in builds.                    |

The plugin also serves `GET /__pixi-vn-inventory/items`, `/shops` and `/info` in development.

## Ink

```ts
import { createInventoryHandler } from "@drincs/pixi-vn-inventory/ink";
import { characterIds } from "./pixi-vn.keys.gen";
import { inventoryItemIds, inventoryShopIds } from "./inventory.keys.gen";

createInventoryHandler({
    customerId: "mc", // who buys and sells by default
    itemIds: inventoryItemIds,
    shopIds: inventoryShopIds,
    characterIds,
});
```

See the [pixi-vn-inventory-ink](../ink/SKILL.md) skill for the commands.

## Custom classes

Extend the base models to add game-specific properties; keep the built-in behavior:

```ts
import { ItemBaseModel, type ItemBaseModelProps } from "@drincs/pixi-vn-inventory";

export class GameItem extends ItemBaseModel {
    constructor(id: string, props: ItemBaseModelProps & { requiredLevel?: number }) {
        super(id, props);
        this.requiredLevel = props.requiredLevel ?? 0;
    }
    readonly requiredLevel: number;
}
```

Custom properties are not saved automatically. For a property that changes during play, store it
with the protected `getStoredProperty`/`setStoredProperty` helpers (inherited from
`ItemStoredClass`/`ShopStoredClass`), which follow saves, go-back and new games:

```ts
get durability(): number {
    return this.getStoredProperty<number>("durability") ?? 100;
}
set durability(value: number) {
    this.setStoredProperty("durability", value);
}
```

## Character convenience properties (optional)

Do not store money on characters. If you want `character.money`, delegate to `inventory`:

```ts
import { CharacterBaseModel } from "@drincs/pixi-vn";
import { inventory } from "@drincs/pixi-vn-inventory";

export class Character extends CharacterBaseModel {
    get money(): number {
        return inventory.getMoney(this.id);
    }
    set money(value: number) {
        inventory.setMoney(this.id, value);
    }
    get items() {
        return inventory.getItems(this.id);
    }
}
```

## Typed IDs without the plugin

```ts
declare module "@drincs/pixi-vn-inventory/registries" {
    interface InventoryItemIds {
        apple: never;
        key: never;
    }
    interface InventoryShopIds {
        market: never;
    }
}
```
