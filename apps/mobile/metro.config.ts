import { getDefaultConfig } from "expo/metro-config";

import { withoutZodLocales } from "../app/zod-without-locales.ts";

/**
 * 앱 안에 넣은 웹 화면은 서버 주소를 실행할 때가 아니라 묶을 때 읽는다. 비어 있으면 공고·시간표 읽기·문의가 말없이 꺼진 채 나간다.
 * 따로 주지 않으면 앱 화면과 같은 운영 주소를 쓴다(src/lib/api.ts).
 */
process.env["EXPO_PUBLIC_API_URL"] ??= "https://kgu-api.team03click.workers.dev";
process.env["EXPO_PUBLIC_KOSAF_URL"] ??= `${process.env["EXPO_PUBLIC_API_URL"]}/api/kosaf`;

export default withoutZodLocales(getDefaultConfig(import.meta.dirname));
