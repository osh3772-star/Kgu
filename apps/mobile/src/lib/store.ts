import { useSyncExternalStore } from "react";

import { readText, writeText } from "~/lib/storage";

/** 값 하나. React 밖에 두어, 앱이 꺼진 채 알림의 단추를 눌러도 고칠 수 있다 */
export type Store<T> = {
  readonly get: () => T;
  readonly set: (change: (now: T) => T) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

/** 앱이 켜져 있는 동안만 기억하는 값 */
export function createSignal<T>(first: T, onChange?: (value: T) => void): Store<T> {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (change) => {
      const next = change(value);
      if (next === value) return;
      value = next;
      onChange?.(next);
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** 휴대폰에 저장되는 값 */
export function createStore<T>(key: string, parse: (raw: unknown) => T): Store<T> {
  let first: T;
  try {
    first = parse(JSON.parse(readText(key) ?? "null"));
  } catch {
    first = parse(null);
  }
  return createSignal(first, (value) => writeText(key, JSON.stringify(value)));
}

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
