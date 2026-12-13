/**
 * The standard pricing policy. With `V` = current `item.value` and `i` = effective interest / 100:
 *
 * | Price | Formula | Rounding |
 * | --- | --- | --- |
 * | Customer buys from the shop | `V * (1 + i)` | up (`ceil`) |
 * | Customer sells to the shop | `V * (1 - i)` | down (`floor`), never below 0 |
 * | Restock cost per unit | `V` | up (`ceil`) |
 *
 * Money is an integer; rounding always favors the shop, so the shop never loses money to
 * rounding. Prices are per unit; a quantity multiplies the unit price.
 */
export const pricing = {
    /** The price per unit a customer pays to buy from a shop. */
    buyUnitPrice(value: number, interest: number): number {
        return roundUp((value * (100 + interest)) / 100);
    },
    /** The price per unit a customer receives when selling to a shop. */
    sellUnitPrice(value: number, interest: number): number {
        return Math.max(0, roundDown((value * (100 - interest)) / 100));
    },
    /** The price per unit a shop pays when restocking. */
    restockUnitCost(value: number): number {
        return roundUp(value);
    },
};

// Remove floating point noise (e.g. 10 * 1.2 = 12.000000000000002) before rounding.
function clean(value: number): number {
    return Number(value.toPrecision(12));
}

function roundUp(value: number): number {
    return Math.ceil(clean(value));
}

function roundDown(value: number): number {
    return Math.floor(clean(value));
}
