const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
/** "1.12.0"과 "1.9.3"을 숫자로 견준다. 번호로 읽을 수 없으면 null */
const partsOf = (version: unknown): readonly number[] | null => (typeof version === "string" && /^\d+(\.\d+){0,2}$/.test(version) ? version.split(".").map(Number) : null);

/**
 * 이 앱이 너무 옛것인지. 서버가 공고와 함께 가장 낮은 앱 번호(minApp)를 알려 줄 때만 참이 된다.
 * 옛 앱이 새 모양의 정보를 잘못 저장하는 것을 막는 마지막 장치라, 조금이라도 알 수 없으면 막지 않는다.
 */
export function needsUpdate(notices: unknown, version: string | undefined): boolean {
  const [min, mine] = [isRecord(notices) ? partsOf(notices["minApp"]) : null, partsOf(version)];
  if (!min || !mine) return false;
  for (const at of [0, 1, 2]) {
    const gap = (mine[at] ?? 0) - (min[at] ?? 0);
    if (gap !== 0) return gap < 0;
  }
  return false;
}
