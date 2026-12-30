import { Game, type GameState, narration, stepHistory } from "@drincs/pixi-vn";
import {
    equipment,
    type InventoryChangeEvent,
    type InventoryResult,
    inventory,
    RegisteredItems,
    RegisteredShops,
    type ShopBaseModel,
} from "@drincs/pixi-vn-inventory";
import { useEffect, useState, useSyncExternalStore } from "react";
import { player } from "./content/characters";
import type { GameItem } from "./content/items";
import { forPlayerLevel } from "./content/shops";

// ── A tiny store to re-render after any change (inventory events + UI actions) ───
let version = 0;
const listeners = new Set<() => void>();
export function refresh() {
    version++;
    for (const listener of listeners) listener();
}
function useVersion() {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => version,
    );
}

const log: string[] = [];
inventory.addOnChange((event: InventoryChangeEvent) => {
    log.unshift(
        `${event.reason}: ${event.changes
            .map((c) =>
                c.type === "items"
                    ? `${c.ownerId} ${c.itemId} ${c.previous}→${c.current}`
                    : c.type === "money"
                      ? `${c.ownerId} 💰 ${c.previous}→${c.current}`
                      : c.type === "equipment"
                        ? `${c.ownerId} ${c.equipped ? "equips" : "unequips"} ${c.itemId}`
                        : `${c.ownerId} ${c.type}`,
            )
            .join(", ") || "no changes"}`,
    );
    log.length = Math.min(log.length, 30);
    refresh();
});

function useResult() {
    const [result, setResult] = useState<string>("");
    const show = (r: InventoryResult | { success: boolean; code?: string; message?: string }) => {
        setResult(r.success ? "✅ ok" : `❌ ${r.code}: ${r.message}`);
        refresh();
    };
    return [result, show] as const;
}

function characterName(character: unknown): string {
    if (typeof character === "string") return character;
    const c = character as { name?: string; id?: string };
    return c.name ?? c.id ?? "?";
}

function icon(id: string) {
    return (RegisteredItems.get<GameItem>(id)?.icon ?? "📦") + " ";
}

// ── Panels ────────────────────────────────────────────────────────────────────

function NarrationPanel() {
    useVersion();
    const [save, setSave] = useState<GameState | undefined>();
    const run = async (action: () => Promise<unknown> | unknown) => {
        await action();
        refresh();
    };
    const dialogue = narration.dialogue;
    return (
        <section>
            <h2>Story</h2>
            <p className="dialogue" data-testid="dialogue">
                {dialogue?.character ? <b>{characterName(dialogue.character)}: </b> : null}
                {dialogue?.text ?? "—"}
            </p>
            <div className="row">
                <button type="button" onClick={() => run(() => Game.start("start", {}))}>
                    Start story
                </button>
                <button type="button" onClick={() => run(() => Game.start("purchase_scenario", {}))}>
                    Purchase scenario
                </button>
                <button type="button" disabled={!narration.canContinue} onClick={() => run(() => narration.continue({}))}>
                    Continue
                </button>
                <button type="button" disabled={!stepHistory.canGoBack} onClick={() => run(() => stepHistory.back({}))}>
                    Back
                </button>
            </div>
            <div className="row">
                <button type="button" onClick={async () => setSave(structuredClone(await Game.exportGameState()))}>
                    Save
                </button>
                <button type="button" disabled={!save} onClick={() => save && run(() => Game.restoreGameState(structuredClone(save)))}>
                    Load
                </button>
                <button type="button" onClick={() => run(() => Game.clear())}>
                    New game
                </button>
                <span className="muted">{save ? "1 save in memory" : "no save"}</span>
            </div>
        </section>
    );
}

function OwnerPanel({ ownerId, title }: { ownerId: string; title: string }) {
    useVersion();
    const [showLocked, setShowLocked] = useState(false);
    const [result, show] = useResult();
    const items = inventory.getItems(ownerId, { includeLocked: showLocked });
    return (
        <section>
            <h2>
                {title} <span className="money">💰 {inventory.getMoney(ownerId)}</span>
            </h2>
            <label className="muted">
                <input type="checkbox" checked={showLocked} onChange={(e) => setShowLocked(e.target.checked)} /> show
                locked items
            </label>
            <ul>
                {items.length === 0 && <li className="muted">empty</li>}
                {items.map(({ id, quantity, item }) => (
                    <li key={id}>
                        {icon(id)}
                        {item.name} × {quantity} <span className="muted">(value {item.value})</span>{" "}
                        <button
                            type="button"
                            onClick={() =>
                                show(
                                    equipment.isEquipped(ownerId, id)
                                        ? equipment.unequip(ownerId, id)
                                        : equipment.equip(ownerId, id),
                                )
                            }
                        >
                            {equipment.isEquipped(ownerId, id) ? "Unequip" : "Equip"} {item.name}
                        </button>
                    </li>
                ))}
            </ul>
            <div className="muted">
                net worth {inventory.getNetWorth(ownerId)} · {inventory.getItemCount(ownerId)} units
            </div>
            <div className="result">{result}</div>
        </section>
    );
}

function PlayerControls() {
    useVersion();
    const [result, show] = useResult();
    return (
        <section>
            <h2>Player tools</h2>
            <div className="row">
                <button type="button" onClick={() => show(inventory.addMoney("mc", 100))}>
                    +100 💰
                </button>
                <button type="button" onClick={() => show(inventory.addItem("mc", "sword"))}>
                    Give sword (unique)
                </button>
                <button type="button" onClick={() => show(inventory.addItem("mc", "shield"))}>
                    Give shield (maxStack 2)
                </button>
                <button type="button" onClick={() => show(inventory.transferItem("mc", "alice", "key"))}>
                    Give key to Alice
                </button>
            </div>
            <div className="row">
                <span>Player level {player.level}</span>
                <button type="button" onClick={() => { player.level++; refresh(); }}>
                    Level up
                </button>
                <button type="button" onClick={() => { player.level = 1; refresh(); }}>
                    Reset level
                </button>
                <button
                    type="button"
                    onClick={() =>
                        show(
                            inventory.transaction(() => {
                                inventory.removeItem("mc", "apple", 2);
                                inventory.removeMoney("mc", 20);
                                inventory.addItem("mc", "bread");
                            }),
                        )
                    }
                >
                    Craft bread (2 🍎 + 20 💰)
                </button>
            </div>
            <div className="result">{result}</div>
        </section>
    );
}

function ShopPanel() {
    useVersion();
    const shops = RegisteredShops.values<ShopBaseModel>();
    const [shopId, setShopId] = useState(shops[0]?.id ?? "");
    const [levelFilter, setLevelFilter] = useState(true);
    const [result, show] = useResult();
    const shop = RegisteredShops.get<ShopBaseModel>(shopId);
    if (!shop) return null;
    const products = shop.getItems({
        includeOutOfStock: true,
        predicate: levelFilter ? forPlayerLevel : undefined,
    });
    const categories = [...new Set(RegisteredItems.values().flatMap((item) => item.categories ?? []))];
    const safe = (action: () => void) => {
        try {
            action();
            show({ success: true });
        } catch (error) {
            show({ success: false, code: "invalid_definition", message: String(error) });
        }
    };
    return (
        <section>
            <h2>
                <select value={shopId} onChange={(e) => setShopId(e.target.value)}>
                    {shops.map((s) => (
                        <option key={s.id} value={s.id}>
                            {s.name}
                        </option>
                    ))}
                </select>{" "}
                <span className="money">💰 {shop.money}</span>
            </h2>
            <label className="muted">
                <input type="checkbox" checked={levelFilter} onChange={(e) => setLevelFilter(e.target.checked)} /> hide
                items above my level (listing filter only)
            </label>
            <table>
                <thead>
                    <tr>
                        <th>Item</th>
                        <th>Stock</th>
                        <th>Buy</th>
                        <th>Sell</th>
                        <th>%</th>
                        <th />
                    </tr>
                </thead>
                <tbody>
                    {products.map((p) => (
                        <tr key={p.id}>
                            <td>
                                {icon(p.id)}
                                {p.item.name}
                            </td>
                            <td>
                                {p.quantity}/{p.target}
                            </td>
                            <td>{p.buyPrice}</td>
                            <td>{p.sellPrice}</td>
                            <td>{p.interest}</td>
                            <td>
                                <button type="button" onClick={() => show(shop.buy("mc", p.id))}>
                                    Buy
                                </button>
                                <button type="button" onClick={() => show(shop.sell("mc", p.id))}>
                                    Sell
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <div className="row">
                <button type="button" onClick={() => show(shop.buy("mc", "sword"))}>
                    Try to buy the sword here
                </button>
                <button type="button" onClick={() => show(inventory.restockShop(shop.id))}>
                    Restock
                </button>
                <button type="button" onClick={() => { inventory.restockAllShops(); refresh(); }}>
                    Restock all (new day)
                </button>
            </div>
            <div className="row">
                <label>
                    interest{" "}
                    <input
                        type="number"
                        value={shop.interest}
                        onChange={(e) => safe(() => { shop.interest = Number(e.target.value); })}
                    />
                </label>
            </div>
            <table>
                <thead>
                    <tr>
                        <th>Category</th>
                        <th>Rule</th>
                        <th>%</th>
                        <th>Target</th>
                    </tr>
                </thead>
                <tbody>
                    {categories.map((category) => {
                        const rule = shop.excludedCategories.includes(category)
                            ? "exclude"
                            : shop.includedCategories.includes(category)
                              ? "include"
                              : "none";
                        return (
                            <tr key={category}>
                                <td>{category}</td>
                                <td>
                                    <select
                                        value={rule}
                                        onChange={(e) =>
                                            safe(() => {
                                                if (e.target.value === "include") shop.includeCategory(category);
                                                else if (e.target.value === "exclude") shop.excludeCategory(category);
                                                else shop.resetCategory(category);
                                            })
                                        }
                                    >
                                        <option value="none">—</option>
                                        <option value="include">include</option>
                                        <option value="exclude">exclude</option>
                                    </select>
                                </td>
                                <td>
                                    <input
                                        type="number"
                                        placeholder="—"
                                        value={shop.categoryInterests[category] ?? ""}
                                        onChange={(e) =>
                                            safe(() =>
                                                shop.setCategoryInterest(
                                                    category,
                                                    e.target.value === "" ? undefined : Number(e.target.value),
                                                ),
                                            )
                                        }
                                    />
                                </td>
                                <td>
                                    <input
                                        type="number"
                                        placeholder="—"
                                        value={shop.categoryTargets[category] ?? ""}
                                        onChange={(e) =>
                                            safe(() =>
                                                shop.setCategoryTarget(
                                                    category,
                                                    e.target.value === "" ? undefined : Number(e.target.value),
                                                ),
                                            )
                                        }
                                    />
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            <div className="result">{result}</div>
        </section>
    );
}

function ItemsPanel() {
    useVersion();
    const [result, show] = useResult();
    return (
        <section>
            <h2>Item definitions</h2>
            <table>
                <thead>
                    <tr>
                        <th>Item</th>
                        <th>Value</th>
                        <th>Categories</th>
                        <th>Flags</th>
                        <th />
                    </tr>
                </thead>
                <tbody>
                    {RegisteredItems.values<GameItem>().map((item) => (
                        <tr key={item.id}>
                            <td>
                                {icon(item.id)}
                                {item.name}
                            </td>
                            <td>
                                <input
                                    type="number"
                                    value={item.value}
                                    onChange={(e) => {
                                        try {
                                            item.value = Number(e.target.value);
                                            show({ success: true });
                                        } catch (error) {
                                            show({ success: false, code: "invalid_definition", message: String(error) });
                                        }
                                    }}
                                />
                            </td>
                            <td>{item.categories.join(", ")}</td>
                            <td className="muted">
                                {item.unique ? "unique " : ""}
                                {item.tradable ? "" : "not-tradable "}
                                {item.maxStack ? `max ${item.maxStack} ` : ""}
                                {item.requiredLevel ? `lvl ${item.requiredLevel}` : ""}
                            </td>
                            <td>
                                <button type="button" onClick={() => { item.unlocked = !item.unlocked; refresh(); }}>
                                    {item.unlocked ? "Lock" : "Unlock"}
                                </button>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <div className="result">{result}</div>
        </section>
    );
}

function EventsPanel() {
    useVersion();
    const issues = inventory.validateAll();
    return (
        <section>
            <h2>Events</h2>
            <div className={issues.length ? "result" : "muted"}>
                {issues.length ? `⚠️ ${issues.length} integrity issue(s)` : "state valid"}
            </div>
            <ol className="log">
                {log.map((line, index) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: append-only log
                    <li key={index}>{line}</li>
                ))}
            </ol>
        </section>
    );
}

export default function App() {
    useEffect(() => refresh(), []);
    return (
        <div className="app">
            <div className="column">
                <NarrationPanel />
                <OwnerPanel ownerId="mc" title="Player" />
                <OwnerPanel ownerId="alice" title="Alice" />
                <PlayerControls />
                <EventsPanel />
            </div>
            <div className="column">
                <ShopPanel />
                <ItemsPanel />
            </div>
        </div>
    );
}
