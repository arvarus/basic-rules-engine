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
/**
 * The immutable input of the engine.
 *
 * The engine deep-freezes it when it is created, so rules can read it but never change it.
 */
type Context = object;

/**
 * The state built by the rules.
 *
 * Each `action` returns a partial result, which the engine merges (shallowly) into the current
 * result. The result is empty until a rule sets something, so rules read and return a `Partial`
 * of it.
 */
type Result = object;

/**
 * Mutable storage local to one rule, shared between its `evaluate` and its `action`.
 *
 * It is reachable through `this.swapBuffer`, so `evaluate` and `action` must be regular functions
 * (not arrow functions) to use it.
 */
type SwapBuffer = object;

/**
 * Options of {@link RuleEngine.run}.
 */
interface RunOptions {
  /**
   * Maximum number of rule executions before `run` throws, which prevents infinite loops.
   *
   * It must be a non-negative integer, or `Infinity` to disable the guard on purpose (a rule set
   * that never stops then never makes `run` return). `0` throws as soon as a rule applies. Any other
   * value is rejected before any rule is evaluated: a `TypeError` for a value that is not a number
   * (or is `NaN`), a `RangeError` for a negative or fractional number.
   *
   * @defaultValue 1000
   */
  maxIterations?: number;
}

/**
 * A rule: a condition and the update to apply when the condition holds.
 *
 * @typeParam C - Type of the context.
 * @typeParam R - Type of the result.
 * @typeParam S - Type of the swap buffer.
 */
type Rule<
  C extends Context = Context,
  R extends Result = Result,
  S extends SwapBuffer = SwapBuffer,
> = {
  /** Optional label of the rule, for readability and debugging. Not used by the engine. */
  name?: string;
  /** Optional mutable storage local to the rule, shared between `evaluate` and `action`. */
  swapBuffer?: S;
  /**
   * Tells whether the rule applies. It may be synchronous or asynchronous: return a boolean, or a
   * promise of a boolean. It must not change the context or the result.
   *
   * The engine calls it as a method of the rule, so `this` is the rule (typed as such): use a
   * regular function, not an arrow function, to reach `this.swapBuffer`.
   */
  evaluate(this: Rule<C, R, S>, context: C, result: Partial<R>): boolean | Promise<boolean>;
  /**
   * Computes the update to apply when the rule applies. It may be synchronous or asynchronous:
   * return the update, or a promise of it. It must not change the context or the result: return the
   * properties to set, which are merged into the result.
   *
   * The engine calls it as a method of the rule, so `this` is the rule (typed as such): use a
   * regular function, not an arrow function, to reach `this.swapBuffer`.
   */
  action(this: Rule<C, R, S>, context: C, result: Partial<R>): Partial<R> | Promise<Partial<R>>;
};

/**
 * Constructor of the engine, which is the default export of the package.
 *
 * @param context - The immutable input data, deep-frozen by the engine.
 * @param rules - The ordered list of rules, copied by the engine (the rule objects are not).
 * Defaults to an empty list.
 * @param initialResult - The starting result. Defaults to an empty object.
 * @throws TypeError if `rules` is not an array (`null` included).
 */
type RuleEngineConstructor = new <C extends Context = Context, R extends Result = Result>(
  context: C,
  rules?: Array<Rule<C, R>>,
  initialResult?: Partial<R>,
) => RuleEngine<C, R>;

/**
 * An engine instance.
 *
 * @typeParam C - Type of the context.
 * @typeParam R - Type of the result.
 */
type RuleEngine<C extends Context = Context, R extends Result = Result> = {
  /** Returns the current result. */
  getResult: () => Partial<R>;
  /**
   * Replaces the current result.
   *
   * @param result - The new result, which may be partial.
   * @returns The engine, for chaining.
   * @throws Error if a run is in progress: the result cannot be replaced while rules are running.
   */
  setResult: (result: Partial<R>) => RuleEngine<C, R>;
  /**
   * Replaces the current result: an alias of {@link RuleEngine.setResult}, with the same behavior.
   *
   * @param result - The new result, which may be partial.
   * @returns The engine, for chaining.
   * @throws Error if a run is in progress: the result cannot be replaced while rules are running.
   * @deprecated Use {@link RuleEngine.setResult | setResult()}.
   */
  setInitialResult: (result: Partial<R>) => RuleEngine<C, R>;
  /**
   * Replaces the list of rules.
   *
   * @param rules - The new ordered list of rules, copied by the engine: changing the array
   * afterwards has no effect on it (the rule objects are not copied).
   * @returns The engine, for chaining.
   * @throws TypeError if `rules` is not an array (`null` included).
   * @throws Error if a run is in progress: the rules cannot be replaced while they are running.
   */
  setRules: (rules: Array<Rule<C, R>>) => RuleEngine<C, R>;
  /**
   * Runs the rules until none applies: the first rule whose `evaluate` resolves to `true` has its
   * `action` executed and merged into the result, then the evaluation restarts from the first rule.
   *
   * The merge is shallow, and an own `__proto__` key returned by an `action` is skipped. The result
   * is not copied when the engine is given it: `initialResult` (or `setResult`'s argument) is
   * the result until the first merge, `getResult()` returns the engine's own object, and rules
   * receive the live result.
   *
   * An engine is not re-entrant: it runs one `run()` at a time. Calling `run()` while another run
   * is in progress on the same engine rejects at once, without evaluating any rule; wait for the
   * first run to settle, or use one engine per run. The engine is usable again as soon as the run
   * settles, even when it failed.
   *
   * @param options - Run options.
   * @returns The final result.
   * @throws TypeError if `maxIterations` is not a number, or is `NaN`.
   * @throws RangeError if `maxIterations` is negative or fractional.
   * @throws Error if more than `maxIterations` rules would be executed.
   * @throws Error if a run is already in progress on this engine.
   */
  run: (options?: RunOptions) => Promise<Partial<R>>;
};

export type { Context, Result, RunOptions, Rule, RuleEngine, RuleEngineConstructor, SwapBuffer };
