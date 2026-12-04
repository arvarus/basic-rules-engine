---
layout: home

hero:
  name: barn-benveg
  text: A simple, async rule engine
  tagline: Breton for "judging machine". Describe your logic as ordered rules, and let the engine apply them until none matches.
  actions:
    - theme: brand
      text: Getting started
      link: /guide/getting-started
    - theme: alt
      text: How it works
      link: /guide/how-it-works
    - theme: alt
      text: API reference
      link: /reference/api/

features:
  - title: Rules, not control flow
    details: Each rule is a condition (evaluate) and an update (action). The engine decides which one runs next.
  - title: Sync or async
    details: Rules can be plain functions or return promises, so they can also query a database or call a service.
  - title: Immutable context
    details: The input is deep-frozen, and rules only ever return partial updates that are merged into the result.
  - title: Safe loops
    details: A configurable iteration limit stops rule sets that never converge.
  - title: Fully typed
    details: Written in TypeScript, with generic types for the context, the result and the swap buffer. Engine is a type too.
  - title: Zero dependencies
    details: No runtime dependency, and 100% test coverage enforced in CI.
---
