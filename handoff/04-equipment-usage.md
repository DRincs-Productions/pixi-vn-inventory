# Equipment and item usage
Depends on 02. Adapt useful equipment and consumable behavior from the reference audit. Support configurable slots, eligibility rules, equip/unequip, usage limits and item effects through game-defined behavior. Do not hardcode a combat or stats system. Preserve instance state and prevent equipped items from being duplicated or transferred inconsistently.
Acceptance: incompatible equipment rejected; replacing equipment handles capacity safely; consumption only succeeds when requirements and effects succeed; repeated equip/unequip does not duplicate bonuses. Define effect failure and rollback semantics before implementation.
Open decisions: durability, cooldowns, modifier integration, equipment ownership model and priority relative to commerce.
