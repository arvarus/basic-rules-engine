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
 * The rule engine, which is the default export of the package.
 *
 * @example
 * ```ts
 * const engine = new Engine({ limit: 3 }, rules);
 * const result = await engine.run();
 * ```
 */
const Engine: RuleEngineConstructor = class<
  C extends Context = Context,
  R extends Result = Result,
> implements RuleEngine<C, R> {
  private readonly context: Readonly<C>;
  private rules: Array<Rule<C, R>>;
  private result: Partial<R>;

  constructor(context: C, rules: Array<Rule<C, R>> = [], initialResult: Partial<R> = {}) {
    this.context = deepFreeze(context || {});
    this.rules = rules;
    this.result = initialResult;
  }

  setInitialResult(result: Partial<R>): RuleEngine<C, R> {
    this.result = result;
    return this;
  }

  getResult(): Partial<R> {
    return this.result;
  }

  setRules(rules: Array<Rule<C, R>>): RuleEngine<C, R> {
    this.rules = rules;
    return this;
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
    const maxIterations = resolveMaxIterations(options.maxIterations);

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
  }
};

export default Engine;
