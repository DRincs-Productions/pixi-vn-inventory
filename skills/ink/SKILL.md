---

name: pixi-vn-inventory-ink
description: Use when writing .ink files in a Pixi'VN project that uses @drincs/pixi-vn-inventory — every inventory hashtag command (# add item, # remove item, # transfer item, # equip/unequip item, # add/remove/set/transfer money, # unlock/lock item, # edit item value, # add/remove category, # buy item, # sell item, # restock shop(s), # include/exclude/reset category in shop, # edit shop interest, # set category interest/target) and the variables ({mc_money}, {mc_quantity_apple}, {mc_category_food}, {mc_equipped_sword}, {apple_value}, {apple_unlocked}, {market_buy_price_apple}) for conditions, plus createInventoryHandler setup.
---

# Inventory in ink

Requires `createInventoryHandler()` from `@drincs/pixi-vn-inventory/ink` (see setup.md of the
`pixi-vn-inventory` skill). Commands run through the same APIs as TypeScript, with the same
validation and transactions, and change the same saved state.

## Commands

```ink
# add item apple to mc
# add item apple to mc quantity 3
# remove item apple from mc quantity 2
# transfer item key from mc to alice

# equip item sword to mc
# unequip item sword from mc

# add money 50 to mc
# remove money 20 from mc
# set money 100 to mc
# transfer money 15 from mc to alice

# unlock item gem
# lock item gem
# edit item apple value 12
# add category fruit to item apple
# remove category food from item apple

# buy item apple from market
# buy item apple from market quantity 2 customer alice
# sell item dagger to blacksmith
# restock shop market
# restock shops

# include category weapons in shop blacksmith
# exclude category weapons in shop blacksmith
# reset category weapons in shop blacksmith
# edit shop market interest 30
# set category food interest 10 in shop market
# set category food target 40 in shop market
# set category food interest none in shop market
```

- IDs are item, shop and character IDs; with the generated ID lists passed to
  `createInventoryHandler`, an unknown ID is a validation error.
- `# equip` accepts any item in the character's inventory: the limits that the game applies in its UI
  or functions are not checked. Check them with an ink condition when they matter.
- `# buy`/`# sell` use the configured `customerId` unless `customer <id>` is given.
- A command that fails (not enough money, unique item already owned, ...) changes nothing and is
  reported with `console.warn` (or the `onFailure` option); the story continues. Check conditions
  first when the story depends on the outcome.

## Variables

| Variable                                                  | Value                                                  |
| --------------------------------------------------------- | ------------------------------------------------------ |
| `{<owner>_money}`                                         | money, e.g. `{mc_money}`                               |
| `{<owner>_quantity_<item>}`                               | units owned, e.g. `{mc_quantity_apple}`                |
| `{<owner>_category_<category>}`                           | visible units of a category, e.g. `{mc_category_food}` |
| `{<character>_equipped_<item>}`                           | whether it is equipped, e.g. `{mc_equipped_sword}`     |
| `{<item>_value}`, `{<item>_unlocked}`                     | current item properties                                |
| `{<shop>_buy_price_<item>}`, `{<shop>_sell_price_<item>}` | current unit prices (0 if not traded there)            |

```ink
{ mc_money >= market_buy_price_apple:
    # buy item apple from market
    You buy an apple.
- else:
    You can't afford an apple.
}
{ mc_quantity_key > 0: You open the door with the key. }
```

## Rules

- Write story-side changes (rewards, purchases, unlocks) in ink; define items and shops in
  TypeScript.
- Use transfers, not remove + add, when an item changes hands.
- For several changes that must succeed together (crafting), write a TypeScript function with
  `inventory.transaction` and call it from a custom hashtag command.
