import { spawnSync } from "node:child_process";
import { join } from "node:path";

/**
 * 앱의 PC 미리보기(dist-preview). 화면 시험이 이것을 눌러 본다.
 * 계정과 API 주소를 시험 서버(e2e/account.e2e.mts가 띄운다)로 돌린 것이라, 휴대폰에 넣거나 배포하면 안 된다.
 */
const FAKE = "http://127.0.0.1:8124";
const result = spawnSync("pnpm exec expo export --platform web --output-dir dist-preview", {
  cwd: join(import.meta.dirname, ".."),
  shell: true,
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, EXPO_PUBLIC_SUPABASE_URL: FAKE, EXPO_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_e2e", EXPO_PUBLIC_API_URL: FAKE },
});
process.exit(result.status ?? 1);
