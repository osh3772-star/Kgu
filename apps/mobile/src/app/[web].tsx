import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";

import { openLink } from "~/lib/phone";
import { targetOf } from "~/lib/web-routes";

/** 웹의 주소(/info, /jobs …)로 들어오면 앱의 자리로 데려간다. 주소로 앱을 열거나 웹 화면 안의 코드가 스스로 옮길 때 온다 */
export default function WebAddress() {
  const router = useRouter();
  const { web, "#": hash, ...query } = useLocalSearchParams<{ web: string; "#"?: string }>();
  const search = new URLSearchParams(query as Record<string, string>).toString();
  const href = `/${web}${search ? `?${search}` : ""}${hash ? `#${hash}` : ""}`;
  useEffect(() => {
    const target = targetOf(href);
    if ("url" in target) openLink(target.url);
    router.dismissTo("url" in target ? "/" : { pathname: target.path, params: target.params });
  }, [href, router]);
  return null;
}
