import { RegisteredCharacters } from "@drincs/pixi-vn/characters";
import { HashtagCommands, VariableGetter } from "@drincs/pixi-vn-ink";
import {
    equipment,
    type InventoryResult,
    inventory,
    RegisteredItems,
    RegisteredShops,
} from "@drincs/pixi-vn-inventory";
import { z } from "zod";

type Section = "items" | "equipment" | "money" | "definitions" | "shops" | "variables";

/**
 * Options of {@link createInventoryHandler}.
 */
export interface InventoryHandlerOptions {
    /** Omit to enable every section; otherwise only sections set to `true` are registered. */
    sections?: Partial<Record<Section, boolean>>;
    /**
     * The owner who buys and sells when `# buy` / `# sell` have no `customer`, usually the
     * player's character id.
     */
    customerId?: string;
    /** Known item IDs (e.g. `inventoryItemIds` from the generated file) for runtime validation. */
    itemIds?: readonly string[];
    /** Known shop IDs (e.g. `inventoryShopIds` from the generated file). */
    shopIds?: readonly string[];
    /** Known character IDs (e.g. `characterIds` from Pixi'VN's generated file). */
    characterIds?: readonly string[];
    /**
     * Called when a command fails validation (unknown id, not enough money, ...). By default the
     * failure is logged with `console.warn`; the story always continues.
     */
    onFailure?: (result: InventoryResult & { success: false }, command: string[]) => void;
}

function toCount(value: unknown): number {
    return typeof value === "number" ? value : Number(value);
}

/**
 * Registers the Ink hashtag commands and variables of the inventory system. Every command goes
 * through the public `inventory`, item and shop APIs, with their validation and transactions.
 *
 * | Command | Effect |
 * | --- | --- |
 * | `# add item <item> to <owner> [quantity <n>]` | `inventory.addItem` |
 * | `# remove item <item> from <owner> [quantity <n>]` | `inventory.removeItem` |
 * | `# transfer item <item> from <owner> to <owner> [quantity <n>]` | `inventory.transferItem` |
 * | `# equip item <item> to <character>` / `# unequip item <item> from <character>` | `equipment.equip` / `unequip` |
 * | `# add money <n> to <owner>` / `# remove money <n> from <owner>` / `# set money <n> to <owner>` | money |
 * | `# transfer money <n> from <owner> to <owner>` | `inventory.transferMoney` |
 * | `# unlock item <item>` / `# lock item <item>` | `item.unlocked` |
 * | `# edit item <item> value <n>` | `item.value` |
 * | `# add category <category> to item <item>` / `# remove category <category> from item <item>` | `item.categories` |
 * | `# buy item <item> from <shop> [quantity <n>] [customer <owner>]` | `shop.buy` |
 * | `# sell item <item> to <shop> [quantity <n>] [customer <owner>]` | `shop.sell` |
 * | `# restock shop <shop>` / `# restock shops` | `inventory.restockShop` / `restockAllShops` |
 * | `# include category <category> in shop <shop>` (also `exclude`, `reset`) | category rules |
 * | `# edit shop <shop> interest <n>` | `shop.interest` |
 * | `# set category <category> interest <n> in shop <shop>` (also `target`) | category settings |
 *
 * Variables (read with `{...}` in ink): `<owner>_money`, `<owner>_quantity_<item>`,
 * `<owner>_category_<category>` (visible units of a category), `<character>_equipped_<item>`,
 * `<item>_unlocked`, `<item>_value`,
 * `<shop>_buy_price_<item>`, `<shop>_sell_price_<item>`.
 * @example
 * ```ts
 * import { createInventoryHandler } from "@drincs/pixi-vn-inventory/ink";
 * import { inventoryItemIds, inventoryShopIds } from "./inventory.keys.gen";
 *
 * createInventoryHandler({ customerId: "mc", itemIds: inventoryItemIds, shopIds: inventoryShopIds });
 * ```
 */
export function createInventoryHandler(options: InventoryHandlerOptions = {}): void {
    const enabled = (section: Section) => !options.sections || options.sections[section] === true;
    const onFailure =
        options.onFailure ??
        ((result, command) =>
            console.warn(`[Pixi'VN Inventory] "# ${command.join(" ")}" failed: ${result.message}`));
    const report = (result: InventoryResult, command: string[]) => {
        if (!result.success) onFailure(result, command);
        return true;
    };
    const fail = (message: string, command: string[]) =>
        report({ success: false, code: "invalid_id", message }, command);

    function idSchema(ids: readonly string[] | undefined) {
        return ids && ids.length > 0
            ? z.enum(Object.fromEntries(ids.map((id) => [id, id])))
            : z.string();
    }
    const itemId = idSchema(options.itemIds);
    const shopId = idSchema(options.shopIds);
    const ownerId =
        options.characterIds && options.shopIds
            ? idSchema([...options.characterIds, ...options.shopIds])
            : z.string();

    function readQuantity(list: string[], from: number, convert: (l: string[]) => object) {
        const props = convert(list.slice(from)) as { quantity?: unknown; customer?: unknown };
        return {
            quantity: props.quantity === undefined ? 1 : toCount(props.quantity),
            customer: props.customer === undefined ? options.customerId : String(props.customer),
        };
    }

    // ── Items ────────────────────────────────────────────────────────────────
    if (enabled("items")) {
        HashtagCommands.add(
            (list, _props, convert) => {
                const { quantity } = readQuantity(list, 5, convert);
                return report(inventory.addItem(list[4], list[2], quantity), list);
            },
            {
                name: "Add item",
                description: `Give units of an item to a character or shop.

\`\`\`ink
# add item <itemId> to <ownerId> [quantity <n>]
\`\`\``,
                validation: z
                    .tuple([z.literal("add"), z.literal("item"), itemId, z.literal("to"), ownerId])
                    .rest(z.string()),
            },
        );
        HashtagCommands.add(
            (list, _props, convert) => {
                const { quantity } = readQuantity(list, 5, convert);
                return report(inventory.removeItem(list[4], list[2], quantity), list);
            },
            {
                name: "Remove item",
                description: `Remove units of an item from a character or shop.

\`\`\`ink
# remove item <itemId> from <ownerId> [quantity <n>]
\`\`\``,
                validation: z
                    .tuple([
                        z.literal("remove"),
                        z.literal("item"),
                        itemId,
                        z.literal("from"),
                        ownerId,
                    ])
                    .rest(z.string()),
            },
        );
        HashtagCommands.add(
            (list, _props, convert) => {
                const { quantity } = readQuantity(list, 7, convert);
                return report(inventory.transferItem(list[4], list[6], list[2], quantity), list);
            },
            {
                name: "Transfer item",
                description: `Move units of an item between characters or shops (no money involved).

\`\`\`ink
# transfer item <itemId> from <ownerId> to <ownerId> [quantity <n>]
\`\`\``,
                validation: z
                    .tuple([
                        z.literal("transfer"),
                        z.literal("item"),
                        itemId,
                        z.literal("from"),
                        ownerId,
                        z.literal("to"),
                        ownerId,
                    ])
                    .rest(z.string()),
            },
        );
    }

    // ── Equipment ────────────────────────────────────────────────────────────
    if (enabled("equipment")) {
        HashtagCommands.add(
            (list) =>
                report(
                    list[0] === "equip"
                        ? equipment.equip(list[4], list[2])
                        : equipment.unequip(list[4], list[2]),
                    list,
                ),
            {
                name: "Equip or unequip item",
                description: `Equip an item of a character's inventory, or unequip it.

\`\`\`ink
# equip item <itemId> to <characterId>
# unequip item <itemId> from <characterId>
\`\`\``,
                validation: z.union([
                    z.tuple([
                        z.literal("equip"),
                        z.literal("item"),
                        itemId,
                        z.literal("to"),
                        ownerId,
                    ]),
                    z.tuple([
                        z.literal("unequip"),
                        z.literal("item"),
                        itemId,
                        z.literal("from"),
                        ownerId,
                    ]),
                ]),
            },
        );
    }

    // ── Money ────────────────────────────────────────────────────────────────
    if (enabled("money")) {
        HashtagCommands.add(
            (list) => {
                const amount = toCount(list[2]);
                if (list[0] === "add") return report(inventory.addMoney(list[4], amount), list);
                if (list[0] === "remove") {
                    return report(inventory.removeMoney(list[4], amount), list);
                }
                return report(inventory.setMoney(list[4], amount), list);
            },
            {
                name: "Change money",
                description: `Add, remove or set the money of a character or shop.

\`\`\`ink
# add money <amount> to <ownerId>
# remove money <amount> from <ownerId>
# set money <amount> to <ownerId>
\`\`\``,
                validation: z.union([
                    z.tuple([
                        z.literal("add"),
                        z.literal("money"),
                        z.string(),
                        z.literal("to"),
                        ownerId,
                    ]),
                    z.tuple([
                        z.literal("remove"),
                        z.literal("money"),
                        z.string(),
                        z.literal("from"),
                        ownerId,
                    ]),
                    z.tuple([
                        z.literal("set"),
                        z.literal("money"),
                        z.string(),
                        z.literal("to"),
                        ownerId,
                    ]),
                ]),
            },
        );
        HashtagCommands.add(
            (list) => report(inventory.transferMoney(list[4], list[6], toCount(list[2])), list),
            {
                name: "Transfer money",
                description: `Move money between characters or shops.

\`\`\`ink
# transfer money <amount> from <ownerId> to <ownerId>
\`\`\``,
                validation: z.tuple([
                    z.literal("transfer"),
                    z.literal("money"),
                    z.string(),
                    z.literal("from"),
                    ownerId,
                    z.literal("to"),
                    ownerId,
                ]),
            },
        );
    }

    // ── Item definitions ─────────────────────────────────────────────────────
    const withItem = (id: string, list: string[], run: (item: Record<string, unknown>) => void) => {
        const item = RegisteredItems.get(id) as unknown as Record<string, unknown> | undefined;
        if (!item) return fail(`Item "${id}" is not registered.`, list);
        try {
            run(item);
            return true;
        } catch (error) {
            return fail(error instanceof Error ? error.message : String(error), list);
        }
    };
    if (enabled("definitions")) {
        HashtagCommands.add(
            (list) =>
                withItem(list[2], list, (item) => {
                    item.unlocked = list[0] === "unlock";
                }),
            {
                name: "Lock or unlock item",
                description: `Show (unlock) or hide (lock) an item. Owned units are kept.

\`\`\`ink
# unlock item <itemId>
# lock item <itemId>
\`\`\``,
                validation: z.tuple([
                    z.enum({ unlock: "unlock", lock: "lock" }),
                    z.literal("item"),
                    itemId,
                ]),
            },
        );
        HashtagCommands.add(
            (list) =>
                withItem(list[2], list, (item) => {
                    item.value = toCount(list[4]);
                }),
            {
                name: "Edit item value",
                description: `Change the reference value of an item.

\`\`\`ink
# edit item <itemId> value <n>
\`\`\``,
                validation: z.tuple([
                    z.literal("edit"),
                    z.literal("item"),
                    itemId,
                    z.literal("value"),
                    z.string(),
                ]),
            },
        );
        HashtagCommands.add(
            (list) =>
                withItem(list[5], list, (item) => {
                    const current = (item.categories as string[] | undefined) ?? [];
                    item.categories =
                        list[0] === "add"
                            ? [...current, list[2]]
                            : current.filter((category) => category !== list[2]);
                }),
            {
                name: "Change item category",
                description: `Add or remove a category alias of an item.

\`\`\`ink
# add category <category> to item <itemId>
# remove category <category> from item <itemId>
\`\`\``,
                validation: z.union([
                    z.tuple([
                        z.literal("add"),
                        z.literal("category"),
                        z.string(),
                        z.literal("to"),
                        z.literal("item"),
                        itemId,
                    ]),
                    z.tuple([
                        z.literal("remove"),
                        z.literal("category"),
                        z.string(),
                        z.literal("from"),
                        z.literal("item"),
                        itemId,
                    ]),
                ]),
            },
        );
    }

    // ── Shops ────────────────────────────────────────────────────────────────
    const withShop = (
        id: string,
        list: string[],
        run: (
            shop: NonNullable<ReturnType<typeof RegisteredShops.get>>,
        ) => InventoryResult | undefined,
    ) => {
        const shop = RegisteredShops.get(id);
        if (!shop) return fail(`Shop "${id}" is not registered.`, list);
        try {
            const result = run(shop);
            return result ? report(result, list) : true;
        } catch (error) {
            return fail(error instanceof Error ? error.message : String(error), list);
        }
    };
    if (enabled("shops")) {
        HashtagCommands.add(
            (list, _props, convert) => {
                const { quantity, customer } = readQuantity(list, 5, convert);
                if (!customer)
                    return fail("No customer: pass `customer <id>` or set customerId.", list);
                return withShop(list[4], list, (shop) =>
                    list[0] === "buy"
                        ? shop.buy(customer, list[2], quantity)
                        : shop.sell(customer, list[2], quantity),
                );
            },
            {
                name: "Buy or sell item",
                description: `Buy an item from a shop, or sell it to a shop. The customer defaults to the configured customerId.

\`\`\`ink
# buy item <itemId> from <shopId> [quantity <n>] [customer <ownerId>]
# sell item <itemId> to <shopId> [quantity <n>] [customer <ownerId>]
\`\`\``,
                validation: z.union([
                    z
                        .tuple([
                            z.literal("buy"),
                            z.literal("item"),
                            itemId,
                            z.literal("from"),
                            shopId,
                        ])
                        .rest(z.string()),
                    z
                        .tuple([
                            z.literal("sell"),
                            z.literal("item"),
                            itemId,
                            z.literal("to"),
                            shopId,
                        ])
                        .rest(z.string()),
                ]),
            },
        );
        HashtagCommands.add(
            (list) => {
                if (list.length === 2) {
                    const results = inventory.restockAllShops();
                    for (const result of Object.values(results)) report(result, list);
                    return true;
                }
                return report(inventory.restockShop(list[2]), list);
            },
            {
                name: "Restock",
                description: `Restock one shop, or every shop, with their own money.

\`\`\`ink
# restock shop <shopId>
# restock shops
\`\`\``,
                validation: z.union([
                    z.tuple([z.literal("restock"), z.literal("shop"), shopId]),
                    z.tuple([z.literal("restock"), z.literal("shops")]),
                ]),
            },
        );
        HashtagCommands.add(
            (list) =>
                withShop(list[5], list, (shop) => {
                    const category = list[2];
                    const included = shop.includedCategories.filter((c) => c !== category);
                    const excluded = shop.excludedCategories.filter((c) => c !== category);
                    if (list[0] === "include") included.push(category);
                    if (list[0] === "exclude") excluded.push(category);
                    shop.includedCategories = included;
                    shop.excludedCategories = excluded;
                    return undefined;
                }),
            {
                name: "Shop category rule",
                description: `Include a category in a shop's catalog, exclude it (exclusions win), or remove both rules.

\`\`\`ink
# include category <category> in shop <shopId>
# exclude category <category> in shop <shopId>
# reset category <category> in shop <shopId>
\`\`\``,
                validation: z.tuple([
                    z.enum({ include: "include", exclude: "exclude", reset: "reset" }),
                    z.literal("category"),
                    z.string(),
                    z.literal("in"),
                    z.literal("shop"),
                    shopId,
                ]),
            },
        );
        HashtagCommands.add(
            (list) =>
                withShop(list[2], list, (shop) => {
                    shop.interest = toCount(list[4]);
                    return undefined;
                }),
            {
                name: "Edit shop interest",
                description: `Change the general commercial percentage of a shop (0-100).

\`\`\`ink
# edit shop <shopId> interest <n>
\`\`\``,
                validation: z.tuple([
                    z.literal("edit"),
                    z.literal("shop"),
                    shopId,
                    z.literal("interest"),
                    z.string(),
                ]),
            },
        );
        HashtagCommands.add(
            (list) =>
                withShop(list[7], list, (shop) => {
                    const property =
                        list[3] === "interest" ? "categoryInterests" : "categoryTargets";
                    const next: Record<string, number> = { ...shop[property] };
                    if (list[4] === "none") delete next[list[2]];
                    else next[list[2]] = toCount(list[4]);
                    shop[property] = next;
                    return undefined;
                }),
            {
                name: "Set shop category setting",
                description: `Set the commercial percentage or the target quantity of a category in a shop (\`none\` removes it).

\`\`\`ink
# set category <category> interest <n> in shop <shopId>
# set category <category> target <n> in shop <shopId>
\`\`\``,
                validation: z.tuple([
                    z.literal("set"),
                    z.literal("category"),
                    z.string(),
                    z.enum({ interest: "interest", target: "target" }),
                    z.string(),
                    z.literal("in"),
                    z.literal("shop"),
                    shopId,
                ]),
            },
        );
    }

    if (enabled("variables")) {
        // biome-ignore lint/suspicious/noExplicitAny: VariableGetter handlers are untyped
        VariableGetter.add((v: any, next: any) => {
            const key = storageKey(v);
            if (key === undefined) return next(v);
            const value = readVariable(key);
            return value === undefined ? next(v) : value;
        });
    }
}

function storageKey(v: unknown): string | undefined {
    if (!v || typeof v !== "object") return undefined;
    const model = v as {
        key?: unknown;
        storageOperationType?: unknown;
        storageType?: unknown;
    };
    if (
        typeof model.key === "string" &&
        model.storageOperationType === "get" &&
        (model.storageType === "storage" ||
            model.storageType === "tempstorage" ||
            model.storageType === "flagStorage")
    ) {
        return model.key;
    }
    return undefined;
}

function ownerIds(): string[] {
    return [...RegisteredCharacters.keys(), ...RegisteredShops.keys()];
}

/**
 * Resolve an inventory Ink variable, or `undefined` when the key is not one of them.
 * @internal
 */
export function readVariable(key: string): number | boolean | undefined {
    for (const item of RegisteredItems.keys()) {
        if (key === `${item}_unlocked`) return RegisteredItems.getProperties(item)?.unlocked;
        if (key === `${item}_value`) return RegisteredItems.getProperties(item)?.value;
    }
    for (const owner of ownerIds()) {
        if (!key.startsWith(`${owner}_`)) continue;
        const rest = key.slice(owner.length + 1);
        if (rest === "money") return inventory.getMoney(owner);
        if (rest.startsWith("quantity_") && RegisteredItems.has(rest.slice(9))) {
            return inventory.getQuantity(owner, rest.slice(9));
        }
        if (rest.startsWith("equipped_") && RegisteredItems.has(rest.slice(9))) {
            return equipment.isEquipped(owner, rest.slice(9));
        }
        if (rest.startsWith("category_")) {
            return inventory
                .getItems(owner, { categories: rest.slice(9) })
                .reduce((sum, entry) => sum + entry.quantity, 0);
        }
        const shop = RegisteredShops.get(owner);
        if (shop && rest.startsWith("buy_price_") && RegisteredItems.has(rest.slice(10))) {
            return shop.getBuyPrice(rest.slice(10)) ?? 0;
        }
        if (shop && rest.startsWith("sell_price_") && RegisteredItems.has(rest.slice(11))) {
            return shop.getSellPrice(rest.slice(11)) ?? 0;
        }
    }
    return undefined;
}
