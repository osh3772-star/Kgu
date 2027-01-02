/** PC 미리보기용. 저절로 업데이트되는 것은 휴대폰뿐이라, 새 버전을 받은 척만 할 수 있다 */
const box = globalThis as { newVersion?: boolean; applied?: boolean; failUpdate?: boolean };

export const useNewVersion = (): boolean => box.newVersion === true;
export const applyUpdate = async (): Promise<void> => {
  if (box.failUpdate) throw new Error("바꾸지 못함");
  box.applied = true;
};
export const askForUpdate = async (): Promise<void> => undefined;
export const updatedOn = (): Date | null => null;
export const webScreenUri = (): string | undefined => undefined;
