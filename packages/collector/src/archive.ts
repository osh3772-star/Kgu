import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { z } from "zod";

import type { SavedPage } from "./page.ts";

/**
 * 읽은 원문을 두는 곳. 학교 글이 그대로 들어 있어 저장소 밖에 둔다.
 * 어떤 값이든 여기 있는 원문으로 되짚을 수 있어야 한다.
 */
export const defaultArchiveRoot = (): string => process.env["SCHOOL_ARCHIVE_DIR"] ?? join(homedir(), "ego", "school-archive");

const link = z.object({ text: z.string(), url: z.string() });
const savedPageSchema = z.object({
  url: z.string(),
  finalUrl: z.string(),
  title: z.string(),
  savedAt: z.string(),
  via: z.enum(["fetch", "browser", "lmx", "law"]),
  modifiedOn: z.string().nullable(),
  lines: z.array(z.string()),
  links: z.array(link),
  images: z.array(z.string()),
  files: z.array(link),
});

export const fileNameOf = (url: string): string => `${createHash("sha256").update(url).digest("hex").slice(0, 20)}.json`;

export type Archive = {
  readonly folder: string;
  readonly page: (url: string) => SavedPage | null;
  readonly pages: () => SavedPage[];
  readonly save: (page: SavedPage) => void;
  readonly saveImage: (url: string, body: Uint8Array, type: string) => string;
  readonly read: <T>(name: string, schema: z.ZodType<T>) => T | null;
  readonly write: (name: string, value: unknown) => void;
};

/** 쓰다가 꺼져도 반쪽짜리 파일이 남지 않게 다 쓴 뒤에 이름을 바꾼다 */
function writeWhole(path: string, data: string | Uint8Array): void {
  const part = `${path}.${process.pid}.part`;
  writeFileSync(part, data);
  renameSync(part, path);
}

export function openArchive(school: string, root: string = defaultArchiveRoot()): Archive {
  if (!/^[가-힣A-Za-z0-9 ()·-]{2,60}$/.test(school)) throw new Error(`학교 이름이 이상합니다: ${school}`);
  const folder = join(root, school);
  const pagesDir = join(folder, "pages");
  const imagesDir = join(folder, "images");
  mkdirSync(pagesDir, { recursive: true });
  const known = new Map<string, SavedPage>();
  const load = (name: string): SavedPage | null => {
    const path = join(pagesDir, name);
    if (!existsSync(path)) return null;
    const parsed = savedPageSchema.safeParse(JSON.parse(readFileSync(path, "utf8")));
    return parsed.success ? parsed.data : null;
  };
  return {
    folder,
    page: (url) => {
      const page = known.get(url) ?? load(fileNameOf(url));
      if (page) known.set(url, page);
      return page;
    },
    pages: () => {
      for (const name of readdirSync(pagesDir)) {
        if (!name.endsWith(".json")) continue;
        const page = [...known.keys()].some((url) => fileNameOf(url) === name) ? null : load(name);
        if (page) known.set(page.url, page);
      }
      return [...known.values()];
    },
    save: (page) => {
      known.set(page.url, page);
      writeWhole(join(pagesDir, fileNameOf(page.url)), JSON.stringify(page));
    },
    saveImage: (url, body, type) => {
      mkdirSync(imagesDir, { recursive: true });
      const ending = /png/i.test(type) ? "png" : /gif/i.test(type) ? "gif" : /webp/i.test(type) ? "webp" : "jpg";
      const name = fileNameOf(url).replace(/json$/, ending);
      writeWhole(join(imagesDir, name), body);
      return name;
    },
    read: (name, schema) => {
      const path = join(folder, name);
      if (!existsSync(path)) return null;
      const parsed = schema.safeParse(JSON.parse(readFileSync(path, "utf8")));
      return parsed.success ? parsed.data : null;
    },
    write: (name, value) => writeWhole(join(folder, name), JSON.stringify(value, null, 1)),
  };
}
