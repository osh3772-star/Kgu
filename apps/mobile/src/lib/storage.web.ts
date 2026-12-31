/** PC 미리보기용 */
export const readText = (key: string): string | null => globalThis.localStorage?.getItem(key) ?? null;
export const writeText = (key: string, value: string): void => globalThis.localStorage?.setItem(key, value);
