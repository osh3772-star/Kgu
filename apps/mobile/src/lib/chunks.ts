/** 글자를 넣고 빼는 저장소. 로그인 라이브러리가 이 모양을 쓴다 */
export type TextStorage = {
  readonly getItem: (key: string) => Promise<string | null>;
  readonly setItem: (key: string, value: string) => Promise<void>;
  readonly removeItem: (key: string) => Promise<void>;
};

/** 보안 저장소는 한 칸에 2,048바이트까지만 확실히 받는다 */
const PIECE_BYTES = 1800;

/** 한글 같은 글자를 JSON의 \u 표기로 바꿔 한 글자가 한 바이트가 되게 한다. 담는 글은 늘 JSON이라 뜻은 그대로다 */
const toAscii = (json: string): string => json.replace(/[^\x20-\x7e]/g, (letter) => `\\u${letter.charCodeAt(0).toString(16).padStart(4, "0")}`);

/**
 * 긴 글을 여러 칸에 나눠 담는다. 머리 칸("몇 번째로 담은 것:몇 조각")은 조각을 다 쓴 뒤에 바꾼다.
 * 쓰는 도중에 앱이 꺼져도 앞의 것이 그대로 읽힌다.
 */
export function inPieces(raw: TextStorage): TextStorage {
  const head = (key: string): string => key.replace(/[^\w.-]/g, "_");
  const piece = (key: string, round: number, at: number): string => `${head(key)}.${round}.${at}`;
  const readHead = async (key: string): Promise<{ readonly round: number; readonly count: number } | null> => {
    const found = /^(\d+):(\d+)$/.exec((await raw.getItem(head(key))) ?? "");
    return found ? { round: Number(found[1]), count: Number(found[2]) } : null;
  };
  const drop = async (key: string, { round, count }: { readonly round: number; readonly count: number }): Promise<void> => {
    for (let at = 0; at < count; at += 1) await raw.removeItem(piece(key, round, at));
  };
  return {
    getItem: async (key) => {
      const now = await readHead(key);
      if (!now) return null;
      const pieces = await Promise.all(Array.from({ length: now.count }, (_, at) => raw.getItem(piece(key, now.round, at))));
      return pieces.some((text) => text === null) ? null : pieces.join("");
    },
    setItem: async (key, value) => {
      const before = await readHead(key);
      const round = ((before?.round ?? 0) + 1) % 1000;
      const text = toAscii(value);
      const count = Math.ceil(text.length / PIECE_BYTES);
      for (let at = 0; at < count; at += 1) await raw.setItem(piece(key, round, at), text.slice(at * PIECE_BYTES, (at + 1) * PIECE_BYTES));
      await raw.setItem(head(key), `${round}:${count}`);
      if (before) await drop(key, before);
    },
    removeItem: async (key) => {
      const now = await readHead(key);
      await raw.removeItem(head(key));
      if (now) await drop(key, now);
    },
  };
}
