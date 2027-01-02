/** 글자 깨짐을 막는다. 옛 학교 사이트에는 EUC-KR이 아직 있다 */
const KOREAN = /euc-?kr|ks_?c|cp949|ms949|x-windows-949/i;

export function decodeBytes(bytes: Uint8Array, contentType: string): string {
  const utf8 = new TextDecoder().decode(bytes);
  const declared = `${contentType} ${/<meta\b[^>]*charset\s*=\s*["']?\s*([\w-]+)/i.exec(utf8.slice(0, 5000))?.[1] ?? ""}`;
  if (KOREAN.test(declared)) return new TextDecoder("euc-kr").decode(bytes);
  // 이름표가 없거나 틀렸는데 UTF-8로 읽으면 깨지는 글
  const broken = (text: string): number => (text.match(/\uFFFD/g) ?? []).length;
  if (broken(utf8) > 20) {
    const korean = new TextDecoder("euc-kr").decode(bytes);
    if (broken(korean) < broken(utf8) / 4) return korean;
  }
  return utf8;
}
