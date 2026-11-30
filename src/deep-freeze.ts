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

// inspired by deep-freeze-strict (MIT)

/**
 * Names of the standard global constructors and namespaces, which are shared by the whole process
 * and must never be frozen on behalf of a caller (e.g. `{ ctor: Array }` or `{ math: Math }`).
 */
const BUILT_IN_NAMES = new Set([
  'Object',
  'Function',
  'Array',
  'String',
  'Number',
  'Boolean',
  'Symbol',
  'BigInt',
  'Date',
  'RegExp',
  'Error',
  'AggregateError',
  'EvalError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'TypeError',
  'URIError',
  'Map',
  'Set',
  'WeakMap',
  'WeakSet',
  'WeakRef',
  'FinalizationRegistry',
  'Promise',
  'Proxy',
  'ArrayBuffer',
  'SharedArrayBuffer',
  'DataView',
  'Int8Array',
  'Uint8Array',
  'Uint8ClampedArray',
  'Int16Array',
  'Uint16Array',
  'Int32Array',
  'Uint32Array',
  'Float32Array',
  'Float64Array',
  'BigInt64Array',
  'BigUint64Array',
  'Math',
  'JSON',
  'Reflect',
  'Atomics',
  'Intl',
  'globalThis',
]);

/** The built-ins above, and the `prototype` of those that are constructors. */
const BUILT_INS = new WeakSet<object>();
for (const name of Object.getOwnPropertyNames(globalThis)) {
  if (!BUILT_IN_NAMES.has(name)) continue;
  const value = (globalThis as Record<string, unknown>)[name] as object;
  BUILT_INS.add(value);
  // Not every constructor has a prototype (Proxy does not)
  if (typeof value === 'function' && isObjectLike(value.prototype)) BUILT_INS.add(value.prototype);
}

/** True for `Foo.prototype`, i.e. an object that is the `prototype` of its own `constructor`. */
function isPrototypeObject(o: object): boolean {
  const ctor = (Object.getOwnPropertyDescriptor(o, 'constructor') as PropertyDescriptor | undefined)
    ?.value as unknown;
  return typeof ctor === 'function' && (ctor as { prototype?: unknown }).prototype === o;
}

/** Whether `o` is data that belongs to the caller, as opposed to something shared or unfreezable. */
function isFreezable(o: object): boolean {
  // Typed arrays and Buffers: Object.freeze throws on those that have elements
  if (ArrayBuffer.isView(o)) return false;
  return !BUILT_INS.has(o) && !isPrototypeObject(o);
}

function isObjectLike(value: unknown): value is object {
  return value !== null && (typeof value === 'object' || typeof value === 'function');
}

/**
 * Freezes `o` and the objects reachable from its own data properties, in place.
 *
 * The walk is iterative (no recursion limit), tolerates cycles and never invokes a getter.
 * Functions are frozen but not traversed. Prototypes, standard built-ins and typed arrays or
 * other ArrayBuffer views are left untouched. The contents of a Map or a Set cannot be frozen.
 */
function deepFreeze<T>(o: T): T {
  if (!isObjectLike(o)) return o;
  // The root is always processed, even if frozen already, but never when it is not freezable
  if (!isFreezable(o)) return o;
  Object.freeze(o);
  const stack: object[] = [o];
  for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
    // Functions are frozen, but their properties (prototype, statics) are not followed
    if (typeof current === 'function') continue;
    for (const key of Reflect.ownKeys(current)) {
      // Only the value of data properties is read: an accessor has no `value`, so no getter runs
      const value: unknown = (Object.getOwnPropertyDescriptor(current, key) as PropertyDescriptor)
        .value;
      if (isObjectLike(value) && !Object.isFrozen(value) && isFreezable(value)) {
        Object.freeze(value);
        stack.push(value);
      }
    }
  }
  return o;
}

export default deepFreeze;
