# Reference audit
Goal: reuse and improve suitable functionality, not install the reference packages as dependencies.
- Clone https://github.com/damian-pastorini/reldens-items.git and record the commit.
- Run npm view miaoda-game-inventory-core repository; clone the verified repository if available. Otherwise use npm pack miaoda-game-inventory-core and inspect the archive and source maps.
- Record exact versions, licenses, copyright notices, source availability, dependencies and test results. Do not copy code until redistribution rights are verified. Preserve required notices for copied or adapted code.
- Compare item definitions, instances, stacks, containers, limits, equipment, wallet, exchange, events and persistence. Map each feature to source files/tests and decide reuse, rewrite or omit with reasons.
- Reldens documentation: https://www.reldens.com/documentation/packages/items-architecture
- Miaoda package: https://www.npmjs.com/package/miaoda-game-inventory-core
Acceptance: reproducible reference checkout or documented fallback; feature matrix with provenance and license review; maintainer approval before integration. No source audit has been completed yet.
