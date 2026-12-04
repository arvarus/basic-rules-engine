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
import deepFreeze from './deep-freeze.js';
import type {
  Context,
  Result,
  RunOptions,
  Rule,
  RuleEngine,
  RuleEngineConstructor,
} from './types.js';

const DEFAULT_MAX_ITERATIONS = 1000;

function describeReceived(value: unknown): string {
  if (typeof value === 'number') {
    return String(value);
  }
  return typeof value === 'string' ? JSON.stringify(value) : typeof value;
}

/**
 * Returns the iteration limit to apply: the default when `value` is `undefined`, otherwise `value`
 * itself, provided it is a non-negative integer or `Infinity`.
 *
 * @throws TypeError if `value` is not a number (or is `NaN`).
 * @throws RangeError if `value` is negative or fractional.
 */
function resolveMaxIterations(value: unknown): number {
  if (value === undefined) {
    return DEFAULT_MAX_ITERATIONS;
  }
  const expected = 'expected a non-negative integer or Infinity';
  if (typeof value !== 'number' || Number.isNaN(value)) {
    throw new TypeError(`Invalid maxIterations: ${expected}, received ${describeReceived(value)}`);
  }
  if (value !== Infinity && (!Number.isInteger(value) || value < 0)) {
    throw new RangeError(`Invalid maxIterations: ${expected}, received ${describeReceived(value)}`);
  }
  return value;
}

/**
 * Returns a copy of `rules` (the rule objects themselves are not copied), so that later changes to
 * the caller's array do not reach the engine.
 *
 * @throws TypeError if `rules` is not an array.
 */
function copyRules<C extends Context, R extends Result>(rules: unknown): Array<Rule<C, R>> {
  if (!Array.isArray(rules)) {
    const received = rules === null ? 'null' : typeof rules;
    throw new TypeError(`Invalid rules: expected an array, received ${received}`);
  }
  return [...(rules as Array<Rule<C, R>>)];
}

/**
 * Copies an action's update without its own `__proto__` key: spreading such a key (created by
 * `JSON.parse`, for instance) would define an own `__proto__` property on the result, which a
 * later `Object.assign` or spread would turn into a prototype change.
 */
function sanitizeUpdate<R extends Result>(update: Partial<R>): Partial<R> {
  const copy = { ...update };
  delete (copy as Record<string, unknown>)['__proto__'];
  return copy;
}

/**
 * An engine instance: the type of `new Engine(...)`, so that `let engine: Engine` and
 * `Engine<Context, Result>` can be written. It is the same type as {@link RuleEngine}.
 *
 * @typeParam C - Type of the context.
 * @typeParam R - Type of the result.
 */
type Engine<C extends Context = Context, R extends Result = Result> = RuleEngine<C, R>;

/**
 * The rule engine, which is the default export of the package.
 *
 * @example
 * ```ts
 * import Engine, { type Rule } from '@arvarus/barn-benveg';
 *
 * type Context = { limit: number };
 * type Result = { count: number };
 *
 * const rules: Array<Rule<Context, Result>> = [
 *   {
 *     name: 'Count up to the limit',
 *     evaluate: async (context, result) => (result.count ?? 0) < context.limit,
 *     action: async (context, result) => ({ count: (result.count ?? 0) + 1 }),
 *   },
 * ];
 *
 * const engine = new Engine<Context, Result>({ limit: 3 }, rules);
 * const result = await engine.run();
 * // { count: 3 }
 * ```
 */
const Engine: RuleEngineConstructor = class<
  C extends Context = Context,
  R extends Result = Result,
> implements RuleEngine<C, R> {
  private readonly context: Readonly<C>;
  private rules: Array<Rule<C, R>>;
  private result: Partial<R>;
  private running = false;

  constructor(context: C, rules: Array<Rule<C, R>> = [], initialResult: Partial<R> = {}) {
    // Copy the rules first, so that an invalid argument does not freeze the caller's context
    this.rules = copyRules(rules);
    this.context = deepFreeze(context || {});
    this.result = initialResult;
  }

  setResult(result: Partial<R>): RuleEngine<C, R> {
    this.assertNotRunning('setResult()');
    this.result = result;
    return this;
  }

  /** @deprecated Use {@link setResult}. */
  setInitialResult(result: Partial<R>): RuleEngine<C, R> {
    this.assertNotRunning('setInitialResult()');
    this.result = result;
    return this;
  }

  getResult(): Partial<R> {
    return this.result;
  }

  setRules(rules: Array<Rule<C, R>>): RuleEngine<C, R> {
    this.assertNotRunning('setRules()');
    this.rules = copyRules(rules);
    return this;
  }

  private assertNotRunning(method: string): void {
    if (this.running) {
      throw new Error(`Cannot call ${method} while a run is in progress on this engine`);
    }
  }

  private async findNextRule(): Promise<Rule<C, R> | undefined> {
    for (const rule of this.rules) {
      if (await rule.evaluate(this.context, this.result)) {
        return rule;
      }
    }
    return undefined;
  }

  async run(options: RunOptions = {}): Promise<Partial<R>> {
    this.assertNotRunning('run()');
    const maxIterations = resolveMaxIterations(options.maxIterations);

    this.running = true;
    try {
      for (let iteration = 0; ; iteration++) {
        const rule = await this.findNextRule();
        if (!rule) {
          return this.result;
        }
        if (iteration >= maxIterations) {
          throw new Error('Rule engine exceeded maximum number of iterations');
        }
        const update = sanitizeUpdate(await rule.action(this.context, this.result));
        this.result = { ...this.result, ...update };
      }
    } finally {
      this.running = false;
    }
  }
};

export default Engine;
