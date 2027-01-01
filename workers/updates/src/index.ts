/**
 * 앱이 켤 때마다 새 버전이 있는지 묻는 곳. Expo 업데이트 규격 1판(https://docs.expo.dev/technical-specs/expo-updates-1/)대로 답한다.
 * 올려 둔 파일은 누구나 받을 수 있는 앱 코드뿐이고, 학생의 정보는 오가지 않는다.
 */
type Env = { readonly FILES: { readonly fetch: (url: string) => Promise<Response> } };

const HEADERS = { "expo-protocol-version": "1", "expo-sfv-version": "0", "cache-control": "private, max-age=0" };
const nothingNew = (): Response => new Response(null, { status: 204, headers: HEADERS });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/manifest") return env.FILES.fetch(request.url);
    const platform = request.headers.get("expo-platform") ?? "";
    const runtime = request.headers.get("expo-runtime-version") ?? "";
    if (!/^(ios|android)$/.test(platform) || !/^\d+\.\d+\.\d+$/.test(runtime)) return new Response("앱이 묻는 주소예요", { status: 400 });

    // 받은 버전이 켜지자마자 꺼지면 앱이 스스로 되돌리고 그 까닭을 여기에 싣는다
    const crash = request.headers.get("expo-fatal-error");
    if (crash) console.error(JSON.stringify({ event: "app_update_crashed", platform, runtime, update: request.headers.get("expo-recent-failed-update-ids"), error: crash.slice(0, 500) }));

    const found = await env.FILES.fetch(`${url.origin}/manifests/${runtime}/${platform}.json`);
    if (!found.ok) return nothingNew();
    const manifest = await found.text();
    const { id } = JSON.parse(manifest) as { readonly id: string };
    if (id === request.headers.get("expo-current-update-id")?.toLowerCase()) return nothingNew();
    return new Response(manifest, { headers: { ...HEADERS, "content-type": "application/expo+json" } });
  },
};
