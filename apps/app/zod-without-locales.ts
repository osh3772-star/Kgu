import type { MetroConfig } from "expo/metro-config";

/**
 * zod는 오류 문구를 50개 나라 말로 들고 있고, 이 도구(Metro)는 안 쓰는 것을 빼지 못해 통째로 묶는다(약 300KB).
 * 우리는 오류 문구를 화면에 보여 주지 않으니 그 묶음만 빈 것으로 바꾼다. 웹과 휴대폰 앱이 같이 쓴다.
 */
export function withoutZodLocales(config: MetroConfig): MetroConfig {
  const before = config.resolver?.resolveRequest;
  return {
    ...config,
    resolver: {
      ...config.resolver,
      resolveRequest: (context, name, platform) =>
        name === "../locales/index.js" && /[\\/]zod[\\/]v4[\\/]/.test(context.originModulePath) ? { type: "empty" } : (before ?? context.resolveRequest)(context, name, platform),
    },
  };
}
