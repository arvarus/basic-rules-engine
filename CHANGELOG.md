# Changelog

## [4.1.0](https://github.com/arvarus/barn-benveg/compare/v4.0.2...v4.1.0) (2026-12-04)


### Features

* **types:** export an Engine type, accept synchronous rules and type this in rules ([#62](https://github.com/arvarus/barn-benveg/issues/62)) ([2f8101f](https://github.com/arvarus/barn-benveg/commit/2f8101f466152491b52ad141a53afbef303d5cfc))


### Documentation

* fix inaccuracies between readme, docs site, JSDoc and examples ([#61](https://github.com/arvarus/barn-benveg/issues/61)) ([8a10fe4](https://github.com/arvarus/barn-benveg/commit/8a10fe443da1db3d5153c8a66809b4445f2f332b))

## [4.0.2](https://github.com/arvarus/barn-benveg/compare/v4.0.1...v4.0.2) (2026-11-30)


### Bug Fixes

* **deep-freeze:** do not freeze shared prototypes and built-ins, and bound the recursion ([#54](https://github.com/arvarus/barn-benveg/issues/54)) ([ace507a](https://github.com/arvarus/barn-benveg/commit/ace507af266af32d5348c5557db78d05708a3918))

## [4.0.1](https://github.com/arvarus/barn-benveg/compare/v4.0.0...v4.0.1) (2026-11-29)


### Bug Fixes

* **deps:** update vulnerable dev dependencies ([#52](https://github.com/arvarus/barn-benveg/issues/52)) ([779d7c8](https://github.com/arvarus/barn-benveg/commit/779d7c8dd1a2605e6a730aa29503f6360a977f8e))
* **engine:** reject concurrent runs and copy the rules ([#51](https://github.com/arvarus/barn-benveg/issues/51)) ([891346d](https://github.com/arvarus/barn-benveg/commit/891346dbb1b8631b4b9e1f3eb55b67bcc3ba5863))
* **engine:** validate maxIterations and skip own __proto__ keys when merging ([#50](https://github.com/arvarus/barn-benveg/issues/50)) ([66db369](https://github.com/arvarus/barn-benveg/commit/66db369075030e32b1463238f28c89966d43cc08))

## [4.0.0](https://github.com/arvarus/barn-benveg/compare/v3.0.1...v4.0.0) (2026-11-28)


### ⚠ BREAKING CHANGES

* **rename:** the package is renamed from `@arvarus/basic-rules-engine` to `@arvarus/barn-benveg`. Install the new package and update imports; the public API is unchanged. The old package is deprecated.

### Features

* **rename:** rename project to barn-benveg ([#45](https://github.com/arvarus/barn-benveg/issues/45)) ([75818d6](https://github.com/arvarus/barn-benveg/commit/75818d66d355d2db5376dac4f8faecd2b50c6d61))


### Bug Fixes

* **docs:** serve the documentation site from the custom domain root ([#49](https://github.com/arvarus/barn-benveg/issues/49)) ([4ad8897](https://github.com/arvarus/barn-benveg/commit/4ad88978a0c4d3ecebda2c2ecddce9de7863f05c))


### Documentation

* add documentation site with GitHub Pages ([#47](https://github.com/arvarus/barn-benveg/issues/47)) ([81c3600](https://github.com/arvarus/barn-benveg/commit/81c36007f9f1aa0637ac52ff1a63d124e6e0a8c6))
