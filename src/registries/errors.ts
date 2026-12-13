/**
 * The code of a failed inventory, shop or registration operation.
 *
 * | Code | Meaning |
 * | --- | --- |
 * | `invalid_id` | An ID is not a non-empty string. |
 * | `unknown_owner` | The owner is neither a registered character nor a registered shop. |
 * | `owner_collision` | The same ID is registered both as a character and as a shop. |
 * | `same_owner` | Source and destination of a transfer or trade are the same owner. |
 * | `unknown_item` | The item is not registered. |
 * | `unknown_shop` | The shop is not registered. |
 * | `duplicate_id` | A different definition is already registered with the same ID. |
 * | `invalid_definition` | A definition (or a change to a mutable property) is not valid. |
 * | `invalid_quantity` | A quantity is not a non-negative safe integer. |
 * | `invalid_amount` | An amount of money is not a non-negative safe integer. |
 * | `insufficient_quantity` | The owner does not have enough units of the item. |
 * | `insufficient_money` | The owner does not have enough money. |
 * | `max_stack_exceeded` | The result would exceed the item's `maxStack` in one inventory. |
 * | `unique_violation` | The result would put more than one unit of a unique item in the game. |
 * | `overflow` | The result would exceed `Number.MAX_SAFE_INTEGER`. |
 * | `item_locked` | The item is locked and cannot be traded or restocked. |
 * | `item_not_tradable` | The item is not tradable. |
 * | `not_in_catalog` | The item is not in the shop's effective catalog. |
 * | `target_exceeded` | The shop would hold more than its target quantity. |
 * | `trade_rejected` | A custom eligibility rule (`validateTrade`) rejected the trade. |
 * | `transaction_aborted` | An earlier operation of the same transaction already failed. |
 * | `async_transaction` | A transaction callback returned a promise. |
 * | `exception` | The transaction callback threw. |
 * | `invalid_state` | A saved state cannot be restored. |
 */
export type InventoryErrorCode =
    | "invalid_id"
    | "unknown_owner"
    | "owner_collision"
    | "same_owner"
    | "unknown_item"
    | "unknown_shop"
    | "duplicate_id"
    | "invalid_definition"
    | "invalid_quantity"
    | "invalid_amount"
    | "insufficient_quantity"
    | "insufficient_money"
    | "max_stack_exceeded"
    | "unique_violation"
    | "overflow"
    | "item_locked"
    | "item_not_tradable"
    | "not_in_catalog"
    | "target_exceeded"
    | "trade_rejected"
    | "transaction_aborted"
    | "async_transaction"
    | "exception"
    | "invalid_state";

/**
 * A failed operation. Plain and JSON-serializable, so it can be logged, stored or returned through
 * the testing bridge.
 */
export interface InventoryFailure {
    success: false;
    code: InventoryErrorCode;
    message: string;
    details?: Record<string, unknown>;
}

/**
 * The result of every inventory and shop mutation and preflight check (`can*`).
 *
 * Operations never throw for invalid input or broken rules: they return a failure and leave the
 * state unchanged. Check `success` (a result object is always truthy).
 *
 * @example
 * ```ts
 * const result = inventory.addItem("mc", "apple", 2);
 * if (!result.success) {
 *     console.warn(result.code, result.message);
 * }
 * ```
 */
export type InventoryResult = { success: true } | InventoryFailure;

/** The successful {@link InventoryResult}. */
export const SUCCESS: InventoryResult = Object.freeze({ success: true as const });

/**
 * Create a failed {@link InventoryResult}. Use it in custom eligibility rules
 * (`validateTrade`) to return a meaningful message.
 * @param code The error code; custom rules usually use `"trade_rejected"`.
 * @param message A human-readable description.
 * @param details Optional serializable data describing the failure.
 */
export function failure(
    code: InventoryErrorCode,
    message: string,
    details?: Record<string, unknown>,
): InventoryFailure {
    return details ? { success: false, code, message, details } : { success: false, code, message };
}

/**
 * Thrown by registration (`RegisteredItems.add`, `RegisteredShops.add`), by setters of mutable
 * definition properties and by a strict restore of an invalid save.
 * Inventory and shop operations return an {@link InventoryResult} instead.
 */
export class InventoryError extends Error {
    readonly code: InventoryErrorCode;
    readonly details?: Record<string, unknown>;
    constructor(code: InventoryErrorCode, message: string, details?: Record<string, unknown>) {
        super(`[Pixi'VN Inventory] ${message}`);
        this.name = "InventoryError";
        this.code = code;
        this.details = details;
    }
    /** @returns The same error as a failed {@link InventoryResult}. */
    toResult(): InventoryFailure {
        return failure(this.code, this.message, this.details);
    }
}
