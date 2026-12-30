/**
 * 로그인 완료 후 원래 보던 화면으로 안전하게 되돌아가기 위한 내부 경로 저장소.
 * Supabase OAuth Redirect Allowlist(/calendar)를 유지한 채 클라이언트에서 복귀한다.
 * 오픈 리다이렉트를 막기 위해 허용된 내부 경로 목록과 해시 패턴만 통과시킨다.
 */

const RETURN_TO_KEY = "kgu-return-to-v1";

const ALLOWED_RETURN_PATHS: ReadonlySet<string> = new Set([
  "/",
  "/start",
  "/my",
  "/jobs",
  "/timetable",
  "/recommend",
  "/info",
  "/prepare",
  "/vault",
  "/calendar",
]);

const SAFE_HASH_PATTERN = /^#[a-z0-9_-]{1,32}$/i;

export function sanitizeReturnTo(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  const hashIdx = trimmed.indexOf("#");
  const pathPart = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const hashPart = hashIdx >= 0 ? trimmed.slice(hashIdx) : "";
  if (pathPart.includes("?") || !ALLOWED_RETURN_PATHS.has(pathPart)) {
    return null;
  }
  if (hashPart && !SAFE_HASH_PATTERN.test(hashPart)) {
    return null;
  }
  return `${pathPart}${hashPart}`;
}

type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function readSessionStorage(): StorageLike | null {
  const host = globalThis as { readonly sessionStorage?: StorageLike };
  return host.sessionStorage ?? null;
}

export function saveReturnTo(raw: string | null | undefined): void {
  const safe = sanitizeReturnTo(raw);
  const storage = readSessionStorage();
  if (!safe || !storage) return;
  try {
    storage.setItem(RETURN_TO_KEY, safe);
  } catch {
    // sessionStorage 차단 시 기본 복귀 경로 사용
  }
}

export function consumeReturnTo(): string | null {
  const storage = readSessionStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(RETURN_TO_KEY);
    if (!raw) return null;
    storage.removeItem(RETURN_TO_KEY);
    return sanitizeReturnTo(raw);
  } catch {
    return null;
  }
}
