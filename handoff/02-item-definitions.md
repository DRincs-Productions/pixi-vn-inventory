# Handoff 02 — Item definitions and registration

## Objective

Provide an extensible item definition system modeled on Pixi’VN characters. Inspect Pixi’VN's actual character interfaces, CharacterBaseModel, RegisteredCharacters, extensible ID typing and stored-property patterns (including CharacterStoredClass/StoredClassModel where applicable). Consult Reldens item features as described in handoff 01.

## Public contract

Expose Item, ItemId, ItemBaseModel and RegisteredItems. Names follow the agreed API convention; use Pixi’VN's actual extensible ID typing pattern so developers can declare their own item IDs and get type checking/autocompletion.

The minimum Item contract is:

| Property | Type | Default | Mutable during play |
| --- | --- | --- | --- |
| id | string | required | no |
| name | string | required | no |
| value | number | required | yes |
| unique | boolean | false | no |
| tradable | boolean | true | no |
| maxStack | number or undefined | unset | no |
| unlocked | boolean | true | yes |
| categories | string[] | empty list | yes |

Optional properties must have their documented effective defaults even for plain objects implementing Item. The ID is stable and immutable. The name is display metadata. Value is the reference economic value, not necessarily a shop price. Value, unlocked and categories are the built-in mutable definition properties; persist their changes with Pixi’VN, restore them on load/rollback, and reset them on new game.

The identifier must not be empty; value must be finite and nonnegative; optional boolean flags must be valid booleans when present; maxStack, if set, must be a positive safe integer. Enforce validation on registration and supported mutations, including mutable values. Static contract properties cannot be changed through supported APIs after registration.

## Extensibility and default model

Accept plain objects and custom classes satisfying Item without requiring inheritance. Preserve their identity, custom properties, methods, getters and setters on registration. Provide ItemBaseModel as a convenient, extensible implementation, with optional utility metadata such as description, icon, image, rarity, weight and discardable; these are not mandatory Item fields and do not impose extra gameplay systems. Their precise representation is left to the maintainer. Do not automatically persist arbitrary custom properties.

Document how custom implementations must integrate mutable properties with Pixi’VN persistence and validation; ensure the public contract works for supported custom objects/classes. Verify the character-model pattern rather than assuming TypeScript readonly alone enforces runtime invariants.

## Registration

RegisteredItems must support adding one or multiple definitions, retrieving by typed ID, listing definitions and checking registration. Reject different definitions sharing an ID. Registration does not create physical stock. Register definitions during initialization; preserve class behavior rather than cloning instances into plain objects.

## Category aliases

An item may belong to multiple categories, such as a sword belonging to both "armi" (weapons) and "acciaio" (steel). Categories are simple string aliases/tags, not separate items, inheritance hierarchies or a new inventory entity. An item without categories has an empty list by default. Keep the item ID as its only ownership identifier: matching multiple aliases must never duplicate stock or definitions.

Expose categories as part of the Item contract and the default model. They can be changed during gameplay; validate nonempty string aliases, treat duplicates as one membership, and provide supported mutation mechanisms that preserve validation and persistence (including protection against untracked in-place array edits). Persist changes, restore them during load/rollback, and reset to initial categories on a new game using Pixi’VN custom save data.

Category membership must be resolved from current registered item definitions, not copied into inventory entries. Provide category-based definition lookup/filtering and use the same membership semantics in inventory queries and shop rules (handoffs 03 and 04). Changing an alias affects eligibility and category pricing immediately but must not create, transfer or delete owned items.

## Constraints

- unique: at most one unit across all inventories in a game, including characters and shops. Transfers do not create a second unit. Check all mutations, shop restocking and restored state.
- maxStack: despite the name, this is the maximum total quantity of that item in ONE inventory, not the size of a slot or separate stack. Unset means no item-specific limit. No stackable property, stacks or slots. The global unique constraint takes precedence.
- tradable: false prohibits commercial buying/selling and shop restocking, but does not prohibit ordinary non-commercial transfers.
- unlocked: false hides the item from normal public inventory/shop product listings and prevents trade/restocking. Keep its definition registered; internal integrity checks and explicit definition lookups must still be able to access it. Relocking does not destroy owned quantities. Unlocking makes existing stock visible again and allows eligible restocking.

Validate constraints consistently across handoffs 03 and 04. Detect existing invalid state (e.g. duplicated unique items) and report it rather than silently deleting stock. Do not install invalid restored inventory state without an explicit resolution policy.

## Persistence

Use the mechanism in handoff 01. Save mutable definition state and refer to definitions by ID in inventory data; do not serialize entire registered objects or static metadata.

## Acceptance criteria

- Plain objects, custom classes and subclasses of ItemBaseModel register successfully and retain behavior.
- Typed ID lookup, bulk registration, defaults and duplicate ID validation work.
- Value, unlocked and categories are mutable, validated and correctly persisted/reset; static fields are stable.
- An item can have multiple category aliases; matching multiple aliases never duplicates stock, and changing memberships updates category queries and shop eligibility.
- Registration creates no inventory stock.
- Constraints are documented and enforced across inventory and shop operations, with invalid states detectable.

Inventory management is specified in handoff 03; trading and restocking in handoff 04.
