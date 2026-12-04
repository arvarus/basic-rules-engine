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
import { Rule, Context, Result, SwapBuffer, RuleEngine } from './types.js';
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

type EngineWithPrivates = RuleEngine<TestContext, TestResult> & {
  context: TestContext;
  result: TestResult;
  rules: Array<Rule<TestContext, TestResult>>;
};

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

  it('should initialize with provided context, rules, and result', () => {
    const engine = new Engine(initialContext, rules, initialResult);
    expect((engine as EngineWithPrivates).context).toEqual(initialContext);
    expect((engine as EngineWithPrivates).rules).toEqual(rules);
    expect((engine as EngineWithPrivates).result).toEqual(initialResult);
  });

  it('should initialize with empty values when not provided', () => {
    const emptyEngine = new Engine(undefined as unknown as TestContext);
    expect((emptyEngine as EngineWithPrivates).context).toEqual({});
    expect((emptyEngine as EngineWithPrivates).rules).toEqual([]);
    expect((emptyEngine as EngineWithPrivates).result).toEqual({});
  });

  it('should set initial result with setInitialResult', () => {
    const engine = new Engine(initialContext, rules, initialResult);
    const newResult = { count: 10 };
    engine.setInitialResult(newResult);
    expect(engine.getResult()).toEqual(newResult);
  });

  it('should update rules with setRules', () => {
    const engine = new Engine(initialContext, rules, initialResult);
    const newRules: Array<Rule<TestContext>> = [
      {
        evaluate: () => Promise.resolve(true),
        action: () => Promise.resolve({}),
      },
    ];
    engine.setRules(newRules);
    expect((engine as EngineWithPrivates).rules).toEqual(newRules);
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
    const neverApplies = (): Array<Rule<TestContext, TestResult>> => [
      {
        evaluate: jest.fn(() => Promise.resolve(false)),
        action: () => Promise.resolve({}),
      },
    ];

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
        const noRules = neverApplies();
        const engine = new Engine(initialContext, noRules, initialResult);
        const promise = engine.run({ maxIterations: value as unknown as number });
        await expect(promise).rejects.toThrow(TypeError);
        await expect(promise).rejects.toThrow(/^Invalid maxIterations: expected a non-negative/);
        expect(noRules[0].evaluate).not.toHaveBeenCalled();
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
        const noRules = neverApplies();
        const engine = new Engine(initialContext, noRules, initialResult);
        const promise = engine.run({ maxIterations: value });
        await expect(promise).rejects.toThrow(RangeError);
        await expect(promise).rejects.toThrow(`received ${String(value)}`);
        expect(noRules[0].evaluate).not.toHaveBeenCalled();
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
      const engine = new Engine(initialContext, neverApplies(), { count: 1 });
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
      expect((engine as EngineWithPrivates).rules).not.toBe(given);
      expect((engine as EngineWithPrivates).rules[0]).toBe(rules[0]);
    });

    it('should not be affected by a change of the array given to setRules', async () => {
      const given = [...rules];
      const engine = new Engine(initialContext).setRules(given);
      given.length = 0;
      await expect(engine.run()).resolves.toEqual({ count: 3, flag: true });
      expect((engine as EngineWithPrivates).rules).not.toBe(given);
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
    ])('should throw a TypeError when rules is %s', (_label, value, received): void => {
      const rulesArg = value as unknown as Array<Rule<TestContext, TestResult>>;
      const message = `Invalid rules: expected an array, received ${received}`;
      expect(() => new Engine(initialContext, rulesArg)).toThrow(new TypeError(message));
      expect(() => new Engine(initialContext, rulesArg)).toThrow(TypeError);

      const engine = new Engine(initialContext, rules);
      expect(() => engine.setRules(rulesArg)).toThrow(new TypeError(message));
      expect(() => engine.setRules(rulesArg)).toThrow(TypeError);
      expect((engine as EngineWithPrivates).rules).toEqual(rules);
    });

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
      expect((engine as EngineWithPrivates).rules).toHaveLength(1);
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
