/*
 * Copyright (C) 2025-26 - PPRB
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */
/*
 * Type-level tests: ts-jest type-checks this file, so a regression of the public types fails the
 * compilation. Each `@ts-expect-error` line must keep failing to compile, and the plain assignments
 * must keep compiling. The runtime assertions only make sure the same code behaves as typed.
 */
import Engine, { type Rule, type RuleEngine, type RuleEngineConstructor } from './index.js';

type Ctx = { start: number; end: number };
type Res = { count: number; done: boolean };
type Buf = { calls: number };

const ctx: Ctx = { start: 0, end: 3 };

describe('Engine as a type', () => {
  it('can be used without type arguments', () => {
    const bare: Engine = new Engine({});
    const defaults: Engine = bare;

    expect(defaults).toBe(bare);
  });

  it('can be used with a context and a result', () => {
    const engine: Engine<Ctx, Res> = new Engine<Ctx, Res>(ctx);
    const chained: Engine<Ctx, Res> = engine.setResult({ count: 1 }).setRules([]);

    expect(chained).toBe(engine);
    expect(chained.getResult()).toEqual({ count: 1 });
  });

  it('is the same type as RuleEngine, and the class stays a RuleEngineConstructor', () => {
    const engine: Engine<Ctx, Res> = new Engine<Ctx, Res>(ctx);
    const legacy: RuleEngine<Ctx, Res> = engine;
    const back: Engine<Ctx, Res> = legacy;
    const constructor: RuleEngineConstructor = Engine;

    expect(back).toBe(engine);
    expect(constructor).toBe(Engine);
  });

  it('checks the type arguments', () => {
    // @ts-expect-error a context must be an object
    const badContext: Engine<number> = new Engine({});
    // @ts-expect-error the result of an engine is not the result of another one
    const mismatch: Engine<Ctx, Res> = new Engine<Ctx, { other: string }>(ctx);

    expect(badContext).toBeDefined();
    expect(mismatch).toBeDefined();
  });

  it('supports instanceof', () => {
    const engine: Engine<Ctx, Res> = new Engine<Ctx, Res>(ctx);
    const unknownValue: unknown = engine;
    const notAnEngine: unknown = { run: (): Promise<object> => Promise.resolve({}) };

    expect(unknownValue instanceof Engine).toBe(true);
    expect(notAnEngine instanceof Engine).toBe(false);
    if (unknownValue instanceof Engine) {
      // Narrowed to an engine, whose methods are typed
      const result: object = unknownValue.getResult();
      expect(result).toEqual({});
    } else {
      throw new Error('expected an Engine');
    }
  });
});

describe('Synchronous and asynchronous rules', () => {
  const syncRule: Rule<Ctx, Res> = {
    name: 'sync',
    evaluate: (context, result) => result.count === undefined && context.start === 0,
    action: (context) => ({ count: context.start, done: false }),
  };
  const asyncRule: Rule<Ctx, Res> = {
    name: 'async',
    evaluate: (context, result) => Promise.resolve((result.count ?? 0) < context.end),
    action: (_context, result) => Promise.resolve({ count: (result.count ?? 0) + 1 }),
  };
  const promiseRule: Rule<Ctx, Res> = {
    evaluate: (_context, result) => Promise.resolve(result.count === 3 && !result.done),
    action: () => Promise.resolve({ done: true }),
  };
  const createMixedRule = (): Rule<Ctx, Res> => {
    let fired = false;
    return {
      evaluate: (_context, result) => !fired && result.done === true && result.count === 3,
      action: (): Promise<Partial<Res>> => {
        fired = true;
        return Promise.resolve({});
      },
    };
  };

  it('accepts synchronous, asynchronous and mixed rules in a list', () => {
    const rules: Array<Rule<Ctx, Res>> = [syncRule, asyncRule, promiseRule, createMixedRule()];
    const engine = new Engine<Ctx, Res>(ctx, rules);

    expect(engine).toBeInstanceOf(Engine);
  });

  it('rejects results that are neither a boolean nor a promise of one', () => {
    const wrongEvaluate: Rule<Ctx, Res> = {
      // @ts-expect-error evaluate must return a boolean, or a promise of a boolean
      evaluate: () => 'yes',
      action: () => ({}),
    };
    const wrongAction: Rule<Ctx, Res> = {
      evaluate: () => true,
      // @ts-expect-error action must return a partial result, or a promise of one
      action: () => ({ count: 'three' }),
    };

    expect([wrongEvaluate, wrongAction]).toHaveLength(2);
  });

  it('runs synchronous rules, and mixes them with asynchronous ones', async () => {
    const result = await new Engine<Ctx, Res>(ctx, [
      syncRule,
      asyncRule,
      promiseRule,
      createMixedRule(),
    ]).run();

    expect(result).toEqual({ count: 3, done: true });
  });

  it('runs a rule list that only has synchronous rules', async () => {
    const calls: string[] = [];
    const rules: Array<Rule<Ctx, Res>> = [
      {
        evaluate: (_context, result) => result.count === undefined,
        action: (): Partial<Res> => {
          calls.push('init');
          return { count: 0, done: false };
        },
      },
      {
        evaluate: (context, result) => (result.count ?? 0) < context.end,
        action: (_context, result): Partial<Res> => {
          calls.push('increment');
          return { count: (result.count ?? 0) + 1 };
        },
      },
    ];

    const result = await new Engine<Ctx, Res>(ctx, rules).run();

    expect(result).toEqual({ count: 3, done: false });
    expect(calls).toEqual(['init', 'increment', 'increment', 'increment']);
  });

  it('rejects run() when a synchronous rule throws', async () => {
    const rules: Array<Rule<Ctx, Res>> = [
      {
        evaluate: (): boolean => {
          throw new Error('sync failure');
        },
        action: () => ({}),
      },
    ];

    await expect(new Engine<Ctx, Res>(ctx, rules).run()).rejects.toThrow('sync failure');
  });
});

describe('this in rules', () => {
  it('types this.swapBuffer in function rules', async () => {
    const rule: Rule<Ctx, Res, Buf> = {
      swapBuffer: { calls: 0 },
      evaluate: function (context, result) {
        const buffer: Buf | undefined = this.swapBuffer;
        // @ts-expect-error the swap buffer has the type of the rule
        this.swapBuffer = { calls: 'many' };
        this.swapBuffer = { calls: (buffer?.calls ?? 0) + 1 };
        return result.count === undefined && context.start === 0;
      },
      action: async function () {
        await Promise.resolve(); // an async function that really awaits something
        // @ts-expect-error `calls` is a number
        const text: string = this.swapBuffer?.calls;
        return { count: this.swapBuffer?.calls ?? 0, done: text === undefined };
      },
    };
    const engine = new Engine<Ctx, Res>(ctx, [rule]);

    expect(await engine.run()).toEqual({ count: 1, done: false });
    // evaluate ran twice: before the action, then once more to find that no rule applies anymore
    expect(rule.swapBuffer).toEqual({ calls: 2 });
  });

  it('types this in methods and in async functions', async () => {
    const rule: Rule<Ctx, Res, Buf> = {
      swapBuffer: { calls: 0 },
      evaluate(_context, result) {
        return result.count === undefined && this.swapBuffer?.calls === 0;
      },
      async action() {
        await Promise.resolve(); // an async method that really awaits something
        return { count: this.swapBuffer?.calls ?? 0, done: true };
      },
    };

    expect(await new Engine<Ctx, Res>(ctx, [rule]).run()).toEqual({ count: 0, done: true });
  });

  it('types this in rules built by a helper, and in standalone functions', async () => {
    function countCalls(this: Rule<Ctx, Res, Buf>): boolean {
      return (this.swapBuffer?.calls ?? 0) < 2;
    }
    function incrementCalls(this: Rule<Ctx, Res, Buf>): Partial<Res> {
      const buffer = this.swapBuffer ?? { calls: 0 };
      this.swapBuffer = { calls: buffer.calls + 1 };
      return { count: this.swapBuffer.calls };
    }
    const makeRule = (): Rule<Ctx, Res, Buf> => ({
      swapBuffer: { calls: 0 },
      evaluate: countCalls,
      action: incrementCalls,
    });

    expect(await new Engine<Ctx, Res>(ctx, [makeRule()]).run()).toEqual({ count: 2 });
  });

  it('rejects a function that expects another this', () => {
    function needsAnotherThis(this: { unrelated: true }): boolean {
      return this.unrelated;
    }
    const rule: Rule<Ctx, Res> = {
      // @ts-expect-error this is the rule, not `{ unrelated: true }`
      evaluate: needsAnotherThis,
      action: () => ({}),
    };

    expect(rule).toBeDefined();
  });

  it('keeps accepting arrow functions that do not use this', async () => {
    const rules: Array<Rule<Ctx, Res>> = [
      {
        evaluate: (_context, result) => Promise.resolve(result.count === undefined),
        action: () => Promise.resolve({ count: 1 }),
      },
    ];

    expect(await new Engine<Ctx, Res>(ctx, rules).run()).toEqual({ count: 1 });
  });

  it('rejects an arrow function that uses this', () => {
    const rule: Rule<Ctx, Res, Buf> = {
      swapBuffer: { calls: 0 },
      // @ts-expect-error an arrow function has no `this` of its own: it is not the rule
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- `this` is unresolved here on purpose: this is the error under test
      evaluate: () => this.swapBuffer?.calls === 0,
      action: () => ({}),
    };

    expect(rule).toBeDefined();
  });

  it('keeps accepting a rule with a custom swap buffer where a default one is expected', () => {
    const rule: Rule<Ctx, Res, Buf> = {
      swapBuffer: { calls: 0 },
      evaluate: () => true,
      action: () => ({}),
    };
    const rules: Array<Rule<Ctx, Res>> = [rule];
    const engine = new Engine<Ctx, Res>(ctx, rules).setRules([rule]);

    expect(engine).toBeInstanceOf(Engine);
  });

  it('calls the rule as a method, so that this is the rule', async () => {
    const seen: unknown[] = [];
    const rule: Rule<Ctx, Res> = {
      evaluate: function () {
        seen.push(this);
        return seen.length < 2;
      },
      action: function () {
        seen.push(this);
        return { count: 1 };
      },
    };

    await new Engine<Ctx, Res>(ctx, [rule]).run();

    expect(seen).toHaveLength(3);
    expect(seen.every((value) => value === rule)).toBe(true);
  });
});

describe('setResult', () => {
  it('replaces the result and returns the engine, like setInitialResult', () => {
    const viaSetResult = new Engine<Ctx, Res>(ctx);
    const viaSetInitialResult = new Engine<Ctx, Res>(ctx);
    const first = { count: 1 };
    const second = { count: 2, done: true };

    expect(viaSetResult.setResult(first)).toBe(viaSetResult);
    expect(viaSetInitialResult.setInitialResult(first)).toBe(viaSetInitialResult);
    expect(viaSetResult.getResult()).toBe(first);
    expect(viaSetInitialResult.getResult()).toBe(first);
    expect(viaSetResult.setResult(second).getResult()).toEqual(
      viaSetInitialResult.setInitialResult(second).getResult(),
    );
  });

  it('is chainable with setRules and run', async () => {
    const rules: Array<Rule<Ctx, Res>> = [
      {
        evaluate: (_context, result) => result.done === false,
        action: () => ({ done: true }),
      },
    ];

    const result = await new Engine<Ctx, Res>(ctx).setRules(rules).setResult({ done: false }).run();

    expect(result).toEqual({ done: true });
  });

  it('throws while a run is in progress, like setInitialResult', async () => {
    const engine = new Engine<Ctx, Res>(ctx);
    const errors: unknown[] = [];
    engine.setRules([
      {
        evaluate: (_context, result): boolean => result.done === undefined,
        action: (): Partial<Res> => {
          for (const replace of [
            (): unknown => engine.setResult({}),
            (): unknown => engine.setInitialResult({}),
          ]) {
            try {
              replace();
            } catch (error) {
              errors.push(error);
            }
          }
          return { done: true };
        },
      },
    ]);

    await engine.run();

    expect(errors).toEqual([
      new Error('Cannot call setResult() while a run is in progress on this engine'),
      new Error('Cannot call setInitialResult() while a run is in progress on this engine'),
    ]);
  });
});
