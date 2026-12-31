/**
 * 웹 알림 하나를 암호화해 브라우저 회사의 알림 서버로 보낸다(RFC 8291 · 8188 · 8292).
 * 알림 서버(구글·애플·모질라·마이크로소프트)는 내용을 읽지 못하고 전달만 한다.
 * 라이브러리(web-push)는 Node 전용 기능을 써서 Workers에서 그대로 돌지 않고, 필요한 것은 표준 WebCrypto로 충분하다.
 */

export type PushTarget = { readonly endpoint: string; readonly p256dh: string; readonly auth: string };
export type PushKeys = { readonly publicKey: string; readonly privateKey: string };
/** gone: 알림을 껐거나 브라우저를 지워 다시 보낼 수 없는 기기 */
/** refused: 알림 서버가 받지 않겠다고 했다. 다시 보내도 같으니 오늘은 그만두고, 우리 열쇠 탓일 수 있어 기기는 지우지 않는다 */
export type PushResult = "sent" | "gone" | "refused" | "failed";

const TIMEOUT_MS = 8_000;
/** 기기가 꺼져 있으면 이만큼 맡아 둔다. 마감 알림은 하루가 지나면 틀린 말이 된다 */
const TTL_SEC = 12 * 3600;
const TOKEN_SEC = 12 * 3600;
const RECORD_SIZE = 4096;
/** 학생 화면이 적어 보내는 주소라, 알림 서버가 아닌 곳으로는 보내지 않는다 */
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)?push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;

const text = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

export function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function fromBase64Url(value: string): Bytes {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
}

function join(...parts: readonly Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function isPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:" && url.port === "" && PUSH_HOSTS.test(url.hostname);
  } catch {
    return false;
  }
}

/** 공개 열쇠(앞의 0x04를 뗀 X·Y 32바이트씩)를 JWK로 */
function publicJwk(raw: Uint8Array): JsonWebKey {
  return { kty: "EC", crv: "P-256", x: toBase64Url(raw.subarray(1, 33)), y: toBase64Url(raw.subarray(33, 65)) };
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

/** 한 기기만 풀 수 있게 잠근다. once는 시험에서 공식 예시 값을 넣을 때만 쓴다 */
export async function encryptPush(
  target: PushTarget,
  message: string,
  once?: { readonly salt: Bytes; readonly keys: CryptoKeyPair },
): Promise<Bytes> {
  const salt = once?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const keys = once?.keys ?? ((await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair);
  const theirs = fromBase64Url(target.p256dh);
  const ours = new Uint8Array((await crypto.subtle.exportKey("raw", keys.publicKey)) as ArrayBuffer);
  const theirKey = await crypto.subtle.importKey("jwk", publicJwk(theirs), { name: "ECDH", namedCurve: "P-256" }, false, []);
  // workers-types는 이 칸을 $public으로 적지만 실제 이름은 표준대로 public이다
  const algorithm = { name: "ECDH", public: theirKey } as unknown as SubtleCryptoDeriveKeyAlgorithm;
  const shared = new Uint8Array(await crypto.subtle.deriveBits(algorithm, keys.privateKey, 256));
  const secret = await hkdf(fromBase64Url(target.auth), shared, join(text.encode("WebPush: info\0"), theirs, ours), 32);
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, secret, text.encode("Content-Encoding: aes128gcm\0"), 16), "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, secret, text.encode("Content-Encoding: nonce\0"), 12);
  // 끝의 0x02는 "마지막 조각"이라는 표시다
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, join(text.encode(message), Uint8Array.of(2))));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, RECORD_SIZE);
  return join(salt, size, Uint8Array.of(ours.length), ours, sealed);
}

/** 우리 서버가 보냈다는 서명(VAPID). 알림 서버마다 하나면 되고 열두 시간 동안 다시 쓴다 */
export async function signPush(origin: string, keys: PushKeys, contact: string, nowMs: number): Promise<string> {
  const jwk = { ...publicJwk(fromBase64Url(keys.publicKey)), d: keys.privateKey };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const part = (value: object): string => toBase64Url(text.encode(JSON.stringify(value)));
  const body = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: origin, exp: Math.floor(nowMs / 1000) + TOKEN_SEC, sub: contact })}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, text.encode(body));
  return `vapid t=${body}.${toBase64Url(new Uint8Array(signature))}, k=${keys.publicKey}`;
}

/** 여러 기기에 보내는 함수를 만든다. 서명은 알림 서버마다 한 번만 한다 */
export function pushSender(keys: PushKeys, contact: string, fetchFn: typeof fetch, nowMs: number): (target: PushTarget, message: string) => Promise<PushResult> {
  const signatures = new Map<string, Promise<string>>();
  return async (target, message) => {
    if (!isPushEndpoint(target.endpoint)) return "gone";
    // 열쇠가 망가진 기기에는 영영 보낼 수 없다. 남겨 두면 다른 사람 차례를 막는다
    const body = await encryptPush(target, message).catch(() => null);
    if (!body) return "gone";
    try {
      const { origin } = new URL(target.endpoint);
      const signature = signatures.get(origin) ?? signPush(origin, keys, contact, nowMs);
      signatures.set(origin, signature);
      const response = await fetchFn(target.endpoint, {
        method: "POST",
        headers: {
          authorization: await signature,
          "content-encoding": "aes128gcm",
          "content-type": "application/octet-stream",
          ttl: String(TTL_SEC),
          urgency: "normal",
        },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return "sent";
      if (response.status === 404 || response.status === 410) return "gone";
      return response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429 ? "refused" : "failed";
    } catch {
      return "failed";
    }
  };
}
