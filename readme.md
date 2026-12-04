# @arvarus/barn-benveg

A simple, async rule engine for TypeScript/JavaScript.

**Documentation:** <https://barn-benveg.arvarus.com/>

## How it works

The engine takes a **context** (immutable, deep-frozen input), a list of **rules**, and an optional initial **result**. On each iteration, it finds the first rule whose `evaluate` function returns `true` and runs its `action`, which returns partial updates merged into the result. This repeats until no rule evaluates to `true`.

## Installation

```bash
npm install @arvarus/barn-benveg
```

The package is ESM-only (there is no CommonJS build): use `import`, or a dynamic `import()` from CommonJS. It requires Node.js 20 or later.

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
import Engine from '@arvarus/barn-benveg';

const ruleEngine = new Engine(context, rules, initialResult);

await ruleEngine.run();

console.log(ruleEngine.getResult());
```

An engine runs one `run()` at a time: calling `run()`, `setRules()` or `setResult()` while a run is in progress throws (or rejects) an `Error` instead of silently corrupting the run. The `rules` array is copied, and must be an array (`TypeError` otherwise). See [Running again](https://barn-benveg.arvarus.com/guide/how-it-works#running-again).

## Example

```javascript
import Engine from '@arvarus/barn-benveg';

const context = { startValue: 0, endValue: 3 };
const initialResult = {};

const rules = [
  {
    name: 'Init result',
    evaluate: async (context, result) => result.count === undefined,
    action: async (context) => ({ count: context.startValue, flag: false }),
  },
  {
    name: 'Increment count while below endValue',
    evaluate: async (context, result) => !result.flag && (result.count ?? 0) < context.endValue,
    action: async (context, result) => ({ count: (result.count ?? 0) + 1 }),
  },
  {
    name: 'Set flag when endValue is reached',
    evaluate: async (context, result) => result.count === context.endValue && !result.flag,
    action: async () => ({ flag: true }),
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
  evaluate: (this: Rule, context, result) => boolean | Promise<boolean>;
  action:   (this: Rule, context, result) => Partial<Result> | Promise<Partial<Result>>;
}
```

Rules may be synchronous or asynchronous, and both can be mixed. `this` is the rule, so write `evaluate` and `action` as regular functions (not arrow functions) to use `this.swapBuffer`.

### The `Engine` type

`Engine` is both the class and a type, so an engine can be annotated: `let engine: Engine<Context, Result>` (or just `Engine`).

### Engine methods

| Method                     | Description                                                     |
| -------------------------- | --------------------------------------------------------------- |
| `setRules(rules)`          | Replace the rule list (chainable)                               |
| `setResult(result)`        | Replace the current result (partial result accepted, chainable) |
| `setInitialResult(result)` | Deprecated alias of `setResult(result)`                         |
| `getResult()`              | Return the current result                                       |
| `run(options?)`            | Execute rules; resolves with the final result                   |

### `RunOptions`

| Option          | Type     | Default | Description                                                                                                                                                                                                                                                                          |
| --------------- | -------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `maxIterations` | `number` | `1000`  | Maximum rule executions; throws if exceeded (prevents infinite loops). Must be a non-negative integer, or `Infinity` to disable the guard on purpose. Anything else is rejected before any rule runs: `TypeError` if not a number (or `NaN`), `RangeError` if negative or fractional |

The merge of each `action` result is shallow, and an own `__proto__` key in the returned object is skipped. The result is not copied: `initialResult` is the result until the first merge, and `getResult()` / `run()` return the engine's internal object, so treat it as read-only and clone it if you need a snapshot (see [How it works](https://barn-benveg.arvarus.com/guide/how-it-works)).

## Golden rules

- The `evaluate` function must return a boolean (or a promise of a boolean)
- The `evaluate` function must not change the context or the result
- The `action` function must not change the context or the result directly — return a partial result instead
- Rules are evaluated in order; the first matching rule runs, then evaluation restarts from the top

## Development

```bash
npm run compile       # compile TypeScript to bin/ (tests excluded)
npm test              # run tests with coverage (100% enforced)
npm run lint          # lint
npm run format        # format with Prettier (npm run format:check only checks)
npm run docs:dev      # generate the API reference, then serve the docs site locally
npm run docs:build    # generate the API reference and build the docs site
npm run test:package  # pack, install and smoke-test the published package
```

The package has no runtime dependencies. Tests enforce 100% code coverage (`coverageThreshold` in `jest.config.ts`).

`bin/` is the build output (git-ignored, and the code published to npm). The [examples](https://github.com/arvarus/barn-benveg/tree/master/examples) import it, so run `npm run compile` before running them with `node examples/01-counter.js`.

## Contributing

Commits and pull request titles follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) (`feat: …`, `fix: …`, `docs: …`, `ci: …`), checked by commitlint in CI. Pull requests are squash-merged, so the title becomes the commit message.

Releases are automated by [release-please](https://github.com/googleapis/release-please): a release pull request is kept open on `master` (version bump and `CHANGELOG.md` from the commits); merging it creates the tag and the GitHub release, then publishes the package to npm.

## Changelog

See [CHANGELOG.md](https://github.com/arvarus/barn-benveg/blob/master/CHANGELOG.md) and the [GitHub releases](https://github.com/arvarus/barn-benveg/releases).

## License

GPL-3.0-only
