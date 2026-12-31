/** 공고와 오류 신고를 받는 우리 서버 */
export const API = (process.env.EXPO_PUBLIC_API_URL ?? "https://kgu-api.team03click.workers.dev").replace(/\/+$/, "");
