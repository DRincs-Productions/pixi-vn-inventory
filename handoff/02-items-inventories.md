# Items and inventories
Depends on 01. Primary feature of the library.
Support stable item definition IDs, metadata, categories, stack limits and distinct instances when individual state is needed. Support multiple owners and containers (player, chest, shop, loot). Add, remove, query, count, split, merge and transfer quantities; enforce configurable capacity and item limits. Keep definition data separate from mutable ownership state conceptually; implementation is up to maintainer.
Acceptance: unknown IDs, invalid quantities and duplicate instance IDs are rejected; stack limits and capacity are respected; failed transfers leave both inventories unchanged; successful transfers conserve quantities and instance metadata. Test empty/full containers and partial stacks.
Open decisions: slot-based vs list-based representation, capacity model, instance identity and partial operation policy.
