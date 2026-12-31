import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";

import { say } from "~/components/toast";
import { Press, Txt } from "~/components/ui";
import { account, canSignIn, signIn, startAccount, useSignedOutByItself } from "~/lib/account";
import { lastProvider, type Provider } from "~/lib/account-saved";
import { useOpen } from "~/lib/open";
import { useStore } from "~/lib/store";
import { DEVICE } from "~/size";
import { c, sheet } from "~/theme";

/** 카카오와 구글의 로그인 단추 규칙(색·심볼·글)을 그대로 따른다 */
const WAYS: readonly { readonly provider: Provider; readonly label: string; readonly mark: number; readonly back: string; readonly ink: string; readonly line: string }[] = [
  { provider: "kakao", label: "카카오 로그인", mark: require("../../assets/kakao.svg"), back: "#FEE500", ink: "rgba(0, 0, 0, 0.85)", line: "#FEE500" },
  { provider: "google", label: "Google 계정으로 로그인", mark: require("../../assets/google.svg"), back: "#FFFFFF", ink: "#1F1F1F", line: "#747775" },
];

const PROBLEM = {
  failed: "로그인을 마치지 못했어요. 잠시 뒤 다시 해 주세요",
  offline: "인터넷이 연결되지 않았어요. 연결한 뒤 다시 눌러 주세요",
} as const;

/** 로그인. 하지 않아도 앱을 다 쓸 수 있으므로, 왜 하는지와 무엇이 저장되는지만 짧게 말한다 */
export default function LoginSheet() {
  const router = useRouter();
  const open = useOpen();
  const { status } = useStore(account);
  const last = useStore(lastProvider);
  const again = useSignedOutByItself();
  const [busy, setBusy] = useState<Provider | null>(null);
  const [problem, setProblem] = useState<keyof typeof PROBLEM | null>(null);
  useEffect(startAccount, []);

  // 안드로이드는 앱으로 돌아온 뒤에야 로그인이 끝나기도 한다. 단추의 답 대신 로그인 상태를 보고 닫는다
  useEffect(() => {
    if (status !== "in") return;
    if (router.canGoBack()) router.back();
    else router.replace("/");
    say("로그인했어요. 웹에 넣은 정보와 이어 드려요");
  }, [router, status]);

  const start = async (provider: Provider): Promise<void> => {
    setBusy(provider);
    setProblem(null);
    const result = await signIn(provider);
    setBusy(null);
    if (result === "failed" || result === "offline") setProblem(result);
  };

  return (
    <ScrollView style={{ backgroundColor: c.paper }} contentContainerStyle={[sheet, { maxWidth: 480, paddingHorizontal: 24, gap: 12 }]}>
      <Image source={require("../../public/zip/login.webp")} contentFit="contain" style={{ alignSelf: "center", width: 132, height: 132 }} />
      <Txt size="xl" title style={{ textAlign: "center" }}>
        {again ? "다시 로그인해 주세요" : "웹과 앱을 이어요"}
      </Txt>
      <Txt color={c.muted} style={{ textAlign: "center", marginBottom: 8 }}>
        {again ? `로그인이 풀렸어요. 정보는 이 ${DEVICE}에 그대로 있고, 로그인하면 이어서 저장해요` : "어디서 넣든 내 정보와 일정, 서류가 양쪽에 똑같이 있어요"}
      </Txt>
      {canSignIn ? (
        WAYS.map(({ provider, label, mark, back, ink, line }) => (
          <Press key={provider} label={label} disabled={busy !== null} onPress={() => void start(provider)} style={{ minHeight: 54, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: line, backgroundColor: back }}>
            <Image source={mark} contentFit="contain" style={{ width: 20, height: 20 }} />
            <Txt size="l" bold color={ink}>
              {busy === provider ? "여는 중이에요" : label}
            </Txt>
          </Press>
        ))
      ) : (
        <Txt bold style={{ textAlign: "center" }}>
          로그인은 준비 중이에요
        </Txt>
      )}
      {last && canSignIn ? (
        <Txt size="s" bold color={c.accentInk} style={{ textAlign: "center" }}>
          지난번에는 {last === "kakao" ? "카카오" : "구글"}로 로그인했어요
        </Txt>
      ) : null}
      {problem ? (
        <Txt accessibilityLiveRegion="polite" bold color={c.no} style={{ textAlign: "center" }}>
          {PROBLEM[problem]}
        </Txt>
      ) : null}
      <Txt size="s" color={c.muted} style={{ textAlign: "center", marginTop: 6 }}>
        로그인하면 카카오·구글이 주는 이름과 메일 주소, 서류함의 파일까지 내 계정에 저장해요. 학교 포털 비밀번호와 주민번호는 받지 않아요
      </Txt>
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 6 }}>
        {[
          { label: "개인정보처리방침", href: "/privacy" },
          { label: "이용약관", href: "/terms" },
        ].map(({ label, href }) => (
          <Press key={href} onPress={() => open(href)} style={{ padding: 10 }}>
            <Txt size="s" bold color={c.primary} style={{ textDecorationLine: "underline" }}>
              {label}
            </Txt>
          </Press>
        ))}
      </View>
    </ScrollView>
  );
}
