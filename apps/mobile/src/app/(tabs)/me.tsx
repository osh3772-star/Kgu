import { CORE_LABEL, CORE_OPENS, CORE_TARGET, coreProgress, leftText } from "@/lib/campus";
import { completeness } from "@/lib/manager-engine";
import Constants from "expo-constants";
import { useFocusEffect, useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ActivityIndicator, BackHandler, Platform, useWindowDimensions, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Columns, Screen } from "~/components/screen";
import { Button, Icon, Press, Txt, type IconName } from "~/components/ui";
import { changeNow } from "~/components/update-keeper";
import WebDom, { type WebHandle } from "~/dom/web-dom";
import { account } from "~/lib/account";
import { createHandoff } from "~/lib/handoff";
import { useOpen } from "~/lib/open";
import { useStore } from "~/lib/store";
import { updatedOn, useNewVersion, webScreenUri } from "~/lib/updates";
import { askApi, pickImages } from "~/lib/web-bridge";
import { isWebScreen, WEB_SCREENS, type OpenSpot, type WebScreen, type WebSpot } from "~/lib/web-routes";
import { useSize } from "~/size";
import { documents, manager, notices, settings } from "~/state";
import { c, card } from "~/theme";

/** 첫 화면이 다 뜬 다음 뒤에서 미리 띄운다. 웹 화면은 뜨는 데 1~3초가 걸려, 누른 다음에 시작하면 기다려야 한다 */
const WARM_UP_MS = 1500;
const SLIDE_MS = 220;
const HEADER = 52;
const WEB_URI = webScreenUri();
/** 저절로 업데이트된 앱이면 그 버전의 날짜. 학생이 문의할 때 무엇을 쓰고 있는지 알 수 있다 */
const UPDATED = updatedOn()?.toLocaleDateString("ko-KR", { month: "long", day: "numeric" }).concat(" 업데이트");

type Row = { readonly icon: IconName; readonly name: string; readonly value?: string; readonly onPress: () => void };

function Rows({ rows }: { readonly rows: readonly Row[] }) {
  return (
    <View style={[card, { gap: 0, paddingVertical: 4 }]}>
      {rows.map(({ icon, name, value, onPress }, at) => (
        <Press key={name} label={value ? `${name}, ${value}` : name} onPress={onPress} style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 14, borderTopWidth: at === 0 ? 0 : 1, borderTopColor: c.surfaceMuted }}>
          <Icon name={icon} size={21} />
          <Txt bold style={{ flex: 1 }}>
            {name}
          </Txt>
          {value ? (
            <Txt size="s" bold color={c.muted} numberOfLines={1} style={{ maxWidth: "46%" }}>
              {value}
            </Txt>
          ) : null}
          <Icon name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={16} color={c.muted} />
        </Press>
      ))}
    </View>
  );
}

/** 내 정보가 얼마나 찼는지와, 다음 하나를 넣으면 무엇이 좋아지는지 */
function Summary({ show }: { readonly show: (spot: WebSpot) => void }) {
  const { profile } = useStore(manager);
  const percent = completeness(profile);
  const [first] = coreProgress(profile).missing;
  return (
    <View style={[card, { gap: 12, padding: 20, backgroundColor: c.primary }]}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
        <Txt bold color={c.sky}>
          내 정보
        </Txt>
        <Txt size="l" title color={c.inverse}>
          {`${percent}%`}
        </Txt>
      </View>
      <View accessibilityLabel={`내 정보 ${percent}% 채움`} style={{ height: 8, borderRadius: 4, backgroundColor: "rgba(255, 255, 255, 0.2)" }}>
        <View style={{ width: `${percent}%`, height: 8, borderRadius: 4, backgroundColor: c.accent }} />
      </View>
      {first ? (
        <>
          <Txt bold color={c.inverse}>
            {`${CORE_LABEL[first]}부터 넣으면 ${CORE_OPENS[first]}`}
          </Txt>
          <Button tone="light" onPress={() => show({ screen: "info", ...CORE_TARGET[first] })}>
            {`${CORE_LABEL[first]} ${first === "career" ? "고르기" : "넣기"}`}
          </Button>
        </>
      ) : (
        <Txt bold color={c.inverse}>
          {percent === 100 ? "정보를 다 넣었어요" : "꼭 필요한 정보는 다 넣었어요. 더 채우면 장학금을 더 정확히 골라요"}
        </Txt>
      )}
    </View>
  );
}

function MeList({ show }: { readonly show: (spot: WebSpot) => void }) {
  const router = useRouter();
  const { profile } = useStore(manager);
  const { alerts } = useStore(settings);
  const me = useStore(account);
  const { two } = useSize();
  const fresh = useNewVersion();
  const to = (screen: WebScreen) => () => show({ screen });
  const { timetables, savedJobs } = profile.plan;
  return (
    <Screen title={profile.major || "나"} sub={["경기대학교", profile.year ? `${profile.year}학년` : ""].filter(Boolean).join(" · ")}>
      <Columns on={two}>
        <>
          <Summary show={show} />
          <Rows
            rows={[
              { icon: { ios: "person.text.rectangle.fill", android: "badge", web: "badge" }, name: "내 정보 고치기", onPress: to("info") },
              { icon: { ios: "graduationcap.fill", android: "school", web: "school" }, name: "학점과 필수과목", value: `${leftText(profile)} 남음`, onPress: to("my") },
              { icon: { ios: "tablecells.fill", android: "table_chart", web: "table_chart" }, name: "시간표", value: timetables.length > 0 ? `${timetables.length}개 학기` : "캡처로 넣기", onPress: to("timetable") },
              { icon: { ios: "briefcase.fill", android: "work", web: "work" }, name: "인턴·취업", ...(savedJobs.length > 0 ? { value: `담은 공고 ${savedJobs.length}개` } : {}), onPress: to("jobs") },
              { icon: { ios: "magnifyingglass", android: "search", web: "search" }, name: "청년정책·재단 장학금", onPress: to("more") },
            ]}
          />
        </>
        <>
          <Rows
            rows={[
              { icon: { ios: "bell.fill", android: "notifications", web: "notifications" }, name: "마감 알림", value: alerts ? "켜짐" : "꺼짐", onPress: () => router.push("/alerts") },
              me.status === "in"
                ? { icon: { ios: "person.crop.circle.fill", android: "account_circle", web: "account_circle" }, name: "계정", value: me.label, onPress: () => router.push("/account") }
                : { icon: { ios: "person.crop.circle.badge.plus", android: "login", web: "login" }, name: "로그인", value: "PC와 이어져요", onPress: () => router.push("/login") },
            ]}
          />
          <Rows
            rows={[
              { icon: { ios: "envelope.fill", android: "mail", web: "mail" }, name: "문의하기", onPress: to("contact") },
              { icon: { ios: "hand.raised.fill", android: "shield", web: "shield" }, name: "개인정보처리방침", onPress: to("privacy") },
              { icon: { ios: "doc.text.fill", android: "description", web: "description" }, name: "이용약관", onPress: to("terms") },
            ]}
          />
          {fresh ? (
            <Button icon={{ ios: "arrow.down.circle.fill", android: "system_update", web: "system_update" }} onPress={changeNow}>
              새 버전으로 바꾸기
            </Button>
          ) : null}
          <Txt size="s" color={c.muted} style={{ textAlign: "center" }}>
            {`대학생zip ${[Constants.expoConfig?.version, UPDATED].filter(Boolean).join(" · ")} · 경기대학교가 만든 앱이 아니에요`}
          </Txt>
        </>
      </Columns>
    </Screen>
  );
}

/** 앱의 정보·서류 목록·공고를 이어 준 웹뷰. 고친 것은 앱이 받아 저장한다 */
function WebLayer({ spot, onLeave, handle, drawnRef }: { readonly spot: OpenSpot | null; readonly onLeave: () => void; readonly handle: RefObject<WebHandle | null>; readonly drawnRef: RefObject<WebScreen | "" | null> }) {
  const open = useOpen();
  const state = useStore(manager);
  const files = useStore(documents);
  const { at } = useStore(notices);
  const signedIn = useStore(account).status === "in";
  const [handoff] = useState(() => createHandoff(manager));
  const [drawn, setDrawn] = useState<WebScreen | "" | null>(null);
  drawnRef.current = drawn;
  return (
    // PC 미리보기에는 웹뷰가 없어 이 칸이 대신 스크롤된다
    <View style={{ flex: 1, overflow: Platform.OS === "web" ? "scroll" : "hidden" }}>
      <WebDom
        ref={handle}
        spot={spot}
        state={state}
        version={handoff.give(state)}
        files={files}
        signedIn={signedIn}
        noticesAt={at}
        save={async (next, version) => handoff.take(next, version)}
        ask={askApi}
        go={async (href) => {
          // "다 넣었어요, 할 일 보기"는 이 화면을 끝낸 것이다. 남겨 두면 다음에 나 탭을 열 때 다시 나온다
          if (href === "/my") onLeave();
          open(href);
        }}
        pick={pickImages}
        leave={async () => onLeave()}
        shown={async (screen) => setDrawn(screen)}
        dom={{ style: { flex: 1, backgroundColor: c.paper }, overScrollMode: "never", ...(WEB_URI ? { overrideUri: WEB_URI } : {}) }}
      />
      {spot && drawn !== spot.screen ? (
        <View style={{ position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: c.paper }}>
          <ActivityIndicator color={c.primary} />
          <Txt color={c.muted}>여는 중이에요</Txt>
        </View>
      ) : null}
    </View>
  );
}

export default function MeScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const { width } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const { screen, tab, field, from, under } = useLocalSearchParams<{ screen?: string; tab?: string; field?: string; from?: string; under?: string }>();
  /** 연 순서. 웹 화면에서 다른 웹 화면으로 갔으면 뒤로는 앞 화면이다 */
  const [spots, setSpots] = useState<readonly OpenSpot[]>([]);
  /** 다른 자리에서 바로 열었으면 그 자리: 보던 탭과, 그 위에 떠 있던 화면. 닫을 때 돌아간다 */
  const [origin, setOrigin] = useState<{ readonly from: string; readonly under: string } | null>(null);
  const [warm, setWarm] = useState(false);
  const web = useRef<WebHandle>(null);
  /** 웹뷰가 지금 그려 둔 화면 */
  const drawn = useRef<WebScreen | "" | null>(null);
  const spot = spots.at(-1) ?? null;
  // 닫히며 밀려나는 동안에도 보던 화면이 남아 있어야 하얗게 번쩍이지 않는다
  const [last, setLast] = useState<OpenSpot | null>(null);
  if (spot && spot !== last) setLast(spot);

  const show = useCallback((next: WebSpot): void => {
    const opened = { ...next, at: Date.now() };
    setSpots((now) => [...(now.at(-1)?.screen === next.screen ? now.slice(0, -1) : now), opened]);
  }, []);
  const back = useCallback((): void => {
    setSpots((now) => now.slice(0, -1));
    if (spots.length > 1 || !origin) return;
    setOrigin(null);
    router.navigate(origin.under);
    if (origin.from !== origin.under) router.push(origin.from);
  }, [origin, router, spots.length]);

  useEffect(() => {
    const timer = setTimeout(() => setWarm(true), WARM_UP_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isWebScreen(screen)) return;
    if (from && under) setOrigin({ from, under });
    show({ screen, ...(tab ? { tab } : {}), ...(field ? { field } : {}) });
    // 지우지 않으면 탭을 떠났다 올 때 닫은 화면이 다시 열린다
    router.setParams({ screen: undefined, tab: undefined, field: undefined, from: undefined, under: undefined });
  }, [field, from, router, screen, show, tab, under]);

  useFocusEffect(
    useCallback(() => {
      if (!spot || Platform.OS !== "android") return undefined;
      const listener = BackHandler.addEventListener("hardwareBackPress", () => {
        // 열린 창이 있으면 웹뷰가 그 창부터 닫는다. 아직 여는 중이면 대답할 웹뷰가 없으니 바로 닫는다
        if (drawn.current === spot.screen && web.current?.back) web.current.back();
        else back();
        return true;
      });
      return () => listener.remove();
    }, [back, spot]),
  );

  const pan = usePanGesture({
    runOnJS: true,
    activeOffsetX: 14,
    failOffsetY: [-24, 24],
    onDeactivate: ({ translationX }) => {
      if (translationX > 70) back();
    },
  });
  const open = spot !== null;
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: withTiming(open ? 0 : width, { duration: SLIDE_MS }) }] }), [open, width]);
  const layer = useMemo(() => <WebLayer spot={spot ?? last} onLeave={back} handle={web} drawnRef={drawn} />, [back, last, spot]);

  return (
    <View style={{ flex: 1, overflow: "hidden", backgroundColor: c.paper }}>
      <View style={{ flex: 1 }} aria-hidden={open} importantForAccessibility={open ? "no-hide-descendants" : "auto"}>
        <MeList
          show={(next) => {
            setOrigin(null);
            show(next);
          }}
        />
      </View>
      <Animated.View
        aria-hidden={!open}
        importantForAccessibility={open ? "auto" : "no-hide-descendants"}
        pointerEvents={open ? "auto" : "none"}
        // 아이폰은 아래 탭이 화면 위에 떠 있다. 비우지 않으면 웹 화면의 맨 아래가 탭에 가린다(안드로이드는 라우터가 비워 준다)
        style={[{ position: "absolute", inset: 0, paddingTop: top, paddingBottom: Platform.OS === "ios" ? bottom : 0, backgroundColor: c.paper }, slide]}
      >
        <View style={{ height: HEADER, flexDirection: "row", alignItems: "center", paddingHorizontal: 6 }}>
          <Press label="뒤로" onPress={back} style={{ width: 46, height: 46, alignItems: "center", justifyContent: "center" }}>
            <Icon name={{ ios: "chevron.left", android: "arrow_back", web: "arrow_back" }} />
          </Press>
          <Txt size="l" title style={{ flex: 1, textAlign: "center" }} numberOfLines={1}>
            {last ? WEB_SCREENS[last.screen] : ""}
          </Txt>
          <View style={{ width: 46 }} />
        </View>
        {warm || focused ? layer : null}
        {/* 아이폰처럼 왼쪽 끝에서 밀어 닫는다 */}
        <GestureDetector gesture={pan}>
          <View style={{ position: "absolute", left: 0, top: top + HEADER, bottom: 0, width: 18 }} />
        </GestureDetector>
      </Animated.View>
    </View>
  );
}
