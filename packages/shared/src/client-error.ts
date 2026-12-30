import { z } from "zod";

/** 학생 화면이 멈춘 오류 신고(POST /api/client-error). 누구에게 생겼는지는 담지 않는다. 앱과 Workers가 같이 쓴다 */
export const clientErrorSchema = z.object({
  message: z.string().trim().min(1).max(500),
  /** 주소의 앞부분만. ?와 # 뒤에는 로그인 코드가 붙을 수 있다 */
  path: z.string().trim().max(100).regex(/^\/[A-Za-z0-9/_-]*$/),
  /** screen: 화면을 그리다 난 오류 · window: 그 밖의 오류 */
  where: z.enum(["screen", "window"]),
  /** 오류가 난 코드 자리(우리 파일 이름과 줄) */
  at: z.string().trim().max(200).optional(),
});

export type ClientError = z.infer<typeof clientErrorSchema>;
