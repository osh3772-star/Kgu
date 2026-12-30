import { clientErrorSchema, type ClientError } from "@kgu/shared";

const MAX_BYTES = 4 * 1024;

/** 학생 화면이 보낸 오류 신고. 형식이 맞으면 돌려주고 아니면 null. 가리기는 로그(log.ts)가 한다 */
export function readClientError(raw: string): ClientError | null {
  if (raw.length > MAX_BYTES) return null;
  try {
    const parsed = clientErrorSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
