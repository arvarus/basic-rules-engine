# @arvarus/barn-benveg

A simple, async rule engine for TypeScript/JavaScript.

**Documentation:** <https://barn-benveg.arvarus.com/>

## How it works

The engine takes a **context** (immutable, deep-frozen input), a list of **rules**, and an optional initial **result**. On each iteration, it finds the first rule whose `evaluate` function returns `true` and runs its `action`, which returns partial updates merged into the result. This repeats until no rule evaluates to `true`.

## Installation

```bash
npm install @arvarus/barn-benveg
```

## Migrating from @arvarus/basic-rules-engine

This package is the new name of `@arvarus/basic-rules-engine` (4.0.0 is the first release under the new name). The API is unchanged. To migrate:

1. Install the new package and remove the old one:

   ```bash
   npm uninstall @arvarus/basic-rules-engine
   npm install @arvarus/barn-benveg
   ```

2. Update your imports:

   ```diff
   - import Engine from '@arvarus/basic-rules-engine';
   + import Engine from '@arvarus/barn-benveg';
   ```

The old package is deprecated and will not receive further updates.

## Usage

```javascript
const ruleEngine = new Engine(context, rules, initialResult);

await ruleEngine.run();

console.log(ruleEngine.getResult());
```

An engine runs one `run()` at a time: calling `run()`, `setRules()` or `setInitialResult()` while a run is in progress throws (or rejects) an `Error` instead of silently corrupting the run. The `rules` array is copied, and must be an array (`TypeError` otherwise). See [Running again](https://barn-benveg.arvarus.com/guide/how-it-works#running-again).

## Example

```javascript
import Engine from '@arvarus/barn-benveg';

const context = { startValue: 0, endValue: 3 };
const initialResult = {};

const rules = [
  {
    name: 'Init result',
    evaluate: async (context, result) => result.count == undefined,
    action: async (context) => Promise.resolve({ count: context.startValue, flag: false }),
  },
  {
    name: 'Increment count when less than 3',
    evaluate: async (context, result) =>
      Promise.resolve(result.flag !== true && (result.count ?? 0) < context.endValue),
    action: async (context, result) => Promise.resolve({ count: (result.count ?? 0) + 1 }),
  },
  {
    name: 'Set flag when count equals 3',
    evaluate: async (context, result) =>
      Promise.resolve(result.count === context.endValue && !result.flag),
    action: async () => Promise.resolve({ flag: true }),
  },
];

const ruleEngine = new Engine(context, rules, initialResult);

await ruleEngine.run();

console.log(ruleEngine.getResult());
// { count: 3, flag: true }
```

More runnable examples live in the [examples/](https://github.com/arvarus/barn-benveg/tree/master/examples) folder (not included in the npm package):

- [01-counter.js](https://github.com/arvarus/barn-benveg/blob/master/examples/01-counter.js) — the basics: context, rules, result merging
- [02-shopping-cart.js](https://github.com/arvarus/barn-benveg/blob/master/examples/02-shopping-cart.js) — ordered business rules (pricing and discounts)
- [03-approval-workflow.js](https://github.com/arvarus/barn-benveg/blob/master/examples/03-approval-workflow.js) — `swapBuffer` and `maxIterations`

## API

### `new Engine(context, rules?, initialResult?)`

| Parameter       | Type     | Description                           |
| --------------- | -------- | ------------------------------------- |
| `context`       | `object` | Immutable input data (deep-frozen)    |
| `rules`         | `Rule[]` | Ordered list of rules (default: `[]`) |
| `initialResult` | `object` | Starting result state (default: `{}`) |

### Rule shape

```typescript
{
  name?: string;
  swapBuffer?: object;          // mutable storage local to the rule, shared between evaluate and action
  evaluate: (context, result) => Promise<boolean>;
  action:   (context, result) => Promise<Partial<Result>>;
}
```

### Engine methods

| Method                     | Description                                                     |
| -------------------------- | --------------------------------------------------------------- |
| `setRules(rules)`          | Replace the rule list (chainable)                               |
| `setInitialResult(result)` | Replace the current result (partial result accepted, chainable) |
| `getResult()`              | Return the current result                                       |
| `run(options?)`            | Execute rules; resolves with the final result                   |

### `RunOptions`

| Option          | Type     | Default | Description                                                                                                                                                                                                                                                                          |
| --------------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `maxIterations` | `number` | `1000`  | Maximum rule executions; throws if exceeded (prevents infinite loops). Must be a non-negative integer, or `Infinity` to disable the guard on purpose. Anything else is rejected before any rule runs: `TypeError` if not a number (or `NaN`), `RangeError` if negative or fractional |

The merge of each `action` result is shallow, and an own `__proto__` key in the returned object is skipped. The result is not copied: `initialResult` is the result until the first merge, and `getResult()` / `run()` return the engine's internal object, so treat it as read-only and clone it if you need a snapshot (see [How it works](https://barn-benveg.arvarus.com/guide/how-it-works)).

## Golden rules

- The `evaluate` function must return a boolean
- The `evaluate` function must not change the context or the result
- The `action` function must not change the context or the result directly — return a partial result instead
- Rules are evaluated in order; the first matching rule runs, then evaluation restarts from the top

## Development

```bash
npm run compile   # compile TypeScript (bin/, tests excluded)
npm test          # run tests with coverage (100% enforced)
npm run lint      # lint
npm run format    # format with Prettier (npm run format:check only checks)
npm run test:package  # pack, install and smoke-test the published package
```

The package has no runtime dependencies. Tests enforce 100% code coverage (`coverageThreshold` in `jest.config.ts`).

## Contributing

Commits and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) (`feat: …`, `fix: …`, `docs: …`, `ci: …`), checked by commitlint in CI. Pull requests are squash-merged, so the title becomes the commit message.

Releases are automated by [release-please](https://github.com/googleapis/release-please): a release pull request is kept open on `master` (version bump and `CHANGELOG.md` from the commits); merging it creates the tag and the GitHub release, then publishes the package to npm.

## History

- 4.0.x: (Breaking change) package renamed from `@arvarus/basic-rules-engine` to `@arvarus/barn-benveg` (API unchanged)
- 3.0.x:
  - simplified build (no more `copyfiles`)
  - `setInitialResult` accepts a partial result
  - runnable `examples/` folder
  - 100% coverage enforced,
  - `exports` field (internal modules like `deep-freeze` are no longer deep-importable)
- 2.2.x: removed external `deep-freeze-strict` dependency (built-in implementation)
- 2.1.x: `run` now accepts `RunOptions` (`maxIterations`)
- 2.0.x: (Breaking change) `run` now returns the result
- 1.0.x: initial version

## License

GPL-3.0-only
