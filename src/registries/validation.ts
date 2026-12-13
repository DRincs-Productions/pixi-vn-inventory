import { InventoryError } from "./errors";

export function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.length > 0;
}

/** A non-negative safe integer: quantities and money. */
export function isCount(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function validateId(id: unknown, kind: string): string {
    if (!isNonEmptyString(id)) {
        throw new InventoryError("invalid_id", `The ${kind} id must be a non-empty string.`, {
            id: String(id),
        });
    }
    return id;
}

export function validateItemValue(value: unknown, itemId: string): number {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
        throw new InventoryError(
            "invalid_definition",
            `The value of item "${itemId}" must be a finite non-negative number.`,
            { itemId, value: String(value) },
        );
    }
    return value;
}

export function validateBoolean(value: unknown, property: string, id: string): boolean {
    if (typeof value !== "boolean") {
        throw new InventoryError(
            "invalid_definition",
            `The "${property}" property of "${id}" must be a boolean.`,
            { id, property, value: String(value) },
        );
    }
    return value;
}

export function validateMaxStack(value: unknown, itemId: string): number | undefined {
    if (value === undefined) return undefined;
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value <= 0) {
        throw new InventoryError(
            "invalid_definition",
            `The maxStack of item "${itemId}" must be a positive safe integer.`,
            { itemId, maxStack: String(value) },
        );
    }
    return value;
}

/**
 * Validate a list of category aliases: non-empty strings, duplicates removed (first occurrence
 * order kept).
 */
export function validateCategories(value: unknown, property: string, id: string): string[] {
    if (value === undefined) return [];
    if (!Array.isArray(value) || !value.every(isNonEmptyString)) {
        throw new InventoryError(
            "invalid_definition",
            `The "${property}" property of "${id}" must be an array of non-empty strings.`,
            { id, property },
        );
    }
    return [...new Set(value as string[])];
}

/** A commercial percentage: finite, from 0 to 100. */
export function validatePercentage(value: unknown, property: string, id: string): number {
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100) {
        throw new InventoryError(
            "invalid_definition",
            `The "${property}" of shop "${id}" must be a finite number from 0 to 100.`,
            { id, property, value: String(value) },
        );
    }
    return value;
}

/** A record of non-empty keys to values validated by `check`. Returns a fresh copy. */
export function validateRecord<T>(
    value: unknown,
    property: string,
    id: string,
    check: (entry: unknown, key: string) => T,
): Record<string, T> {
    if (value === undefined) return {};
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new InventoryError(
            "invalid_definition",
            `The "${property}" property of "${id}" must be an object.`,
            { id, property },
        );
    }
    const result: Record<string, T> = {};
    for (const [key, entry] of Object.entries(value)) {
        if (!isNonEmptyString(key)) {
            throw new InventoryError(
                "invalid_definition",
                `The "${property}" property of "${id}" has an empty key.`,
                { id, property },
            );
        }
        result[key] = check(entry, key);
    }
    return result;
}

export function validateCountRecord(
    value: unknown,
    property: string,
    id: string,
): Record<string, number> {
    return validateRecord(value, property, id, (entry, key) => {
        if (!isCount(entry)) {
            throw new InventoryError(
                "invalid_definition",
                `"${property}.${key}" of "${id}" must be a non-negative safe integer.`,
                { id, property, key, value: String(entry) },
            );
        }
        return entry;
    });
}
