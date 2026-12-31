import { withMajor, type ManagerProfile } from "@/lib/manager-engine";
import { applyProfilePatch } from "@/lib/profile-rules";
import { searchKguDepartments } from "@kgu/scholarship-data/departments";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { ScrollView, TextInput, View } from "react-native";
import Animated, { FadeInRight } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Icon, Press, Txt } from "~/components/ui";
import { cardsOf } from "~/lib/cards";
import { allowAlarms } from "~/lib/notify";
import { buzz } from "~/lib/phone";
import { useOverview } from "~/overview";
import { manager, settings } from "~/state";
import { c, card, sheet } from "~/theme";

const STEPS = [
  { title: "전공이 뭐예요?", why: "학과마다 받을 수 있는 장학금이 달라요" },
  { title: "몇 학년이에요?", why: "학년이 정해진 장학금이 있어요" },
  { title: "지난 학기 평점은요?", why: "4.5 만점으로 적으면 성적 기준을 대신 맞춰 봐요" },
  { title: "소득구간을 알아요?", why: "국가장학금 금액이 정해져요. 몰라도 괜찮아요" },
] as const;

const YEARS = [1, 2, 3, 4].map((year) => ({ label: `${year}학년`, patch: { year: String(year) } }));
/** 기초·차상위와 1~10구간. 묶어서 물으면 어림한 값이 진짜 정보로 저장된다 */
const BANDS = Array.from({ length: 11 }, (_, band) => ({ label: band === 0 ? "기초·차상위" : `${band}구간`, patch: { bracket: String(band) } }));

function Choice({ label, onPress }: { readonly label: string; readonly onPress: () => void }) {
  return (
    <Press onPress={onPress} style={[card, { minHeight: 58, justifyContent: "center", borderRadius: 18 }]}>
      <Txt size="l" bold>
        {label}
      </Txt>
    </Press>
  );
}

const inputStyle = { height: 58, paddingHorizontal: 18, borderRadius: 18, borderWidth: 2, borderColor: c.primary, backgroundColor: c.surface, fontSize: 18, fontWeight: "700", color: c.ink } as const;

/** "385"나 "3,85"로 적어도 알아듣는다 */
function gpaOf(text: string): number | null {
  const digits = text.replace(",", ".").trim();
  const value = /^[0-4]\d{1,2}$/.test(digits) ? Number(`${digits[0]}.${digits.slice(1)}`) : Number(digits || "x");
  return value > 0 && value <= 4.5 ? value : null;
}

function Grade({ onPick }: { readonly onPick: (patch: Partial<ManagerProfile>) => void }) {
  const [text, setText] = useState("");
  const gpa = gpaOf(text);
  const done = (): void => {
    if (gpa !== null) onPick({ gpa: String(gpa), gpaMax: "4.5" });
  };
  return (
    <View style={{ gap: 12 }}>
      <TextInput autoFocus accessibilityLabel="지난 학기 평점" value={text} onChangeText={setText} keyboardType="decimal-pad" maxLength={4} placeholder="예: 3.85" placeholderTextColor={c.muted} onSubmitEditing={done} style={inputStyle} />
      {text.trim() && gpa === null ? <Txt color={c.no}>0보다 크고 4.5 이하로 적어 주세요</Txt> : null}
      <Button disabled={gpa === null} onPress={done}>
        다음
      </Button>
      <Choice label="첫 학기라 아직 없어요" onPress={() => onPick({ firstSem: true })} />
    </View>
  );
}

function Major({ onPick }: { readonly onPick: (name: string) => void }) {
  const [query, setQuery] = useState("");
  const found = query.trim() ? searchKguDepartments(query).slice(0, 7) : [];
  return (
    <View style={{ gap: 9 }}>
      <TextInput
        autoFocus
        accessibilityLabel="전공"
        value={query}
        onChangeText={setQuery}
        placeholder="예: 컴공, 경영"
        placeholderTextColor={c.muted}
        returnKeyType="done"
        onSubmitEditing={() => found[0] && onPick(found[0].name)}
        style={inputStyle}
      />
      {found.map(({ name, college }) => (
        <Press key={name} label={`${name}, ${college}`} onPress={() => onPick(name)} style={[card, { paddingVertical: 12, gap: 0, borderRadius: 16 }]}>
          <Txt bold>{name}</Txt>
          <Txt size="s" color={c.muted}>
            {college}
          </Txt>
        </Press>
      ))}
      {query.trim() && found.length === 0 ? <Txt color={c.muted}>찾는 학과가 없어요. 줄여서 적어 보세요</Txt> : null}
    </View>
  );
}

/** 처음 켰을 때 네 가지를 묻고, 받을 수 있는 장학금을 바로 보여 준 다음 알림을 권한다 */
export default function StartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const overview = useOverview();
  const [at, setAt] = useState(0);
  const step = STEPS[at];

  const answer = (patch: Partial<ManagerProfile>): void => {
    buzz("tap");
    manager.set((now) => ({ ...now, profile: applyProfilePatch(now.profile, at === STEPS.length - 1 ? { ...patch, plan: { ...now.profile.plan, answered: true } } : patch) }));
    setAt(at + 1);
  };
  const finish = async (alerts: boolean): Promise<void> => {
    if (alerts && (await allowAlarms())) settings.set((now) => ({ ...now, alerts: true }));
    router.back();
  };

  const body: Record<number, ReactNode> = {
    0: <Major onPick={(name) => answer(withMajor(manager.get().profile, name))} />,
    1: YEARS.map(({ label, patch }) => <Choice key={label} label={label} onPress={() => answer(patch)} />),
    2: <Grade onPick={answer} />,
    3: (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9 }}>
        {BANDS.map(({ label, patch }, band) => (
          <Press key={label} onPress={() => answer(patch)} style={[card, { width: band === 0 ? "100%" : "48%", flexGrow: 1, minHeight: 56, alignItems: "center", justifyContent: "center", paddingVertical: 12, borderRadius: 18 }]}>
            <Txt size="l" bold>
              {label}
            </Txt>
          </Press>
        ))}
      </View>
    ),
  };
  const cards = step ? [] : cardsOf(overview);
  const open = cards.filter(({ place }) => place === "now");

  return (
    <View style={{ flex: 1, paddingTop: insets.top + 8, backgroundColor: c.paper }}>
      <View style={{ width: "100%", maxWidth: sheet.maxWidth, alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, height: 48 }}>
        {step ? (
          <Press label={at === 0 ? "닫기" : "이전"} onPress={() => (at === 0 ? router.back() : setAt(at - 1))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Icon name={at === 0 ? { ios: "xmark", android: "close", web: "close" } : { ios: "chevron.left", android: "chevron_left", web: "chevron_left" }} />
          </Press>
        ) : null}
        <View accessibilityLabel={`질문 ${STEPS.length}개 중 ${Math.min(at + 1, STEPS.length)}번째`} style={{ flex: 1, height: 8, marginRight: 14, marginLeft: step ? 0 : 14, borderRadius: 4, backgroundColor: c.line }}>
          <View style={{ width: `${(Math.min(at + 1, STEPS.length) / STEPS.length) * 100}%`, height: 8, borderRadius: 4, backgroundColor: c.accent }} />
        </View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={[sheet, { paddingTop: 20, paddingBottom: insets.bottom + 28 }]}>
        <Animated.View key={at} entering={FadeInRight.duration(200)} style={{ gap: 10 }}>
          {step ? (
            <>
              <Txt size="xxl" title>
                {step.title}
              </Txt>
              <Txt color={c.muted} style={{ marginBottom: 10 }}>
                {step.why}
              </Txt>
              {body[at]}
              {at > 1 ? (
                <Press onPress={() => answer({})} style={{ alignSelf: "center", padding: 14 }}>
                  <Txt bold color={c.muted}>
                    모르겠어요
                  </Txt>
                </Press>
              ) : null}
            </>
          ) : (
            <>
              <Image source={require("../../public/zip/purse-open.webp")} contentFit="contain" style={{ alignSelf: "center", width: 160, height: 160 }} />
              <Txt size="xxl" title style={{ textAlign: "center" }}>
                {open.length > 0 ? `지금 열린 장학금\n${open.length}개를 찾았어요` : `살펴볼 장학금\n${cards.length}개를 찾았어요`}
              </Txt>
              {(open.length > 0 ? open : cards).slice(0, 3).map(({ id, name, amount, dday, left }) => (
                <View key={id} style={[card, { flexDirection: "row", alignItems: "center", gap: 12 }]}>
                  <View style={{ flex: 1 }}>
                    <Txt size="s" bold color={c.muted}>
                      {name}
                    </Txt>
                    <Txt size="l" title color={c.primary}>
                      {amount}
                    </Txt>
                    <Txt size="s" bold color={left.length === 0 ? c.ok : c.accentInk}>
                      {left.length === 0 ? "조건이 다 맞아요" : `확인할 것 ${left.length}개`}
                    </Txt>
                  </View>
                  {dday ? (
                    <Txt bold color={c.accentInk}>
                      {dday}
                    </Txt>
                  ) : null}
                </View>
              ))}
              <View style={{ gap: 8, marginTop: 12 }}>
                <Button icon={{ ios: "bell.fill", android: "notifications", web: "notifications" }} onPress={() => void finish(true)}>
                  마감 전에 알림 받기
                </Button>
                <Press onPress={() => void finish(false)} style={{ alignSelf: "center", padding: 12 }}>
                  <Txt bold color={c.muted}>
                    나중에 할게요
                  </Txt>
                </Press>
              </View>
            </>
          )}
        </Animated.View>
      </ScrollView>
    </View>
  );
}
