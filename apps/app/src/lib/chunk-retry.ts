/**
 * 화면 코드 파일을 받다가 끊기면 조용히 다시 받는다.
 *
 * 화면마다 코드가 따로 나뉘어 있어서, 메뉴를 누른 순간 인터넷이 잠깐 끊기면 파일 하나 때문에
 * "화면을 불러오지 못했어요"가 떴다(2026-12-23 첫 화면의 데모 단추에서 확인). 두 번 더 받아도 안 되면 그 화면이 그대로 뜬다.
 */

type ChunkLoader = ((path: string | readonly string[]) => Promise<void>) & {
  readonly isReady?: (paths: readonly string[]) => boolean;
};

const WAITS_MS: readonly number[] = [400, 1200];
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export function withRetry(load: ChunkLoader, wait: (ms: number) => Promise<void> = pause): ChunkLoader {
  const retrying = async (path: string | readonly string[]): Promise<void> => {
    for (const ms of WAITS_MS) {
      try {
        return await load(path);
      } catch {
        await wait(ms);
      }
    }
    return load(path);
  };
  return load.isReady ? Object.assign(retrying, { isReady: load.isReady }) : retrying;
}

/** Expo가 화면 코드를 받을 때 쓰는 전역 함수를 감싼다. 정적 HTML을 만들 때(브라우저가 아닐 때)는 건드리지 않는다. */
export function installChunkRetry(runtime: Record<string, unknown> = globalThis as unknown as Record<string, unknown>): void {
  if (typeof runtime["document"] === "undefined") return;
  const key = `${typeof runtime["__METRO_GLOBAL_PREFIX__"] === "string" ? runtime["__METRO_GLOBAL_PREFIX__"] : ""}__loadBundleAsync`;
  const load = runtime[key];
  if (typeof load === "function") runtime[key] = withRetry(load as ChunkLoader);
}
