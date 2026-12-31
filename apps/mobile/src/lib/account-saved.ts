import { parseFileMeta, parseManagerState } from "@/lib/manager-engine.ts";

import type { Link, Parked } from "~/lib/account-engine.ts";
import { NO_JOBS, type FileJobs } from "~/lib/cloud-files.ts";
import { createStore } from "~/lib/store.ts";

/** 계정과 맞추는 데 필요해서 휴대폰에 적어 두는 것들 */

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

const parseJobs = (raw: unknown): FileJobs => (isRecord(raw) ? { up: texts(raw["up"]), gone: texts(raw["gone"]) } : NO_JOBS);

export const jobs = createStore<FileJobs>("account-files-v1", parseJobs);

export const link = createStore<Link | null>("account-link-v1", (raw) =>
  isRecord(raw) && typeof raw["userId"] === "string" && isRecord(raw["base"])
    ? { userId: raw["userId"], base: parseManagerState(raw["base"]), ...(raw["leaving"] === true ? { leaving: true } : {}) }
    : null,
);

export const parked = createStore<Readonly<Record<string, Parked>>>("account-parked-v1", (raw) =>
  Object.fromEntries(
    Object.entries(isRecord(raw) ? raw : {}).flatMap(([userId, item]): [string, Parked][] =>
      isRecord(item) && isRecord(item["base"]) && isRecord(item["mine"])
        ? [[userId, { base: parseManagerState(item["base"]), mine: parseManagerState(item["mine"]), documents: Array.isArray(item["documents"]) ? item["documents"].flatMap((file) => parseFileMeta(file) ?? []) : [], jobs: parseJobs(item["jobs"]) }]]
        : [],
    ),
  ),
);

export type Provider = "kakao" | "google";
/** 지난번에 쓴 로그인 방법. 다른 방법으로 들어오면 다른 계정이 되므로 로그인 화면에 보여 준다 */
export const lastProvider = createStore<Provider | null>("account-provider-v1", (raw) => (raw === "kakao" || raw === "google" ? raw : null));
