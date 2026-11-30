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

// Buffer is a Uint8Array subclass of Node; the project does not depend on @types/node
declare const Buffer: { from(text: string): Uint8Array };

describe('deepFreeze', () => {
  it('should return the same reference', () => {
    const obj = { a: 1 };
    const result = deepFreeze(obj);
    expect(result).toBe(obj);
  });

  it('should freeze a flat object', () => {
    const obj = deepFreeze({ a: 1, b: 'hello' });
    expect(Object.isFrozen(obj)).toBe(true);
  });

  it('should recursively freeze nested objects', () => {
    const obj = deepFreeze({ a: { b: { c: 42 } } });
    expect(Object.isFrozen(obj)).toBe(true);
    expect(Object.isFrozen(obj.a)).toBe(true);
    expect(Object.isFrozen(obj.a.b)).toBe(true);
  });

  it('should prevent mutation on a flat object', () => {
    const obj = deepFreeze({ a: 1 });
    expect(() => {
      (obj as Record<string, unknown>).a = 2;
    }).toThrow();
  });

  it('should prevent mutation on nested objects', () => {
    const obj = deepFreeze({ nested: { value: 42 } });
    expect(() => {
      (obj.nested as Record<string, unknown>).value = 99;
    }).toThrow();
  });

  it('should not re-process already-frozen objects', () => {
    const inner = Object.freeze({ x: 1 });
    const spy = jest.spyOn(Object, 'freeze');
    deepFreeze({ inner });
    // inner is already frozen — Object.freeze should not be called on it again
    const callArgs = spy.mock.calls.map((call) => call[0]);
    expect(callArgs).not.toContain(inner);
    spy.mockRestore();
  });

  it('should not re-process already-frozen nested objects', () => {
    const deepInner = Object.freeze({ z: 99 });
    const inner = Object.freeze({ deepInner });
    const spy = jest.spyOn(Object, 'freeze');
    deepFreeze({ inner });
    const callArgs = spy.mock.calls.map((call) => call[0]);
    expect(callArgs).not.toContain(inner);
    expect(callArgs).not.toContain(deepInner);
    spy.mockRestore();
  });

  it('should handle functions without throwing', () => {
    const fn = function (): void {
      return undefined;
    };
    expect(() => deepFreeze(fn)).not.toThrow();
    expect(Object.isFrozen(fn)).toBe(true);
  });

  it('should skip caller/callee/arguments properties on functions', () => {
    const fn = function (): void {
      return undefined;
    };
    const callerValue = { secret: true };
    Object.defineProperty(fn, 'caller', { value: callerValue, writable: true, configurable: true });
    deepFreeze(fn);
    // fn itself is frozen, but the 'caller' property value was skipped and must not be frozen
    expect(Object.isFrozen(fn)).toBe(true);
    expect(Object.isFrozen(callerValue)).toBe(false);
  });

  it('should preserve generic typing', () => {
    interface Foo {
      bar: number;
    }
    const obj: Foo = deepFreeze({ bar: 7 });
    expect(obj.bar).toBe(7);
  });

  it('should handle arrays', () => {
    const arr = deepFreeze([1, 2, { x: 3 }]);
    expect(Object.isFrozen(arr)).toBe(true);
    expect(Object.isFrozen(arr[2])).toBe(true);
  });

  it('should return primitives untouched', () => {
    expect(deepFreeze(5)).toBe(5);
    expect(deepFreeze(null)).toBeNull();
    expect(deepFreeze(undefined)).toBeUndefined();
  });

  it('should still deep freeze plain nested data, including symbol keys', () => {
    const sym = Symbol('s');
    const obj = deepFreeze({
      list: [{ a: { b: 1 } }],
      [sym]: { c: 2 },
    });
    expect(Object.isFrozen(obj.list)).toBe(true);
    expect(Object.isFrozen(obj.list[0])).toBe(true);
    expect(Object.isFrozen(obj.list[0].a)).toBe(true);
    expect(Object.isFrozen(obj[sym])).toBe(true);
  });

  it('should handle cyclic structures', () => {
    const a: Record<string, unknown> = { name: 'a' };
    const b: Record<string, unknown> = { name: 'b', a };
    a.b = b;
    a.self = a;
    expect(() => deepFreeze(a)).not.toThrow();
    expect(Object.isFrozen(a)).toBe(true);
    expect(Object.isFrozen(b)).toBe(true);
  });

  it('should not overflow the stack on very deep structures', () => {
    type Node = { child?: Node };
    const root: Node = {};
    let tail = root;
    for (let i = 0; i < 50000; i++) {
      tail.child = {};
      tail = tail.child;
    }
    expect(() => deepFreeze(root)).not.toThrow();
    expect(Object.isFrozen(root)).toBe(true);
    expect(Object.isFrozen(tail)).toBe(true);
  });

  it('should freeze a function but not its properties', () => {
    const config = { a: 1 };
    const fn = Object.assign(function (): void {}, { config });
    deepFreeze({ fn });
    expect(Object.isFrozen(fn)).toBe(true);
    expect(Object.isFrozen(config)).toBe(false);
  });

  it('should not freeze the prototype of a function or a class in the context', () => {
    class Service {
      static defaults = { retries: 3 };
      run(): number {
        return 1;
      }
    }
    function Legacy(this: { x?: number }): void {
      this.x = 1;
    }
    deepFreeze({ Service, Legacy, instance: new Service() });
    expect(Object.isFrozen(Service)).toBe(true);
    expect(Object.isFrozen(Service.prototype)).toBe(false);
    expect(Object.isExtensible(Service.prototype)).toBe(true);
    expect(Object.isFrozen(Service.defaults)).toBe(false);
    expect(Object.isFrozen(Legacy.prototype)).toBe(false);
  });

  it('should not freeze the prototype of the instances it freezes', () => {
    class Point {
      x = 1;
    }
    const p = new Point();
    deepFreeze({ p });
    expect(Object.isFrozen(p)).toBe(true);
    expect(Object.isFrozen(Point.prototype)).toBe(false);
    expect(Object.isFrozen(Object.prototype)).toBe(false);
  });

  it('should not freeze a prototype object passed directly', () => {
    class Foo {}
    deepFreeze({ proto: Foo.prototype });
    expect(Object.isExtensible(Foo.prototype)).toBe(true);
    expect(deepFreeze(Foo.prototype)).toBe(Foo.prototype);
    expect(Object.isExtensible(Foo.prototype)).toBe(true);
  });

  it('should not freeze the standard built-ins', () => {
    const builtIns = [
      Object,
      Array,
      Function,
      Map,
      Promise,
      Proxy,
      Error,
      TypeError,
      Uint8Array,
      Math,
      JSON,
      Reflect,
      Array.prototype,
      Object.prototype,
      Function.prototype,
    ];
    deepFreeze({ builtIns });
    deepFreeze(Array);
    expect(Object.isFrozen(Array.prototype)).toBe(false);
    expect(Object.isFrozen(Object.prototype)).toBe(false);
    expect(Object.isFrozen(Function.prototype)).toBe(false);
    for (const builtIn of builtIns) {
      expect(Object.isFrozen(builtIn)).toBe(false);
    }
  });

  it('should not throw on typed arrays and Buffers, and leave them untouched', () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const floats = new Float64Array(2);
    const buffer = Buffer.from('abc');
    const view = new DataView(new ArrayBuffer(4));
    let frozen!: { wrapped: { bytes: Uint8Array } };
    expect(() => {
      frozen = deepFreeze({ bytes, floats, buffer, view, wrapped: { bytes } });
    }).not.toThrow();
    expect(Object.isFrozen(frozen)).toBe(true);
    expect(Object.isFrozen(frozen.wrapped)).toBe(true);
    expect(() => deepFreeze(bytes)).not.toThrow();
    bytes[0] = 9;
    expect(bytes[0]).toBe(9);
  });

  it('should never invoke a getter, nor freeze what it returns', () => {
    const returned = { secret: 1 };
    const getter = jest.fn(() => returned);
    const obj = { nested: { value: 1 } };
    Object.defineProperty(obj, 'lazy', { get: getter, enumerable: true, configurable: true });
    Object.defineProperty(obj.nested, 'lazy', { get: getter, enumerable: false });
    deepFreeze(obj);
    expect(getter).not.toHaveBeenCalled();
    expect(Object.isFrozen(obj)).toBe(true);
    expect(Object.isFrozen(obj.nested)).toBe(true);
    expect(Object.isFrozen(returned)).toBe(false);
  });

  it('should freeze a Map or a Set but not their contents', () => {
    const entry = { a: 1 };
    const map = new Map([['k', entry]]);
    const set = new Set([entry]);
    deepFreeze({ map, set });
    expect(Object.isFrozen(map)).toBe(true);
    expect(Object.isFrozen(set)).toBe(true);
    expect(Object.isFrozen(entry)).toBe(false);
    map.set('other', entry);
    expect(map.size).toBe(2);
  });
});
