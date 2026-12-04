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
import { Rule, Context, Result, SwapBuffer } from './types.js';
import Engine from './engine.js';

// Define test-specific interfaces
interface TestContext extends Context {
  startValue: number;
  endValue: number;
}

interface TestResult extends Result {
  count: number;
  flag: boolean;
}

describe('Engine', () => {
  // Setup test variables
  let initialContext: TestContext;
  let rules: Array<Rule<TestContext, TestResult>>;
  let initialResult: Partial<TestResult>;

  beforeEach(() => {
    // Setup initial test data
    initialContext = { startValue: 0, endValue: 3 };
    initialResult = {};

    // Define rules for testing
    rules = [
      {
        name: 'Init result',
        evaluate: (_context, result): Promise<boolean> =>
          Promise.resolve(result.count == undefined),
        action: (context): Promise<Partial<TestResult>> =>
          Promise.resolve({ count: context.startValue, flag: false }),
      },
      {
        name: 'Increment count when less than 3',
        evaluate: (context, result): Promise<boolean> =>
          Promise.resolve(result.flag !== true && (result.count ?? 0) < context.endValue),
        action: (_context, result): Promise<Partial<TestResult>> =>
          Promise.resolve({ count: (result.count ?? 0) + 1 }),
      },
      {
        name: 'Set flag when count equals 3',
        evaluate: (context, result): Promise<boolean> =>
          Promise.resolve(result.count === context.endValue && !result.flag),
        action: (): Promise<Partial<TestResult>> => Promise.resolve({ flag: true }),
      },
    ];
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** A rule that never applies and records what its `evaluate` receives. */
  const probe = (
    seen: Array<{ context: TestContext; result: Partial<TestResult> }>,
  ): Rule<TestContext, TestResult> => ({
    name: 'Probe',
    evaluate: (context, result): Promise<boolean> => {
      seen.push({ context, result });
      return Promise.resolve(false);
    },
    action: (): Promise<Partial<TestResult>> => Promise.resolve({}),
  });

  it('should initialize with provided context, rules, and result', async () => {
    const seen: Array<{ context: TestContext; result: Partial<TestResult> }> = [];
    const engine = new Engine(initialContext, [probe(seen)], initialResult);
    expect(engine.getResult()).toBe(initialResult);

    await engine.run();

    // The rule is evaluated with the given context and the given result
    expect(seen).toHaveLength(1);
    expect(seen[0].context).toEqual({ startValue: 0, endValue: 3 });
    expect(seen[0].result).toBe(initialResult);
  });

  it('should initialize with empty values when not provided', async () => {
    const emptyEngine = new Engine(undefined as unknown as TestContext);
    expect(emptyEngine.getResult()).toEqual({});
    await expect(emptyEngine.run()).resolves.toEqual({});

    // An absent context (undefined or null) is replaced by an empty one
    const seen: Array<{ context: TestContext; result: Partial<TestResult> }> = [];
    await new Engine(undefined as unknown as TestContext, [probe(seen)]).run();
    await new Engine(null as unknown as TestContext, [probe(seen)]).run();
    expect(seen.map((entry) => entry.context)).toEqual([{}, {}]);
  });

  it('should give the rules a deep-frozen context that they cannot change', async () => {
    const nested = { context: { startValue: 0, endValue: 3, nested: { list: [1] } } };
    const seen: Array<{ context: TestContext; result: Partial<TestResult> }> = [];
    await new Engine(nested.context, [probe(seen)]).run();

    const received = seen[0].context as typeof nested.context;
    expect(Object.isFrozen(received)).toBe(true);
    expect(Object.isFrozen(received.nested)).toBe(true);
    expect(Object.isFrozen(received.nested.list)).toBe(true);

    // The test files are compiled as strict code, where writing to a frozen object throws
    expect(() => {
      received.startValue = 10;
    }).toThrow(TypeError);
    expect(() => {
      received.nested.list.push(2);
    }).toThrow(TypeError);
    expect(received).toEqual({ startValue: 0, endValue: 3, nested: { list: [1] } });
  });

  it('should reject run() when a rule tries to change the context', async () => {
    const tampering: Array<Rule<TestContext, TestResult>> = [
      {
        name: 'Tamper with the context',
        evaluate: (context): Promise<boolean> => {
          context.endValue = 99;
          return Promise.resolve(true);
        },
        action: (): Promise<Partial<TestResult>> => Promise.resolve({}),
      },
    ];
    await expect(new Engine(initialContext, tampering).run()).rejects.toThrow(TypeError);
    expect(initialContext.endValue).toBe(3);
  });

  it('should set initial result with setInitialResult', () => {
    const engine = new Engine(initialContext, rules, initialResult);
    const newResult = { count: 10 };
    engine.setInitialResult(newResult);
    expect(engine.getResult()).toEqual(newResult);
  });

  it('should update rules with setRules', async () => {
    const engine = new Engine(initialContext, rules, initialResult);
    let fired = false;
    const newRules: Array<Rule<TestContext, TestResult>> = [
      {
        evaluate: () => Promise.resolve(!fired),
        action: (): Promise<Partial<TestResult>> => {
          fired = true;
          return Promise.resolve({ count: 99 });
        },
      },
    ];
    engine.setRules(newRules);

    // Only the new rules run: the former ones would have counted up to 3 and set the flag
    await expect(engine.run()).resolves.toEqual({ count: 99 });
  });

  it('should return the result with getResult', () => {
    const engine = new Engine(initialContext, rules, initialResult);
    expect(engine.getResult()).toEqual(initialResult);
  });

  it('should execute rules until no rule evaluates to true', async () => {
    const engine = new Engine(initialContext, rules, initialResult);
    await engine.run();
    const result = engine.getResult();

    // After running, count should be 3 and flag should be true
    expect(result.count).toBe(3);
    expect(result.flag).toBe(true);
  });

  it('should maintain method chaining', () => {
    const newRules: Array<Rule<TestContext>> = [];

    const engine = new Engine(initialContext);

    const returnedEngine = engine.setRules(newRules).setInitialResult(initialResult);

    expect(returnedEngine).toBe(engine);
  });

  it('should stop when no rules evaluate to true', async () => {
    // Set initial context to a state where no rules will match
    const engine = new Engine({ startValue: 1, endValue: 0 }, rules, initialResult);
    await engine.run();
    const result = engine.getResult();

    // Context should remain unchanged
    expect(result.count).toBe(1);
  });

  it('should throw an error when maximum iterations is exceeded', async () => {
    const engine = new Engine(initialContext, rules, initialResult);
    await expect(engine.run({ maxIterations: 1 })).rejects.toThrow(
      'Rule engine exceeded maximum number of iterations',
    );
  });

  it('should return the final result from run', async () => {
    const engine = new Engine(initialContext, rules, initialResult);
    const result = await engine.run();
    expect(result).toBe(engine.getResult());
    expect(result).toEqual({ count: 3, flag: true });
  });

  it('should keep the result unchanged when an action returns no updates', async () => {
    let fired = false;
    const noUpdateRules: Array<Rule<TestContext, TestResult>> = [
      {
        name: 'No update',
        evaluate: (): Promise<boolean> => Promise.resolve(!fired),
        action: (): Promise<Partial<TestResult>> => {
          fired = true;
          return Promise.resolve(undefined as unknown as Partial<TestResult>);
        },
      },
    ];
    const engine = new Engine(initialContext, noUpdateRules, { count: 5 });
    const result = await engine.run();
    expect(result).toEqual({ count: 5 });
  });

  it('should use swapbuffer to store intermediate values', async () => {
    interface TestBuffer extends SwapBuffer {
      temp: number;
    }

    const rulesWithSwapBuffer: Array<Rule<TestContext, TestResult, Partial<TestBuffer>>> = [
      {
        name: 'Test Swap Buffer',
        swapBuffer: {},
        evaluate: function (_context, result): Promise<boolean> {
          if (this.swapBuffer) {
            this.swapBuffer.temp = 42;
          } else {
            this.swapBuffer = { temp: 42 };
          }
          return Promise.resolve(result.count === undefined);
        },
        action: function (): Promise<Partial<TestResult>> {
          return Promise.resolve({ count: this.swapBuffer?.temp });
        },
      },
    ];

    const engine = new Engine({ startValue: 0, endValue: 0 }, rulesWithSwapBuffer, initialResult);
    await engine.run();
    const result = engine.getResult();

    // Context should remain unchanged
    expect(result.count).toBe(42);
  });

  describe('maxIterations validation', () => {
    // The mock is returned next to the rules: reading it back from the rule would be an unbound method
    const neverApplies = (): {
      rules: Array<Rule<TestContext, TestResult>>;
      evaluate: jest.Mock<Promise<boolean>, []>;
    } => {
      const evaluate = jest.fn(() => Promise.resolve(false));
      return { rules: [{ evaluate, action: () => Promise.resolve({}) }], evaluate };
    };

    const endlessRules = (counter: {
      executions: number;
    }): Array<Rule<TestContext, TestResult>> => [
      {
        evaluate: () => Promise.resolve(true),
        action: (): Promise<Partial<TestResult>> => {
          counter.executions++;
          return Promise.resolve({});
        },
      },
    ];

    it.each([
      ['NaN', NaN],
      ['a numeric string', '10'],
      ['an empty string', ''],
      ['null', null],
      ['an object', {}],
      ['a boolean', true],
    ])(
      'should reject %s with a TypeError before evaluating any rule',
      async (_label, value): Promise<void> => {
        const never = neverApplies();
        const engine = new Engine(initialContext, never.rules, initialResult);
        const promise = engine.run({ maxIterations: value as unknown as number });
        await expect(promise).rejects.toThrow(TypeError);
        await expect(promise).rejects.toThrow(/^Invalid maxIterations: expected a non-negative/);
        expect(never.evaluate).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['-1', -1],
      ['-Infinity', -Infinity],
      ['0.5', 0.5],
      ['2.5', 2.5],
    ])(
      'should reject %s with a RangeError before evaluating any rule',
      async (_label, value): Promise<void> => {
        const never = neverApplies();
        const engine = new Engine(initialContext, never.rules, initialResult);
        const promise = engine.run({ maxIterations: value });
        await expect(promise).rejects.toThrow(RangeError);
        await expect(promise).rejects.toThrow(`received ${String(value)}`);
        expect(never.evaluate).not.toHaveBeenCalled();
      },
    );

    it('should name the option and the received value in the message', async () => {
      const engine = new Engine(initialContext, rules, initialResult);
      await expect(engine.run({ maxIterations: '10' as unknown as number })).rejects.toThrow(
        'Invalid maxIterations: expected a non-negative integer or Infinity, received "10"',
      );
      await expect(engine.run({ maxIterations: NaN })).rejects.toThrow(
        'Invalid maxIterations: expected a non-negative integer or Infinity, received NaN',
      );
      await expect(engine.run({ maxIterations: {} as unknown as number })).rejects.toThrow(
        'Invalid maxIterations: expected a non-negative integer or Infinity, received object',
      );
      await expect(engine.run({ maxIterations: -1 })).rejects.toThrow(
        'Invalid maxIterations: expected a non-negative integer or Infinity, received -1',
      );
    });

    it('should not modify the result when the option is rejected', async () => {
      const engine = new Engine(initialContext, rules, initialResult);
      await expect(engine.run({ maxIterations: NaN })).rejects.toThrow(TypeError);
      expect(engine.getResult()).toEqual({});
    });

    it('should use the default limit when maxIterations is undefined', async () => {
      const engine = new Engine(initialContext, rules, initialResult);
      await expect(engine.run({ maxIterations: undefined })).resolves.toEqual({
        count: 3,
        flag: true,
      });

      const counter = { executions: 0 };
      await expect(
        new Engine(initialContext, endlessRules(counter)).run({ maxIterations: undefined }),
      ).rejects.toThrow('Rule engine exceeded maximum number of iterations');
      expect(counter.executions).toBe(1000);
    });

    it('should accept a valid integer and run at most that many actions', async () => {
      const counter = { executions: 0 };
      await expect(
        new Engine(initialContext, endlessRules(counter)).run({ maxIterations: 5 }),
      ).rejects.toThrow('Rule engine exceeded maximum number of iterations');
      expect(counter.executions).toBe(5);
    });

    it('should accept the exact number of iterations needed', async () => {
      const engine = new Engine(initialContext, rules, initialResult);
      await expect(engine.run({ maxIterations: 5 })).resolves.toEqual({ count: 3, flag: true });
    });

    it('should accept 0: it throws as soon as a rule applies', async () => {
      const engine = new Engine(initialContext, rules, initialResult);
      await expect(engine.run({ maxIterations: 0 })).rejects.toThrow(
        'Rule engine exceeded maximum number of iterations',
      );
      expect(engine.getResult()).toEqual({});
    });

    it('should accept 0 when no rule applies', async () => {
      const engine = new Engine(initialContext, neverApplies().rules, { count: 1 });
      await expect(engine.run({ maxIterations: 0 })).resolves.toEqual({ count: 1 });
    });

    it('should accept Infinity as an explicit opt-out of the guard', async () => {
      // 1500 actions: more than the default limit, which Infinity lifts. The rule stops by itself.
      const counting: Array<Rule<TestContext, TestResult>> = [
        {
          evaluate: (_context, result) => Promise.resolve((result.count ?? 0) < 1500),
          action: (_context, result) => Promise.resolve({ count: (result.count ?? 0) + 1 }),
        },
      ];
      await expect(
        new Engine(initialContext, counting).run({ maxIterations: Infinity }),
      ).resolves.toEqual({ count: 1500 });
      await expect(new Engine(initialContext, counting).run()).rejects.toThrow(
        'Rule engine exceeded maximum number of iterations',
      );
    });
  });

  describe('merging an action result', () => {
    const onceRules = (update: Partial<TestResult>): Array<Rule<TestContext, TestResult>> => {
      let fired = false;
      return [
        {
          evaluate: () => Promise.resolve(!fired),
          action: (): Promise<Partial<TestResult>> => {
            fired = true;
            return Promise.resolve(update);
          },
        },
      ];
    };

    it('should skip an own __proto__ key and keep the other keys', async () => {
      const update = JSON.parse('{"__proto__":{"x":1},"count":2}') as Partial<TestResult>;
      const engine = new Engine(initialContext, onceRules(update), { flag: true });
      const result = await engine.run();

      expect(Object.hasOwn(result, '__proto__')).toBe(false);
      expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
      expect(result).toEqual({ flag: true, count: 2 });

      const copy = Object.assign({}, result) as Record<string, unknown>;
      expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
      expect(copy.x).toBeUndefined();
      expect(({} as Record<string, unknown>).x).toBeUndefined();
    });

    it('should not modify the object returned by the action', async () => {
      const update = JSON.parse('{"__proto__":{"x":1},"count":2}') as Partial<TestResult>;
      await new Engine(initialContext, onceRules(update)).run();
      expect(Object.hasOwn(update, '__proto__')).toBe(true);
    });

    it('should still merge constructor and prototype keys', async () => {
      const update = JSON.parse('{"constructor":1,"prototype":2}') as Partial<TestResult>;
      const result = await new Engine(initialContext, onceRules(update)).run();
      expect(Object.hasOwn(result, 'constructor')).toBe(true);
      expect(Object.hasOwn(result, 'prototype')).toBe(true);
    });
  });

  describe('rules copy', () => {
    it('should not be affected by a change of the array given to the constructor', async () => {
      const given = [...rules];
      const engine = new Engine(initialContext, given, initialResult);
      given.length = 0;
      await expect(engine.run()).resolves.toEqual({ count: 3, flag: true });
    });

    it('should not be affected by a change of the array given to setRules', async () => {
      const given = [...rules];
      const engine = new Engine(initialContext).setRules(given);
      given.length = 0;
      await expect(engine.run()).resolves.toEqual({ count: 3, flag: true });
    });

    it('should keep the default empty list when rules is undefined', async () => {
      const engine = new Engine(initialContext, undefined, { count: 1 });
      await expect(engine.run()).resolves.toEqual({ count: 1 });
    });

    it.each([
      ['null', null, 'null'],
      ['an object', {}, 'object'],
      ['a string', 'rules', 'string'],
      ['a function', (): [] => [], 'function'],
    ])(
      'should throw a TypeError when rules is %s',
      async (_label, value, received): Promise<void> => {
        const rulesArg = value as unknown as Array<Rule<TestContext, TestResult>>;
        const message = `Invalid rules: expected an array, received ${received}`;
        expect(() => new Engine(initialContext, rulesArg)).toThrow(new TypeError(message));
        expect(() => new Engine(initialContext, rulesArg)).toThrow(TypeError);

        const engine = new Engine(initialContext, rules);
        expect(() => engine.setRules(rulesArg)).toThrow(new TypeError(message));
        expect(() => engine.setRules(rulesArg)).toThrow(TypeError);
        // The rules of the engine are unchanged by the refused call
        await expect(engine.run()).resolves.toEqual({ count: 3, flag: true });
      },
    );

    it('should not freeze the context when the rules are invalid', () => {
      const context = { startValue: 0, endValue: 3 };
      expect(() => new Engine(context, null as unknown as Array<Rule>)).toThrow(TypeError);
      expect(Object.isFrozen(context)).toBe(false);
    });
  });

  describe('concurrency', () => {
    interface Gate {
      promise: Promise<void>;
      open: () => void;
    }
    const createGate = (): Gate => {
      let open: () => void = () => undefined;
      const promise = new Promise<void>((resolve) => {
        open = resolve;
      });
      return { promise, open };
    };

    /** A rule that needs 3 iterations, whose action first waits for `gate` when it is given. */
    const countingRules = (
      counter: { evaluations: number; executions: number },
      gate?: Gate,
    ): Array<Rule<TestContext, TestResult>> => [
      {
        name: 'Count to 3',
        evaluate: (_context, result): Promise<boolean> => {
          counter.evaluations++;
          return Promise.resolve((result.count ?? 0) < 3);
        },
        action: async (_context, result): Promise<Partial<TestResult>> => {
          counter.executions++;
          await gate?.promise;
          return { count: (result.count ?? 0) + 1 };
        },
      },
    ];

    it('should reject a second run while one is in progress, without extra actions', async () => {
      const counter = { evaluations: 0, executions: 0 };
      const engine = new Engine(initialContext, countingRules(counter));

      const results = await Promise.allSettled([engine.run(), engine.run()]);

      expect(results[0]).toEqual({ status: 'fulfilled', value: { count: 3 } });
      expect(results[1].status).toBe('rejected');
      expect((results[1] as PromiseRejectedResult).reason).toEqual(
        new Error('Cannot call run() while a run is in progress on this engine'),
      );
      expect(counter.executions).toBe(3);
      expect(engine.getResult()).toEqual({ count: 3 });
    });

    it('should reject the second run immediately, without evaluating any rule', async () => {
      const counter = { evaluations: 0, executions: 0 };
      const gate = createGate();
      const engine = new Engine(initialContext, countingRules(counter, gate));

      const first = engine.run();
      await Promise.resolve();
      const evaluationsBefore = counter.evaluations;

      await expect(engine.run()).rejects.toThrow('a run is in progress');
      await expect(engine.run({ maxIterations: 0 })).rejects.toThrow('a run is in progress');
      expect(counter.evaluations).toBe(evaluationsBefore);

      gate.open();
      await expect(first).resolves.toEqual({ count: 3 });
      expect(counter.executions).toBe(3);
    });

    it('should be usable again once a run has finished', async () => {
      const counter = { evaluations: 0, executions: 0 };
      const engine = new Engine(initialContext, countingRules(counter));

      await expect(engine.run()).resolves.toEqual({ count: 3 });
      await expect(engine.run()).resolves.toEqual({ count: 3 });
      await expect(engine.setInitialResult({}).run()).resolves.toEqual({ count: 3 });
      expect(counter.executions).toBe(6);
    });

    it('should be usable again after a run that failed on a rule error', async () => {
      let fail = true;
      const failing: Array<Rule<TestContext, TestResult>> = [
        {
          evaluate: (_context, result): Promise<boolean> =>
            Promise.resolve(result.count === undefined),
          action: (): Promise<Partial<TestResult>> =>
            fail ? Promise.reject(new Error('boom')) : Promise.resolve({ count: 1 }),
        },
      ];
      const engine = new Engine(initialContext, failing);

      await expect(engine.run()).rejects.toThrow('boom');
      fail = false;
      expect(() => engine.setInitialResult({})).not.toThrow();
      expect(() => engine.setRules(failing)).not.toThrow();
      await expect(engine.run()).resolves.toEqual({ count: 1 });
    });

    it('should be usable again after a run that exceeded the iteration limit', async () => {
      const counter = { evaluations: 0, executions: 0 };
      const engine = new Engine(initialContext, countingRules(counter));

      await expect(engine.run({ maxIterations: 1 })).rejects.toThrow(
        'Rule engine exceeded maximum number of iterations',
      );
      await expect(engine.run()).resolves.toEqual({ count: 3 });
    });

    it('should not be locked by an invalid maxIterations', async () => {
      const engine = new Engine(initialContext, rules);
      await expect(engine.run({ maxIterations: NaN })).rejects.toThrow(TypeError);
      await expect(engine.run()).resolves.toEqual({ count: 3, flag: true });
    });

    it('should throw from setInitialResult during a run and keep that run result', async () => {
      const counter = { evaluations: 0, executions: 0 };
      const gate = createGate();
      const engine = new Engine(initialContext, countingRules(counter, gate));

      const first = engine.run();
      await Promise.resolve();

      expect(() => engine.setInitialResult({ flag: true })).toThrow(
        new Error('Cannot call setInitialResult() while a run is in progress on this engine'),
      );
      gate.open();

      await expect(first).resolves.toEqual({ count: 3 });
      expect(engine.getResult()).toEqual({ count: 3 });
      expect(engine.getResult().flag).toBeUndefined();
    });

    it('should throw from setRules during a run and keep the rules of that run', async () => {
      const counter = { evaluations: 0, executions: 0 };
      const gate = createGate();
      const engine = new Engine(initialContext, countingRules(counter, gate));

      const first = engine.run();
      await Promise.resolve();

      expect(() => engine.setRules([])).toThrow(
        new Error('Cannot call setRules() while a run is in progress on this engine'),
      );
      gate.open();

      await expect(first).resolves.toEqual({ count: 3 });
      expect(counter.executions).toBe(3);
    });

    it('should not lose an update made through setInitialResult while an action is pending', async () => {
      // Audit scenario: the update used to be lost. Now the call is refused and nothing is lost.
      const counter = { evaluations: 0, executions: 0 };
      const gate = createGate();
      const engine = new Engine(initialContext, countingRules(counter, gate));

      const run = engine.run();
      await Promise.resolve();
      let refused: unknown;
      try {
        engine.setInitialResult({ flag: true });
      } catch (error) {
        refused = error;
      }
      gate.open();
      const result = await run;

      expect(refused).toBeInstanceOf(Error);
      expect(result).toEqual({ count: 3 });
      // The caller can apply its update once the run is over
      engine.setInitialResult({ ...result, flag: true });
      expect(engine.getResult()).toEqual({ count: 3, flag: true });
    });

    it('should not block another engine while a run is pending', async () => {
      const counter = { evaluations: 0, executions: 0 };
      const gate = createGate();
      const busy = new Engine(initialContext, countingRules(counter, gate));
      const idle = new Engine(initialContext, countingRules(counter));

      const busyRun = busy.run();
      await Promise.resolve();
      expect(() => idle.setRules([]).setInitialResult({ count: 3 })).not.toThrow();
      await expect(idle.run()).resolves.toEqual({ count: 3 });

      gate.open();
      await expect(busyRun).resolves.toEqual({ count: 3 });
    });
  });
});

// Each guarantee written in docs/guide/how-it-works.md, checked through the public API only.
describe('Engine guarantees', () => {
  let context: TestContext;

  beforeEach(() => {
    context = { startValue: 0, endValue: 3 };
  });

  interface Counter {
    executions: number;
  }

  /** Counts up to `target` one by one: it needs exactly `target` executions. */
  const countTo = (
    target: number,
    counter: Counter = { executions: 0 },
  ): Array<Rule<TestContext, TestResult>> => [
    {
      name: `Count to ${target}`,
      evaluate: (_context, result): Promise<boolean> =>
        Promise.resolve((result.count ?? 0) < target),
      action: (_context, result): Promise<Partial<TestResult>> => {
        counter.executions++;
        return Promise.resolve({ count: (result.count ?? 0) + 1 });
      },
    },
  ];

  /** A rule that logs its evaluations and executions, and applies while `applies` holds. */
  const logged = (
    name: string,
    log: string[],
    applies: (result: Partial<TestResult>) => boolean,
    update: Partial<TestResult>,
  ): Rule<TestContext, TestResult> => ({
    name,
    evaluate: (_context, result): Promise<boolean> => {
      log.push(`eval:${name}`);
      return Promise.resolve(applies(result));
    },
    action: (): Promise<Partial<TestResult>> => {
      log.push(`run:${name}`);
      return Promise.resolve(update);
    },
  });

  describe('error paths', () => {
    const failures: Array<[string, (error: Error) => Rule<TestContext, TestResult>]> = [
      [
        'evaluate rejects',
        (error): Rule<TestContext, TestResult> => ({
          evaluate: (): Promise<boolean> => Promise.reject(error),
          action: (): Promise<Partial<TestResult>> => Promise.resolve({}),
        }),
      ],
      [
        'evaluate throws synchronously',
        (error): Rule<TestContext, TestResult> => ({
          evaluate: (): Promise<boolean> => {
            throw error;
          },
          action: (): Promise<Partial<TestResult>> => Promise.resolve({}),
        }),
      ],
      [
        'action rejects',
        (error): Rule<TestContext, TestResult> => ({
          evaluate: (_context, result): Promise<boolean> => Promise.resolve(result.count === 1),
          action: (): Promise<Partial<TestResult>> => Promise.reject(error),
        }),
      ],
      [
        'action throws synchronously',
        (error): Rule<TestContext, TestResult> => ({
          evaluate: (_context, result): Promise<boolean> => Promise.resolve(result.count === 1),
          action: (): Promise<Partial<TestResult>> => {
            throw error;
          },
        }),
      ],
    ];

    it.each(failures)(
      'should reject run() with the same error when %s, keeping the earlier updates',
      async (_label, makeFailing): Promise<void> => {
        const error = new Error('boom');
        const setCount: Rule<TestContext, TestResult> = {
          name: 'Set count',
          evaluate: (_context, result): Promise<boolean> =>
            Promise.resolve(result.count === undefined),
          action: (): Promise<Partial<TestResult>> => Promise.resolve({ count: 1, flag: false }),
        };
        const engine = new Engine(context, [setCount, makeFailing(error)]);

        // The very same error, not a wrapper
        await expect(engine.run()).rejects.toBe(error);
        // The update merged before the failure is kept
        expect(engine.getResult()).toEqual({ count: 1, flag: false });
      },
    );

    it.each(failures.filter(([label]) => label.startsWith('evaluate')))(
      'should leave the initial result as it is when %s on the first evaluation',
      async (_label, makeFailing): Promise<void> => {
        const error = new Error('boom');
        const engine = new Engine(context, [makeFailing(error)], { count: 7 });

        await expect(engine.run()).rejects.toBe(error);
        expect(engine.getResult()).toEqual({ count: 7 });
      },
    );

    it('should reject with a value that is not an Error as it is', async () => {
      // Not an Error on purpose; the assertion only satisfies prefer-promise-reject-errors
      const reason = { code: 'plain failure' } as unknown as Error;
      const failing: Array<Rule<TestContext, TestResult>> = [
        {
          evaluate: (): Promise<boolean> => Promise.resolve(true),
          action: (): Promise<Partial<TestResult>> => Promise.reject(reason),
        },
      ];
      await expect(new Engine(context, failing).run()).rejects.toBe(reason);
    });

    it('should not evaluate the rules that follow a failing evaluate', async () => {
      const log: string[] = [];
      const failing: Rule<TestContext, TestResult> = {
        name: 'failing',
        evaluate: (): Promise<boolean> => Promise.reject(new Error('boom')),
        action: (): Promise<Partial<TestResult>> => Promise.resolve({}),
      };
      const engine = new Engine(context, [failing, logged('after', log, () => true, {})]);

      await expect(engine.run()).rejects.toThrow('boom');
      expect(log).toEqual([]);
    });
  });

  describe('iteration limit boundary', () => {
    it.each([2, 5, 10])(
      'should succeed with exactly %i executions allowed and throw with one fewer',
      async (needed): Promise<void> => {
        const enough: Counter = { executions: 0 };
        await expect(
          new Engine(context, countTo(needed, enough)).run({ maxIterations: needed }),
        ).resolves.toEqual({ count: needed });
        expect(enough.executions).toBe(needed);

        const notEnough: Counter = { executions: 0 };
        const engine = new Engine(context, countTo(needed, notEnough));
        await expect(engine.run({ maxIterations: needed - 1 })).rejects.toThrow(
          'Rule engine exceeded maximum number of iterations',
        );
        // The guard stops the executions at the limit, and the updates made so far are kept
        expect(notEnough.executions).toBe(needed - 1);
        expect(engine.getResult()).toEqual({ count: needed - 1 });
      },
    );

    it('should count the rule executions, not the evaluations', async () => {
      const log: string[] = [];
      const idle = logged('idle', log, () => false, {});
      // 1 execution is needed, with several evaluations around it: a limit of 1 is enough
      const engine = new Engine(context, [idle, ...countTo(1)]);
      await expect(engine.run({ maxIterations: 1 })).resolves.toEqual({ count: 1 });
      expect(log.length).toBeGreaterThan(1);
    });
  });

  describe('order is priority', () => {
    it('should execute the first of two matching rules first, then restart from the top', async () => {
      const log: string[] = [];
      const first = logged('first', log, (result) => result.count === undefined, { count: 1 });
      const second = logged('second', log, (result) => result.flag === undefined, { flag: true });
      const engine = new Engine(context, [first, second]);

      await expect(engine.run()).resolves.toEqual({ count: 1, flag: true });
      expect(log).toEqual([
        'eval:first', // both rules apply: the first one wins
        'run:first',
        'eval:first', // evaluation restarts from the top
        'eval:second',
        'run:second',
        'eval:first',
        'eval:second', // none applies: the run ends
      ]);
    });

    it('should execute the rules in the opposite order when the list is reversed', async () => {
      const log: string[] = [];
      const first = logged('first', log, (result) => result.count === undefined, { count: 1 });
      const second = logged('second', log, (result) => result.flag === undefined, { flag: true });

      await new Engine(context, [second, first]).run();
      expect(log.filter((entry) => entry.startsWith('run:'))).toEqual(['run:second', 'run:first']);
    });

    it('should let an earlier rule apply again as soon as a later one changed the result', async () => {
      const log: string[] = [];
      const early = logged('early', log, (result) => result.flag === true && !result.count, {
        count: 1,
      });
      const late = logged('late', log, (result) => result.flag === undefined, { flag: true });
      const engine = new Engine(context, [early, late]);

      await expect(engine.run()).resolves.toEqual({ count: 1, flag: true });
      expect(log).toEqual([
        'eval:early', // does not apply yet
        'eval:late',
        'run:late',
        'eval:early', // applies now, before the rules that follow it
        'run:early',
        'eval:early',
        'eval:late',
      ]);
    });
  });

  describe('swap buffer', () => {
    interface Tally extends SwapBuffer {
      evaluations: number;
      seenByAction: number[];
    }

    /** Counts to 3, tallying in its buffer the evaluations made so far at each execution. */
    const tallyRule = (): Rule<TestContext, TestResult, Tally> => ({
      name: 'Tally',
      swapBuffer: { evaluations: 0, seenByAction: [] },
      evaluate: function (_context, result): Promise<boolean> {
        (this.swapBuffer as Tally).evaluations++;
        return Promise.resolve((result.count ?? 0) < 3);
      },
      action: function (_context, result): Promise<Partial<TestResult>> {
        const buffer = this.swapBuffer as Tally;
        buffer.seenByAction.push(buffer.evaluations);
        return Promise.resolve({ count: (result.count ?? 0) + 1 });
      },
    });

    it('should keep its content between the iterations of a run', async () => {
      const rule = tallyRule();
      await expect(new Engine(context, [rule]).run()).resolves.toEqual({ count: 3 });

      // Each action sees what the evaluations before it stored: nothing is reset in between
      expect(rule.swapBuffer).toEqual({ evaluations: 4, seenByAction: [1, 2, 3] });
    });

    it('should keep its content between the calls to run()', async () => {
      const rule = tallyRule();
      const engine = new Engine(context, [rule]);

      await engine.run();
      await engine.setInitialResult({}).run();

      expect(rule.swapBuffer).toEqual({ evaluations: 8, seenByAction: [1, 2, 3, 5, 6, 7] });
    });

    it('should evaluate the earlier rules at every iteration', async () => {
      const log: string[] = [];
      const idle = logged('idle', log, () => false, {});
      await new Engine(context, [idle, tallyRule()]).run();

      // 3 executions, then the final pass in which no rule applies
      expect(log).toEqual(['eval:idle', 'eval:idle', 'eval:idle', 'eval:idle']);
    });

    it('should not share the buffer of a rule with another rule', async () => {
      const one = tallyRule();
      const other = tallyRule();
      await new Engine(context, [one]).run();

      expect(one.swapBuffer?.evaluations).toBe(4);
      expect(other.swapBuffer?.evaluations).toBe(0);
    });
  });

  describe('running again', () => {
    it('should continue from the result of the previous run', async () => {
      const counter: Counter = { executions: 0 };
      const engine = new Engine(context, countTo(3, counter));

      await expect(engine.run()).resolves.toEqual({ count: 3 });
      await expect(engine.run()).resolves.toEqual({ count: 3 });

      // The second run starts from { count: 3 }: the rule no longer applies
      expect(counter.executions).toBe(3);
    });

    it('should let new rules see what the previous run left in the result', async () => {
      const engine = new Engine(context, countTo(3));
      await engine.run();

      const double: Array<Rule<TestContext, TestResult>> = [
        {
          name: 'Double the count',
          evaluate: (_context, result): Promise<boolean> =>
            Promise.resolve(result.count === 3 && result.flag === undefined),
          action: (_context, result): Promise<Partial<TestResult>> =>
            Promise.resolve({ count: (result.count ?? 0) * 2, flag: true }),
        },
      ];

      await expect(engine.setRules(double).run()).resolves.toEqual({ count: 6, flag: true });
      expect(engine.getResult()).toEqual({ count: 6, flag: true });
    });

    it('should start again from the new result after setInitialResult', async () => {
      const counter: Counter = { executions: 0 };
      const engine = new Engine(context, countTo(3, counter));

      await engine.run();
      await expect(engine.setInitialResult({ count: 1 }).run()).resolves.toEqual({ count: 3 });
      expect(counter.executions).toBe(5);
    });
  });

  describe('synchronous rule functions', () => {
    // The types accept functions that return a plain value as well as a Promise, and the engine
    // awaits what they return.
    it('should run rules whose evaluate and action are synchronous', async () => {
      const syncRules: Array<Rule<TestContext, TestResult>> = [
        {
          name: 'Synchronous count to 3',
          evaluate: (_context: TestContext, result: Partial<TestResult>): boolean =>
            (result.count ?? 0) < 3,
          action: (_context: TestContext, result: Partial<TestResult>): Partial<TestResult> => ({
            count: (result.count ?? 0) + 1,
          }),
        },
      ];

      await expect(new Engine(context, syncRules).run()).resolves.toEqual({ count: 3 });
    });

    it('should run a mix of synchronous and asynchronous rules, and use the swap buffer', async () => {
      const mixed: Array<Rule<TestContext, TestResult>> = [
        {
          name: 'Synchronous evaluate, asynchronous action',
          swapBuffer: { step: 2 },
          evaluate: function (_context: TestContext, result: Partial<TestResult>): boolean {
            return result.count === undefined;
          },
          action: function (this: Rule<TestContext, TestResult>): Promise<Partial<TestResult>> {
            return Promise.resolve({ count: (this.swapBuffer as { step: number }).step });
          },
        },
        {
          name: 'Asynchronous evaluate, synchronous action',
          evaluate: (_context: TestContext, result: Partial<TestResult>): Promise<boolean> =>
            Promise.resolve(result.count === 2 && result.flag === undefined),
          action: (): Partial<TestResult> => ({ flag: true }),
        },
      ];

      await expect(new Engine(context, mixed).run()).resolves.toEqual({ count: 2, flag: true });
    });

    it('should accept a synchronous action that returns nothing', async () => {
      let fired = false;
      const silent: Array<Rule<TestContext, TestResult>> = [
        {
          evaluate: (): boolean => !fired,
          action: (): Partial<TestResult> => {
            fired = true;
            // A JavaScript caller may return nothing, which the types do not allow
            return undefined as unknown as Partial<TestResult>;
          },
        },
      ];

      await expect(new Engine(context, silent, { count: 1 }).run()).resolves.toEqual({ count: 1 });
    });
  });

  describe('initial result', () => {
    it('should not mutate the initial result given to the constructor', async () => {
      const initial: Partial<TestResult> = { count: 0, flag: false };
      const snapshot = structuredClone(initial);
      const engine = new Engine(context, countTo(3), initial);

      const result = await engine.run();

      expect(result).toEqual({ count: 3, flag: false });
      expect(result).not.toBe(initial);
      expect(initial).toEqual(snapshot);
    });

    it('should not mutate the result given to setInitialResult', async () => {
      const initial: Partial<TestResult> = { count: 1 };
      const engine = new Engine(context, countTo(3)).setInitialResult(initial);

      await expect(engine.run()).resolves.toEqual({ count: 3 });
      expect(initial).toEqual({ count: 1 });
    });

    it('should work with a frozen initial result, which proves it is not written to', async () => {
      const initial: Partial<TestResult> = Object.freeze({ count: 0 });
      await expect(new Engine(context, countTo(3), initial).run()).resolves.toEqual({ count: 3 });
      expect(initial).toEqual({ count: 0 });
    });
  });
});
