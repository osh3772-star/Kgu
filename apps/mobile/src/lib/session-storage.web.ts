import { inPieces } from "~/lib/chunks";

/** PC 미리보기용. 나눠 담는 것까지 똑같이 해 본다 */
export const sessionStorage = inPieces({
  getItem: async (key) => localStorage.getItem(key),
  setItem: async (key, value) => localStorage.setItem(key, value),
  removeItem: async (key) => localStorage.removeItem(key),
});
export const forgetOldInstall = (_key: string): void => undefined;
