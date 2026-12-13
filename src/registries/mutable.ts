import { type DefinitionKind, cloneData, inventoryState } from "./state";

/**
 * How one mutable definition property is validated and copied.
 * @internal
 */
export interface MutablePropertySpec<T = unknown> {
    /** Validate a new value (throws an `InventoryError`) and return the value to store. */
    validate(value: unknown): T;
    /** The value used when the definition does not set the property. */
    fallback: T;
    /** Turn the stored value into the value returned by the getter (e.g. freeze arrays). */
    output?(value: T): unknown;
}

function findDescriptor(target: object, property: string): PropertyDescriptor | undefined {
    let current: object | null = target;
    while (current && current !== Object.prototype) {
        const descriptor = Object.getOwnPropertyDescriptor(current, property);
        if (descriptor) return descriptor;
        current = Object.getPrototypeOf(current);
    }
    return undefined;
}

/**
 * Make the mutable properties of a registered plain object (or of a class instance that stores
 * them as fields) persistent: each data property becomes an accessor whose changes are validated
 * and kept in the inventory game state. Properties already implemented with a getter/setter are
 * left untouched: such a class is responsible for its own persistence (extend `ItemStoredClass`
 * or `ShopStoredClass`).
 * @internal
 */
export function bindMutableProperties(
    target: object,
    kind: DefinitionKind,
    id: string,
    specs: Record<string, MutablePropertySpec>,
): void {
    for (const [property, spec] of Object.entries(specs)) {
        const descriptor = findDescriptor(target, property);
        if (descriptor && (descriptor.get || descriptor.set)) continue;
        const initial =
            descriptor && descriptor.value !== undefined
                ? spec.validate(descriptor.value)
                : spec.fallback;
        const own = Object.getOwnPropertyDescriptor(target, property);
        // Frozen or sealed objects cannot be made persistent: their values stay static.
        if (own ? !own.configurable : !Object.isExtensible(target)) continue;
        Object.defineProperty(target, property, {
            configurable: true,
            enumerable: true,
            get() {
                const stored = inventoryState.getDefinitionProperty(kind, id, property);
                const value = stored === undefined ? cloneData(initial) : stored;
                return spec.output ? spec.output(value) : value;
            },
            set(value: unknown) {
                inventoryState.setDefinitionProperty(
                    kind,
                    id,
                    property,
                    value === undefined ? undefined : spec.validate(value),
                );
            },
        });
    }
}

/**
 * Make the static contract properties of a registered object read-only, when they are plain data
 * properties. Getters are left untouched.
 * @internal
 */
export function freezeStaticProperties(target: object, properties: readonly string[]): void {
    for (const property of properties) {
        const descriptor = Object.getOwnPropertyDescriptor(target, property);
        if (!descriptor || !("value" in descriptor) || !descriptor.configurable) continue;
        Object.defineProperty(target, property, { ...descriptor, writable: false });
    }
}

export function freezeList(value: readonly string[]): readonly string[] {
    return Object.freeze([...value]);
}

export function freezeRecord<T>(value: Record<string, T>): Readonly<Record<string, T>> {
    return Object.freeze({ ...value });
}
