import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { KGU_SCHOOL_SCHOLARSHIPS } from "./kgu-school-scholarships.ts";
import { buildScholarshipReview } from "./scholarship-review.ts";

/** 경기대 교내장학금 자료로 docs/kgu-scholarships-review.md를 다시 만든다. */
const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../docs/kgu-scholarships-review.md");
fs.writeFileSync(target, buildScholarshipReview(KGU_SCHOOL_SCHOLARSHIPS), "utf8");
console.log(`썼습니다: ${target}`);
