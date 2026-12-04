# How it works

barn-benveg is a small loop around three inputs: a **context**, an ordered list of **rules**, and a **result** that grows as rules run.

## The loop

When you call `run()`, the engine repeats the following until no rule applies:

1. Go through the rules **in order**, from the first one, and call `evaluate(context, result)` on each. Stop at the first rule that returns (or resolves to) `true`. If there is none, `run()` resolves with the current result.
2. Call that rule's `action(context, result)`, which returns (or resolves to) a partial result.
3. Merge the partial result into the result, then go back to step 1.

```
        ┌───────────────────────────────────────┐
        ▼                                       │
  find the first rule                           │
  whose evaluate is true ── none ──▶ return the result
        │
        ▼ found
  run its action, merge the update ─────────────┘
```

Two consequences are worth keeping in mind:

- **Order is priority.** When several rules apply, the first one in the list wins. After it runs, evaluation restarts from the top, so an earlier rule can apply again as soon as the result changes.
- **Rules re-run.** A rule that stays true after its action runs again and again. Guard each rule on what is already in the result (for example `result.total === undefined`), so that it stops matching once it has done its job.

Rules are evaluated one at a time, never in parallel, and an engine runs one `run()` at a time (see [Running again](#running-again)).

## The context is immutable

The context is the input of the engine. When the engine is created, it **deep-freezes** it: the object itself, and every nested object, array and function reachable from it, become read-only. Writing to it in strict mode throws a `TypeError`, and silently does nothing otherwise.

The freeze happens in place, on the object you pass: the same object is frozen for the rest of your program. Pass a copy if you need to keep modifying yours.

The engine freezes the **data** you give it, and nothing that is shared with the rest of your program:

- **What is frozen.** The context, and every object or array reachable through its own data properties (string and symbol keys), at any depth. Cyclic structures are fine, and very deep ones do not overflow the stack.
- **Functions** are frozen themselves, but their properties are not followed: a function's `prototype` and its static members are left alone. Putting a class or a constructor in the context therefore never freezes its prototype, and the instances you create from it keep their methods extensible.
- **Prototypes and built-ins are never frozen.** An object that is the `prototype` of its own `constructor` (such as `Foo.prototype`) is skipped, and so are the standard globals (`Object`, `Array`, `Map`, `Promise`, `Math`, `JSON`, `Reflect`, the typed array constructors and so on) and their prototypes. `new Engine({ ctor: Array })` does not freeze `Array.prototype`.
- **Getters are never called.** Accessor properties are not read, so no code of yours runs while the engine freezes the context, and the value a getter returns is not frozen.
- **Typed arrays are left as they are.** `Uint8Array`, `Buffer`, the other typed arrays and `DataView` cannot be frozen when they hold elements. They are skipped, without error, and stay writable.
- **`Map` and `Set` can only be frozen shallowly.** The object itself is frozen, but its entries live in internal slots that `Object.freeze` cannot protect: `set()`, `add()` and `delete()` still work, and the keys and values are not frozen. Use a plain object or an array when immutability matters.
- **Objects that are already frozen** are not visited again, so what they reference is not frozen either.

If you pass nothing (`undefined` or `null`), the engine uses an empty object.

## The result is merged

The result starts as `initialResult` (an empty object by default). After each `action`, the engine builds a **new** result object:

```ts
result = { ...result, ...update };
```

That is a shallow merge:

- properties of the update replace the ones with the same name in the result, and the others are kept;
- a nested object is replaced as a whole, not merged. To change `result.order.total`, return a complete `order`;
- the initial result object you passed is never mutated by the engine (see [Result aliasing](#result-aliasing));
- an own `__proto__` key in an update is skipped, so an action that returns untrusted data, such as `JSON.parse('{"__proto__": {"admin": true}}')`, cannot define a `__proto__` property on the result. Other keys, including `constructor` and `prototype`, are merged as usual.

This is why `action` must return updates instead of modifying `result`: the engine owns the result, and rules just describe what changes.

```ts
// Good: return the update
action: async (context, result) => ({ items: [...(result.items ?? []), 'new item'] });

// Bad: mutates the result the engine is working on
action: async (context, result) => {
  result.items?.push('new item');
  return {};
};
```

The result is not frozen, so nothing prevents a rule from mutating it, but doing so breaks the rule-by-rule reasoning the engine relies on.

Because the result is built as rules run, a rule only sees a `Partial` of it: a property exists once a rule has set it, or when you provide it in the initial result. You can read it back at any time with `getResult()`.

### Result aliasing

The engine does not copy the result it is given, so the object is shared with your code:

- `new Engine(context, rules, initialResult)` and `setResult(result)` keep **your object** as the current result. Until the first action is merged, the result _is_ that object: a change you make to it is seen by the engine, and a change made through `getResult()` or by a rule is seen in your object;
- after the first merge, the engine works on a new object, and your initial object is no longer touched;
- `getResult()` and `run()` return the engine's **internal** result, not a copy. It is replaced after each merge, so a reference you keep goes stale as soon as `run()` is called again;
- rules receive that same **live** object as `result`: it is neither copied nor frozen.

Treat the result as read-only outside of the engine, and clone it (for example with `structuredClone`) if you need a snapshot or an object you can change freely.

## Evaluating a rule

`evaluate` can be synchronous or asynchronous: return a boolean, or a promise of a boolean, so it can call a database or a service before answering. It must not change the context or the result: it can be called many times, and its job is only to answer "does this rule apply now?". `action` follows the same rule: it returns the update, or a promise of it. The engine awaits both, so synchronous and asynchronous rules can be mixed in the same list. The TypeScript types accept both forms, and so does the runtime.

Every iteration evaluates the rules again from the first one, so an expensive `evaluate` (a database call, for example) runs once in every iteration where no earlier rule applies, so possibly many times in a single `run()`. Keep it cheap: check a cheap guard on the result first, or keep the expensive value in the [swap buffer](#the-swap-buffer) so it is computed once.

If `evaluate` or `action` throws (or rejects), `run()` rejects with the same error. The result keeps the updates merged before the failure.

## The swap buffer

A rule can have a `swapBuffer`: an object that belongs to that rule and that, unlike the context and the result, is meant to be mutated. It is shared between the rule's `evaluate` and `action`, which is useful when `evaluate` computes something that `action` needs, so you do not compute it twice.

The engine calls `rule.evaluate(...)` and `rule.action(...)` as methods of the rule, so the buffer is reached through `this.swapBuffer`. This means these two functions must be regular `function`s (or methods): arrow functions have no `this`. `this` is typed as the rule itself, so `this.swapBuffer` has the type of the rule's swap buffer (it is optional in `Rule`, so check it or use `?.` before reading it).

A function declared on its own can be used as `evaluate` or `action` too, provided it declares `this: Rule<Context, Result, Buffer>`.

```ts
{
  name: 'Collect next approval',
  swapBuffer: {},
  evaluate: async function (context, result) {
    // pick the next reviewer and stash it for the action
    this.swapBuffer.nextReviewer = context.reviewers[result.approvals.length];
    return result.approvals.length < context.requiredApprovals;
  },
  action: async function (context, result) {
    return { approvals: [...result.approvals, this.swapBuffer.nextReviewer] };
  },
}
```

The buffer lives as long as the rule object, and it is never reset by the engine: it keeps its content between iterations and between calls to `run()`. See [the approval workflow example](./examples#approval-workflow).

## Limiting iterations

A rule set that keeps matching never ends, so `run()` counts the rule executions and stops them at `maxIterations`, which is `1000` by default:

```ts
const result = await engine.run({ maxIterations: 10 });
```

When a rule applies after `maxIterations` actions have already run, `run()` rejects with `Error('Rule engine exceeded maximum number of iterations')`. A rule set that finishes within the limit is not affected, whatever the limit. Lower the limit when you know the expected number of steps: it turns a silent infinite loop into an immediate error.

`maxIterations` must be a **non-negative integer**, or `Infinity`:

- `undefined` (or omitted) uses the default, `1000`;
- `0` is accepted: `run()` returns the result when no rule applies, and rejects as soon as one does;
- `Infinity` turns the guard off on purpose. A rule set that never stops then never makes `run()` return, and since rules are evaluated asynchronously, it keeps the process busy: only use it when termination is guaranteed by other means;
- any other value is rejected before any rule is evaluated: `run()` rejects with a `TypeError` when the value is not a number or is `NaN` (for example `'10'` or `Number('abc')`), and with a `RangeError` when it is negative or fractional (for example `-1`, `2.5` or `-Infinity`). The message names the option and the value received.

A `NaN` or a string used to disable the check silently, which let an always-true rule run forever.

## Running again

`run()` works on the engine's current result, so you can call it again after changing something:

- `setRules(rules)` replaces the rules. The array is **copied** (the rule objects are not), so changing your array afterwards has no effect on the engine. The same applies to the `rules` given to the constructor;
- `setResult(result)` replaces the current result (it does not merge with the existing one). `setInitialResult(result)` does the same and is deprecated;
- both return the engine, so calls can be chained.

```ts
const result = await engine.setRules(otherRules).setResult({}).run();
```

Without `setResult`, a second `run()` starts from the result of the first one: rules that no longer apply will not run again, and new rules only see what is already there.

### One run at a time

An engine keeps its state (the rules, the current result and the rules' swap buffers) while it runs, so it is **not re-entrant**: it can only run once at a time. Two overlapping runs on the same engine would interleave their iterations and corrupt each other, so the engine refuses them instead:

- calling `run()` while a run is in progress rejects at once with `Error('Cannot call run() while a run is in progress on this engine')`, without evaluating any rule. The run already in progress is not affected;
- calling `setRules()` or `setResult()` while a run is in progress throws synchronously (`Error('Cannot call setRules() while a run is in progress on this engine')`, and the same message with `setResult()`, or `setInitialResult()` when you call that one). Replacing the rules or the result under a running engine is a programming error: the update would be lost or would change the rules halfway, so it is refused rather than silently ignored;
- the engine is usable again as soon as the run settles, whether it resolved or rejected (a rule error or the iteration limit does not lock it). Await the run before changing the engine, or use one engine per concurrent job;
- constructing an engine, and calling `getResult()`, are always allowed.

```ts
const running = engine.run();
engine.run(); // rejects: a run is already in progress
engine.setResult({}); // throws: a run is in progress
await running; // the first run is not affected
engine.setResult({}); // fine
```

### Invalid rules

`rules` must be an array. `new Engine(context, null)` and `setRules(null)` (or any other value that is not an array) throw a `TypeError`, `Invalid rules: expected an array, received null`, at the call site instead of failing later in `run()`. `undefined` in the constructor keeps the default empty list.
