import { spawnSync } from "node:child_process";
import { join } from "node:path";

import { BASE } from "../e2e/fake-server.mts";

/** 화면 시험용 빌드(dist-e2e). 계정 저장소와 API 주소를 시험 서버로 돌린 것이라 배포하면 안 된다. */
const app = join(import.meta.dirname, "..");
const result = spawnSync("pnpm exec expo export --platform web --output-dir dist-e2e", {
  cwd: app,
  shell: true,
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, EXPO_PUBLIC_SUPABASE_URL: BASE, EXPO_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_e2e", EXPO_PUBLIC_API_URL: BASE, EXPO_PUBLIC_KOSAF_URL: `${BASE}/api/kosaf` },
});
process.exit(result.status ?? 1);
