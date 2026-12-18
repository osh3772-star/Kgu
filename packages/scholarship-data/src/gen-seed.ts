import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildSeedSql } from "./seed.ts";

/** packages/scholarship-data 데이터로 supabase/seed.sql을 다시 만든다. */
const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../supabase/seed.sql");
fs.writeFileSync(target, buildSeedSql(), "utf8");
console.log(`썼습니다: ${target}`);
