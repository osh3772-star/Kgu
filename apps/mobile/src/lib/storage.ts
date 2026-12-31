import Storage from "expo-sqlite/kv-store";

/** 휴대폰 안에 글자를 적어 두는 곳. 인터넷이 없어도 읽힌다 */
export const readText = (key: string): string | null => Storage.getItemSync(key);
export const writeText = (key: string, value: string): void => Storage.setItemSync(key, value);
