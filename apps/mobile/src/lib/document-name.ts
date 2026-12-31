import { categoryForDocName, DOC_SUGGESTIONS } from "@/lib/manager-engine.ts";

/** 아이폰과 맥은 한글을 자모로 풀어 적은 파일 이름을 준다. 합쳐서 견줘야 같은 글로 보인다 */
const plain = (text: string): string => text.normalize("NFC").replace(/\s+/g, "").toLowerCase();
/** 긴 이름부터 본다. 짧은 이름이 긴 이름 안에 들어 있을 수 있다 */
const NAMES = Object.values(DOC_SUGGESTIONS).flat().filter((name) => name !== "기타 서류").sort((a, b) => b.length - a.length);

/** 파일 이름으로 무슨 서류인지 정한다. "주민등록등본_2026.pdf"는 주민등록등본이다. 모르면 비워 둔다 */
export function guessDocument(fileName: string): { readonly docType: string; readonly cat: string } {
  const docType = NAMES.find((name) => plain(fileName).includes(plain(name))) ?? "";
  return { docType, cat: categoryForDocName(docType || fileName.normalize("NFC").replace(/\.\w{1,5}$/, "")) };
}
