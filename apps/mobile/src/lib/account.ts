import { deleteMyAccount, type DeleteMyAccountResult } from "@/lib/account-api";
import { toSessionUser, type AuthUserLike } from "@/lib/auth-user";
import * as Linking from "expo-linking";
import * as Network from "expo-network";
import { openAuthSessionAsync } from "expo-web-browser";
import { AppState } from "react-native";

import { createEngine } from "~/lib/account-engine";
import { accountRemote } from "~/lib/account-remote";
import { jobs, lastProvider, link, parked, type Provider } from "~/lib/account-saved";
import { API } from "~/lib/api";
import { phoneFiles } from "~/lib/documents";
import { sessionStorage } from "~/lib/session-storage";
import { createReturn, isReturn, signInWith, type SignInResult } from "~/lib/sign-in";
import { createSignal, useStore } from "~/lib/store";
import { SESSION_KEY, supabase } from "~/lib/supabase";
import { documents, manager } from "~/state";

/** 로그인 상태. 로그인하지 않아도 앱은 그대로 쓸 수 있고, 그때 정보는 이 휴대폰에만 있다 */
export type Account =
  | { readonly status: "out" }
  | {
      readonly status: "in";
      readonly userId: string;
      /** "카카오 계정(이름)" */
      readonly label: string;
      /** saved: 계정에 다 저장함 · waiting: 곧 저장함 · offline: 저장하지 못해 휴대폰에 두고 다시 해 봄 */
      readonly saving: "saved" | "waiting" | "offline";
    };
export const account = createSignal<Account>({ status: "out" });
/** 저장돼 있던 로그인을 다 읽었는지. 그 전의 "out"은 아직 모른다는 뜻이다 */
export const accountReady = createSignal(supabase === null);

/** 앱으로 돌아올 때 계정을 다시 보는 간격 */
const PULL_GAP_MS = 15_000;
/** 로그아웃하기 전에 저장을 기다려 주는 시간 */
const LEAVE_WAIT_MS = 8_000;

type User = AuthUserLike & { readonly id: string };

/** 로그인할 수 있게 묶인 앱인지(주소와 공개 키가 들어 있는지) */
export const canSignIn = supabase !== null;

/** 로그인할 수 없게 묶인 앱에서는 계정을 여는 일이 없다 */
const remoteOf = supabase
  ? accountRemote(supabase)
  : (): never => {
      throw new Error("로그인할 수 없는 앱이에요");
    };

const engine = createEngine({
  manager,
  documents,
  jobs,
  link,
  parked,
  phone: phoneFiles,
  remoteOf,
  onSaving: (saving) => account.set((now) => (now.status === "in" && now.saving !== saving ? { ...now, saving } : now)),
});

/** 로그인한 사람이 바뀌었을 때만 계정을 새로 연다 */
function apply(user: User | null): void {
  if (stopped) return;
  accountReady.set(() => true);
  const now = account.get();
  if ((now.status === "in" ? now.userId : null) === (user?.id ?? null)) return;
  if (!user) {
    engine.close();
    account.set(() => ({ status: "out" }));
    return;
  }
  const session = toSessionUser(user);
  if (session?.provider === "kakao" || session?.provider === "google") {
    const { provider } = session;
    lastProvider.set(() => provider);
  }
  account.set(() => ({ status: "in", userId: user.id, label: session?.label ?? "내 계정", saving: "waiting" }));
  void engine.open(user.id);
}

/** 저장돼 있는 로그인. 인터넷 없이 켜면 라이브러리는 "로그인 안 됨"이라고 알리지만 로그인이 풀린 것은 아니다 */
async function storedUser(): Promise<User | null> {
  try {
    const { user } = JSON.parse((await sessionStorage.getItem(SESSION_KEY)) ?? "null") as { user?: User };
    return typeof user?.id === "string" ? user : null;
  } catch {
    return null;
  }
}

const finishReturn = supabase ? createReturn(supabase) : async (): Promise<SignInResult> => "failed";
let started = false;
let stopped = false;

/** 이 앱이 너무 옛것이라는 답이 왔다. 켜져 있는 동안 계정에 더 저장하지 않는다. 고친 것은 휴대폰에 남아 업데이트한 뒤 올라간다 */
export function stopAccount(): void {
  stopped = true;
  engine.close();
}

/** 앱을 켤 때 한 번 부른다. 여러 번 불러도 된다 */
export function startAccount(): void {
  if (!supabase || started) return;
  started = true;
  supabase.auth.onAuthStateChange((event, session) => {
    // 이 안에서 바로 계정에 물으면 로그인 라이브러리가 서로 기다리며 멈춘다
    setTimeout(() => void (session || event === "SIGNED_OUT" ? Promise.resolve(session?.user ?? null) : storedUser()).then(apply), 0);
  });

  // 로그인하는 사이 휴대폰이 앱을 껐으면, 돌아온 주소로 앱이 새로 켜진다
  void Linking.getInitialURL().then((url) => (url && isReturn(url) ? finishReturn(url) : undefined), () => undefined);
  Linking.addEventListener("url", ({ url }) => void (isReturn(url) ? finishReturn(url) : undefined));

  let lastPull = Date.now();
  AppState.addEventListener("change", (status) => {
    if (status === "background") void engine.flush();
    if (status !== "active" || Date.now() - lastPull < PULL_GAP_MS) return;
    lastPull = Date.now();
    void engine.refresh();
  });
  Network.addNetworkStateListener(({ isInternetReachable }) => {
    const now = account.get();
    if (isInternetReachable !== false && now.status === "in" && now.saving === "offline") void engine.refresh();
  });
}

/** 우리 API를 부를 때 쓰는 접속 토큰. 로그인하지 않았으면 빈 글 */
export async function readAccessToken(): Promise<string> {
  return (await supabase?.auth.getSession())?.data.session?.access_token ?? "";
}

/** 계정 것을 가져오고 내 수정을 올린다. 다 맞췄으면 true. 로그인 전이면 맞출 것이 없으므로 true */
export async function syncNow(): Promise<boolean> {
  return account.get().status === "out" ? true : engine.refresh();
}

export async function signIn(provider: Provider): Promise<SignInResult | "offline"> {
  if (!supabase) return "failed";
  if ((await Network.getNetworkStateAsync().catch(() => null))?.isInternetReachable === false) return "offline";
  return signInWith(supabase, provider, Linking.createURL("auth"), openAuthSessionAsync, finishReturn).catch((): SignInResult => "failed");
}

/** 휴대폰의 열쇠는 바로 지워진다. 서버에서도 못 쓰게 하는 요청은 느릴 수 있어 기다리지 않는다 */
function leave(): void {
  engine.erase();
  account.set(() => ({ status: "out" }));
  void supabase?.auth.signOut({ scope: "local" }).catch(() => undefined);
}

/**
 * 다 저장한 뒤 이 휴대폰에서 내 정보와 서류를 지우고 나간다.
 * 저장하지 못한 것이 있으면 아무것도 지우지 않고 unsaved를 준다. 학생이 그래도 나가겠다고 하면 anyway로 다시 부른다.
 */
export async function signOut(anyway = false): Promise<"done" | "unsaved"> {
  if (!anyway) {
    await Promise.race([engine.refresh(), new Promise((done) => setTimeout(done, LEAVE_WAIT_MS))]);
    if (engine.unsaved()) return "unsaved";
  }
  leave();
  return "done";
}

/** 회원 탈퇴. 서버의 것을 모두 지운 다음 이 휴대폰에서도 지운다 */
export async function deleteAccount(): Promise<DeleteMyAccountResult> {
  const result = await deleteMyAccount(API, await readAccessToken());
  if (result.ok) {
    leave();
    lastProvider.set(() => null);
  }
  return result;
}

/** 서류가 어디에 있는지. waiting은 아직 계정에 올리지 못한 서류의 id, full은 계정 서류함에 자리가 없는지 */
export function useFilePlace(): { readonly place: "phone" | "account"; readonly waiting: readonly string[]; readonly full: boolean } {
  const now = useStore(account);
  const { up } = useStore(jobs);
  if (now.status === "out") return { place: "phone", waiting: [], full: false };
  return { place: "account", waiting: up, full: now.saving === "saved" && up.length > 0 };
}

/** 로그인이 풀렸는데 이 휴대폰에 그 사람의 정보가 남아 있는지. 다시 로그인하면 이어서 저장한다 */
export function useSignedOutByItself(): boolean {
  return useStore(account).status === "out" && useStore(link) !== null;
}
