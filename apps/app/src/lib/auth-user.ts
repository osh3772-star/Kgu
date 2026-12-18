/** Supabase 로그인 사용자 중 앱이 쓰는 부분만. 이메일 같은 나머지는 일부러 읽지 않는다. */
export type AuthUserLike = {
  readonly app_metadata?: { readonly provider?: unknown } | null;
  readonly user_metadata?: Record<string, unknown> | null;
};

export type SessionUser = {
  readonly provider: "google" | "kakao" | "demo";
  readonly name: string;
  readonly label: string;
};

const PROVIDER_LABELS = { google: "Google", kakao: "카카오" } as const;

function pickName(metadata: Record<string, unknown> | null | undefined): string {
  for (const key of ["name", "nickname", "preferred_username", "full_name"]) {
    const value = metadata?.[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
  }
  return "";
}

/** Supabase 사용자를 앱 사용자로 바꾼다. 구글·카카오가 아니면 null. */
export function toSessionUser(user: AuthUserLike): SessionUser | null {
  const provider = user.app_metadata?.provider;
  if (provider !== "google" && provider !== "kakao") {
    return null;
  }
  const name = pickName(user.user_metadata) || "경기대 재학생";
  return {
    provider,
    name,
    label: `${PROVIDER_LABELS[provider]} 계정(${name})`,
  };
}

/** 로그인이 끝나면 돌아올 주소. 항상 캘린더 화면이다. */
export function buildAuthRedirectUrl(origin: string): string {
  return `${origin.replace(/\/$/, "")}/calendar`;
}
