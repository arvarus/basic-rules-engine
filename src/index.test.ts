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
import * as publicApi from './index.js';
import Engine from './index.js';
import EngineSource from './engine.js';
import type { Rule } from './index.js';

interface Context {
  limit: number;
}

interface Result {
  total: number;
}

describe('public API (index)', () => {
  it('should export nothing at runtime but the default export', () => {
    // The types are erased: only the engine is a runtime export
    expect(Object.keys(publicApi)).toEqual(['default']);
  });

  it('should export the engine as default', () => {
    expect(publicApi.default).toBe(Engine);
    expect(Engine).toBe(EngineSource);
    expect(typeof Engine).toBe('function');
  });

  it('should build an engine that runs a tiny rule set', async () => {
    const rules: Array<Rule<Context, Result>> = [
      {
        name: 'Sum up to the limit',
        evaluate: (_context, result): Promise<boolean> => Promise.resolve((result.total ?? 0) < 3),
        action: (_context, result): Promise<Partial<Result>> =>
          Promise.resolve({ total: (result.total ?? 0) + 1 }),
      },
    ];

    const engine = new Engine<Context, Result>({ limit: 3 }, rules);

    expect(engine.getResult()).toEqual({});
    await expect(engine.run()).resolves.toEqual({ total: 3 });
    expect(engine.getResult()).toEqual({ total: 3 });
  });

  it('should expose the documented methods on an instance', () => {
    const engine = new Engine({});
    expect(engine.setRules([])).toBe(engine);
    expect(engine.setInitialResult({})).toBe(engine);
    expect(typeof engine.getResult).toBe('function');
    expect(typeof engine.run).toBe('function');
  });
});
