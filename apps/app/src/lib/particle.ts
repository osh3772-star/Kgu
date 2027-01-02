/**
 * 이름 뒤에 붙는 조사. 알림에 "장학금을(를)"처럼 두 가지를 다 적지 않게 한다.
 */

/** 숫자로 끝날 때 읽는 소리(영·일·이…)에 받침이 있는 것. "유형Ⅰ"은 "유형 일"로 읽는다 */
const DIGITS_WITH_FINAL = "013678ⅠⅢ";
/** 한 글자씩 읽는 짧은 영어 약자가 엘, 엠, 엔, 알로 끝나는 것(FRM은) */
const LETTERS_WITH_FINAL = /(?:^|[^A-Za-z])[A-Z]{0,4}[LMNR]$/;

/** 받침에 맞춰 을/를을 고른다. 괄호·따옴표는 건너뛰고, 한글이나 숫자로 끝나지 않으면 "를" */
export function objectParticle(word: string): "을" | "를" {
  const last = word.match(/[\p{L}\p{N}](?=[^\p{L}\p{N}]*$)/u)?.[0] ?? "";
  if ((DIGITS_WITH_FINAL.includes(last) && last !== "") || LETTERS_WITH_FINAL.test(word)) return "을";
  const code = last.charCodeAt(0) - 0xac00;
  return code >= 0 && code < 11_172 && code % 28 !== 0 ? "을" : "를";
}

/** "국가장학금" → "국가장학금을" */
export function withObject(word: string): string {
  return `${word}${objectParticle(word)}`;
}

/** "국가장학금" → "국가장학금은", "수강정정" → "수강정정은", "전과" → "전과는" */
export function withTopic(word: string): string {
  return `${word}${objectParticle(word) === "을" ? "은" : "는"}`;
}
