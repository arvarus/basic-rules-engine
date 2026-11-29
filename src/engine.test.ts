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
        evaluate: async (context, result): Promise<boolean> => result.count == undefined,
        action: async (context): Promise<Partial<TestResult>> =>
          Promise.resolve({ count: context.startValue, flag: false }),
      },
      {
        name: 'Increment count when less than 3',
        evaluate: async (context, result): Promise<boolean> =>
          Promise.resolve(result.flag !== true && (result.count ?? 0) < context.endValue),
        action: async (context, result): Promise<Partial<TestResult>> =>
          Promise.resolve({ count: (result.count ?? 0) + 1 }),
      },
      {
        name: 'Set flag when count equals 3',
        evaluate: async (context, result): Promise<boolean> =>
          Promise.resolve(result.count === context.endValue && !result.flag),
        action: async (): Promise<Partial<TestResult>> => Promise.resolve({ flag: true }),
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
        evaluate: async (): Promise<boolean> => !fired,
        action: async (): Promise<Partial<TestResult>> => {
          fired = true;
          return undefined as unknown as Partial<TestResult>;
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
        evaluate: async function (context, result): Promise<boolean> {
          if (this.swapBuffer) {
            this.swapBuffer.temp = 42;
          } else {
            this.swapBuffer = { temp: 42 };
          }
          return Promise.resolve(result.count === undefined);
        },
        action: async function (): Promise<Partial<TestResult>> {
          return { count: this.swapBuffer?.temp };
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
});
