/** PC 미리보기의 오류는 운영자에게 보내지 않는다 */
export const reportCrash = (error: unknown, _where: "screen" | "window"): void => console.error(error);
export const watchCrashes = (): void => undefined;
