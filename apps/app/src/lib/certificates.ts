import { miraeJobkkiCertificates } from "@kgu/scholarship-data/certificates";

/**
 * 서류함의 자격증을 미래잡끼 유형Ⅰ 자격증 목록표(등급 A·B·C)에 맞춰 본다.
 * 목록표 글자 그대로 비교하되, 띄어쓰기·대소문자 차이는 무시한다.
 */

export type CertificateMatch = {
  readonly name: string;
  readonly grade: "A" | "B" | "C";
  readonly category: string;
  readonly amount: number;
  /** 목록표 글자가 흐리거나 오타로 보여 원문 확인이 필요한 칸 */
  readonly needsCheck: boolean;
};

const normalize = (value: string): string => value.replace(/\s+/g, "").toLowerCase();

const BY_NAME = new Map<string, CertificateMatch>(
  miraeJobkkiCertificates.entries.map((entry) => [
    normalize(entry.name),
    {
      name: entry.name,
      grade: entry.grade,
      category: entry.category,
      amount: miraeJobkkiCertificates.amount_krw[entry.grade],
      needsCheck: entry.needs_check,
    },
  ]),
);

/** datalist 추천용 자격증 이름(목록표 순서) */
export const CERTIFICATE_NAMES: readonly string[] = miraeJobkkiCertificates.entries.map(
  (entry) => entry.name,
);

export const CERTIFICATE_SOURCE_URL = miraeJobkkiCertificates.source.url;

export function findCertificate(name: string): CertificateMatch | null {
  const key = normalize(name);
  return key ? (BY_NAME.get(key) ?? null) : null;
}
