# Getting started

## Install

```bash
npm install @arvarus/barn-benveg
```

The package is an ES module, written in TypeScript and shipped with its type declarations. It has no runtime dependency.

The engine is the default export. Types such as `Rule` and `RunOptions` are exported by name:

```ts
import Engine, { type Rule, type RunOptions } from '@arvarus/barn-benveg';
```

## Your first rules

An engine takes three things: a **context** (the input, which rules cannot change), a list of **rules**, and optionally an **initial result**.

```ts
import Engine, { type Rule } from '@arvarus/barn-benveg';

type Context = { startValue: number; endValue: number };
type Result = { count: number; flag: boolean };

const context: Context = { startValue: 0, endValue: 3 };

const rules: Array<Rule<Context, Result>> = [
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

const engine = new Engine<Context, Result>(context, rules);
const result = await engine.run();

console.log(result);
// { count: 3, flag: true }
```

Each rule has:

- `evaluate(context, result)`: resolves to `true` when the rule applies.
- `action(context, result)`: resolves to the properties to set in the result.
- `name` (optional): a label, for readability. The engine does not use it.
- `swapBuffer` (optional): storage local to the rule. See [How it works](./how-it-works#the-swap-buffer).

The `result` passed to rules is a `Partial` of your result type, because a property only exists once a rule has set it. That is why the first rule above checks `result.count === undefined`.

## Using the engine

| Method                                        | Description                                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `new Engine(context, rules?, initialResult?)` | Creates an engine. `rules` (copied) defaults to `[]` and `initialResult` to `{}`                 |
| `run(options?)`                               | Runs the rules until none applies, and resolves with the final result. One run at a time         |
| `getResult()`                                 | Returns the current result                                                                       |
| `setRules(rules)`                             | Replaces the rules (copied). Returns the engine, so calls can be chained. Not during a run       |
| `setInitialResult(result)`                    | Replaces the current result (a partial result is accepted). Returns the engine. Not during a run |

`run` accepts `{ maxIterations }`, which defaults to `1000`. See [Limiting iterations](./how-it-works#limiting-iterations).

An engine is not re-entrant: see [Running again](./how-it-works#running-again) for what happens when `run`, `setRules` or `setInitialResult` is called while a run is in progress.

## Golden rules

- `evaluate` must resolve to a boolean.
- `evaluate` must not change the context or the result.
- `action` must not change the context or the result directly: return a partial result instead.
- Rules are evaluated in order. The first matching rule runs, then evaluation restarts from the top.

## Next steps

- Understand the loop in [How it works](./how-it-works).
- Browse the runnable [examples](./examples).
- Look up every type in the [API reference](/reference/api/).
