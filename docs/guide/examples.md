# Examples

Runnable examples live in the [`examples/`](https://github.com/arvarus/barn-benveg/tree/master/examples) folder of the repository (it is not part of the npm package). They import the compiled engine from `../bin`, so build the project first, then run them with Node:

```bash
npm install
npm run compile

node examples/01-counter.js
node examples/02-shopping-cart.js
node examples/03-approval-workflow.js
```

In your own code, import the package instead of `../bin/index.js`:

```ts
import Engine from '@arvarus/barn-benveg';
```

## Counter

The basics: the context, the rules, and the merge of the partial results. The first rule initializes the result, the second increments a counter until it reaches the target, and the third sets a flag. Each rule guards on the result, so it stops matching once its job is done.

<<< @/../examples/01-counter.js

## Shopping cart

Ordered business rules. Each rule depends on what the previous one computed (subtotal, then bulk discount, then loyalty discount, then total), so every rule fires exactly once and the order of computation is explicit.

<<< @/../examples/02-shopping-cart.js

## Approval workflow

A document goes from draft to in-review to approved. This example shows two features:

- `swapBuffer`: the `evaluate` of "Collect next approval" stores the next reviewer in the rule's buffer, and its `action` reads it back. Both are regular `function`s, because they need `this`. See [the swap buffer](./how-it-works#the-swap-buffer).
- `maxIterations`: the run is capped at 10 rule executions, as a safety net against a rule set that never converges. See [Limiting iterations](./how-it-works#limiting-iterations).

<<< @/../examples/03-approval-workflow.js
