import { easyExplanationFor } from "@/content/easy-explanations";
import { hasPublicMatching, publicMatchesFor } from "@/lib/calendar-mine";
import { monthDay, untilText, withDate } from "@/lib/campus";
import { fieldFor } from "@/lib/info-fields";
import { kosafStudentOf } from "@/lib/kosaf-student";
import { evaluateScholarship, fileMatchesDoc } from "@/lib/manager-engine";
import { todayKst } from "@/lib/month-grid";
import { withReceived } from "@/lib/received-state";
import { periodText } from "@/lib/sentences";
import { shareLinkOf } from "@/lib/share-link";
import { sourceLinkText } from "@/lib/source-link";
import { kosafTitle } from "@kgu/shared/kosaf-match";
import { useRouter } from "expo-router";
import { useMemo, useState, type ReactNode } from "react";
import { Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { say } from "~/components/toast";
import { Button, Icon, Pill, Press, Txt, type IconName } from "~/components/ui";
import { hasApplied, markApplied, togglePrepared } from "~/lib/actions";
import { keyOf } from "~/lib/calendar-plan";
import { applyLink, cardOf, cardsOf, formOf, type Card } from "~/lib/cards";
import { fillsBy, useFillDoc } from "~/lib/fill-doc";
import { useGo } from "~/lib/open";
import { addToPhoneCalendar, buzz, openLink, shareText } from "~/lib/phone";
import { useStore } from "~/lib/store";
import { useOverview } from "~/overview";
import { documents, foundations, makeId, manager, phoneCalendar } from "~/state";
import { c, card, sheet } from "~/theme";

function Part({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <View style={{ gap: 9 }}>
      <Txt size="l" title>
        {title}
      </Txt>
      {children}
    </View>
  );
}

function Line({ icon, color, children }: { readonly icon: IconName; readonly color: string; readonly children: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <View style={{ paddingTop: 2 }}>
        <Icon name={icon} size={18} color={color} />
      </View>
      <Txt style={{ flex: 1 }}>{children}</Txt>
    </View>
  );
}

/** 아직 모르는 조건. 내 정보에 넣으면 되는 것이면 그 칸을 바로 연다 */
function Unknown({ text }: { readonly text: string }) {
  const go = useGo();
  const field = fieldFor(text);
  const line = (
    <Line icon={{ ios: "questionmark.circle.fill", android: "help", web: "help" }} color={c.accentBorder}>
      {text}
    </Line>
  );
  if (!field) return line;
  return (
    <Press label={`${text}, 지금 넣기`} onPress={() => go("/me", { screen: "info", ...field })} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View style={{ flex: 1 }}>{line}</View>
      <Pill tone="hot">넣기</Pill>
    </Press>
  );
}

function Tool({ icon, label, on, onPress }: { readonly icon: IconName; readonly label: string; readonly on?: boolean; readonly onPress: () => void }) {
  return (
    <Press selected={on ?? false} label={label} onPress={onPress} style={{ flex: 1, minHeight: 72, alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 18, borderCurve: "continuous", backgroundColor: on ? c.accentSoft : c.surface }}>
      <Icon name={icon} size={22} color={on ? c.accentBorder : c.primary} />
      <Txt size="s" bold>
        {label}
      </Txt>
    </Press>
  );
}

function Docs({ docs }: { readonly docs: Card["item"]["docs"] }) {
  const files = useStore(documents);
  const fill = useFillDoc();
  return (
    <View style={[card, { paddingVertical: 6, gap: 0 }]}>
      {docs.map((doc, at) => {
        const have = files.some((file) => fileMatchesDoc(file, doc));
        const how = fillsBy(doc.name) === "file" ? "고르기" : "찍기";
        return (
          <Press
            key={doc.name}
            disabled={have}
            label={`${doc.name}, ${have ? "서류함에 있어요" : how === "찍기" ? "찍어서 넣기" : "파일에서 고르기"}`}
            onPress={() => fill(doc.name, doc.cats[0])}
            style={{ minHeight: 52, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: at === 0 ? 0 : 1, borderTopColor: c.surfaceMuted }}
          >
            <Txt bold style={{ flex: 1 }}>
              {doc.name}
            </Txt>
            {have ? <Pill tone="ok">있어요</Pill> : <Pill tone="hot">{how}</Pill>}
          </Press>
        );
      })}
    </View>
  );
}

/** 재단·지역 장학금은 공고마다 조건과 금액이 다르다. 지금 모집 중인 진짜 공고를 보여 준다 */
function Openings({ id }: { readonly id: string }) {
  const { state, nowMs } = useOverview();
  const { items } = useStore(foundations);
  const go = useGo();
  const today = todayKst(nowMs);
  const matches = publicMatchesFor(id, items.filter(({ end }) => end >= today), state.profile.region, 3, kosafStudentOf(state.profile, nowMs));
  return (
    <Part title="지금 모집 중인 공고">
      {matches.map((entry) => (
        <Press key={`${entry.name}|${entry.org ?? ""}|${entry.end}`} label={`${kosafTitle(entry)}, 홈페이지 열기`} onPress={() => (entry.link ? void openLink(entry.link) : go("/me", { screen: "more" }))} style={[card, { gap: 5 }]}>
          <Txt bold>{kosafTitle(entry)}</Txt>
          <Txt size="s" color={c.muted}>
            {[`${monthDay(entry.end)}까지`, entry.support].filter(Boolean).join(" · ")}
          </Txt>
          {entry.need ? <Txt size="s">{`대상: ${entry.need}`}</Txt> : null}
        </Press>
      ))}
      {matches.length === 0 ? <Txt color={c.muted}>지금은 이 유형에 맞는 공고를 찾지 못했어요</Txt> : null}
      <Button tone="quiet" onPress={() => go("/me", { screen: "more" })}>
        모집 중인 장학금 모두 보기
      </Button>
    </Part>
  );
}

/** 장학금 하나의 모든 것. 휴대폰에서는 위로 뜨고(app/scholarship/[id].tsx), 가로 태블릿에서는 목록 옆에 펼쳐진다(inTab) */
export function ScholarshipDetail({ id, onClose, inTab = false }: { readonly id: string; readonly onClose: () => void; readonly inTab?: boolean }) {
  const overview = useOverview();
  const { catalog, nowMs, state, todos } = overview;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { made } = useStore(phoneCalendar);
  // 탭 안에서는 안드로이드의 라우터가 아래를 이미 비워 준다(screen.tsx의 useTabScroll)
  const bottom = inTab && Platform.OS !== "ios" ? 0 : insets.bottom;
  /** 신청하러 다녀온 다음이다. 끝냈는지 물어보고 "신청했어요"를 앞세운다 */
  const [back, setBack] = useState(false);
  const found = useMemo(() => {
    const item = catalog.find((entry) => entry.id === id);
    return item ? (cardsOf(overview).find((entry) => entry.id === id) ?? cardOf(evaluateScholarship(item, state.profile), state, nowMs)) : null;
  }, [catalog, id, nowMs, overview, state]);

  if (!found) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 28 }}>
        <Txt bold>지금은 없는 장학금이에요</Txt>
        <Button tone="quiet" onPress={onClose}>
          닫기
        </Button>
      </View>
    );
  }

  const { item } = found;
  const easy = easyExplanationFor(item.id);
  const forFriend = shareLinkOf(item, nowMs);
  const form = formOf(item, catalog);
  const link = applyLink(form.main, todos);
  const boxed = state.prepared.some(({ sid }) => sid === item.id);
  const applied = found.place === "now" && hasApplied(state, form.main);
  const inApp = item.deadline !== null && made[keyOf(item.id, "", item.deadline)] !== undefined;
  const until = item.deadline && found.dday ? withDate(item.deadline, untilText(item.deadlineTime ? `${item.deadline}T${item.deadlineTime}:00+09:00` : null)) : found.place === "next" && item.period ? `지난 신청: ${periodText(item.period)}` : periodText(item.period);

  const apply = (): void => {
    manager.set((now) => markApplied(now, form.main, !applied, Date.now(), form.ids));
    buzz(applied ? "tap" : "done");
    setBack(false);
  };
  const goApply = async (href: string): Promise<void> => {
    await openLink(href);
    if (!applied) setBack(true);
  };
  const receive = (): void => {
    const before = manager.get();
    manager.set((now) => withReceived(now, item, true, Date.now()));
    onClose();
    say("받은 장학금으로 옮겼어요", () => manager.set(() => before));
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.paper }}>
      {/* 아이폰의 시트는 맨 앞에서 찾은 스크롤 칸을 제 크기로 억지로 맞춘다. 아래에 단추가 있는 이 화면에서는 내용이 엉뚱한 자리로 밀려 텅 비어 보인다. 빈 칸을 앞에 두어 찾지 못하게 한다 */}
      <View collapsable={false} style={{ height: 0 }} />
      <ScrollView {...(inTab ? { contentInsetAdjustmentBehavior: "automatic" } : {})} contentContainerStyle={[sheet, { paddingTop: inTab && Platform.OS !== "ios" ? insets.top + 28 : 28, paddingBottom: 28, gap: 20 }]}>
        <View style={{ gap: 6 }}>
          <Txt bold color={c.muted}>
            {found.from}
          </Txt>
          <Txt size="xl" title>
            {found.name}
          </Txt>
        </View>
        <View style={[card, { padding: 20, gap: 8, backgroundColor: c.primary }]}>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {applied ? <Pill tone="ok">신청했어요</Pill> : found.dday ? <Pill tone={found.hot ? "hot" : "night"}>{found.dday}</Pill> : null}
          </View>
          <Txt size={found.amount.length > 40 ? "l" : found.amount.length > 14 ? "xl" : "xxl"} title color={c.inverse}>
            {found.amount}
          </Txt>
          <Txt bold color={c.sky}>
            {[found.amountNote, until].filter(Boolean).join("\n")}
          </Txt>
        </View>
        <View style={{ flexDirection: "row", gap: 9 }}>
          <Tool icon={{ ios: "tray.and.arrow.down.fill", android: "inbox", web: "inbox" }} label={boxed ? "담았어요" : "담기"} on={boxed} onPress={() => manager.set((now) => togglePrepared(now, item, makeId, documents.get()))} />
          {item.deadline && found.dday ? (
            <Tool
              icon={{ ios: "calendar.badge.plus", android: "event", web: "event" }}
              label={inApp ? "들어 있어요" : "캘린더"}
              on={inApp}
              onPress={() => inApp ? say("캘린더 앱에 저절로 들어가 있어요") : void addToPhoneCalendar({ title: `${found.name} 마감`, day: item.deadline ?? "", url: item.sourceUrl, notes: `${until}\n${found.amount}` })}
            />
          ) : null}
          <Tool icon={{ ios: "square.and.arrow.up", android: "share", web: "share" }} label="보내기" onPress={() => void shareText(forFriend ? `${forFriend.text}\n${forFriend.url}` : [found.name, until, item.sourceUrl].filter(Boolean).join("\n"))} />
        </View>

        {found.place !== "type" && found.met.length + found.left.length > 0 ? (
          <Part title="내 조건과 맞춰 봤어요">
            <View style={[card, { gap: 11 }]}>
              {found.left.map((text) => (
                <Unknown key={text} text={text} />
              ))}
              {found.met.map((text) => (
                <Line key={text} icon={{ ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" }} color={c.ok}>
                  {text}
                </Line>
              ))}
            </View>
          </Part>
        ) : null}

        {item.docs.length > 0 ? (
          <Part title="필요한 서류">
            <Docs docs={item.docs} />
            {item.id === "mj1" ? (
              <Button tone="quiet" icon={{ ios: "envelope.fill", android: "mail", web: "mail" }} onPress={() => router.push("/submit")}>
                메일 문구와 PDF 만들기
              </Button>
            ) : null}
          </Part>
        ) : null}

        <Part title="쉽게 보기">
          <View style={[card, { gap: 12 }]}>
            <Txt>{easy?.summary ?? item.desc}</Txt>
            {easy?.steps.map((text, at) => (
              <View key={text} style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: c.primarySoft }}>
                  <Txt size="s" bold color={c.primary}>
                    {at + 1}
                  </Txt>
                </View>
                <Txt style={{ flex: 1 }}>{text}</Txt>
              </View>
            ))}
            {[easy?.caution, item.howToApply, ...(item.exclusiveWith ?? []).map(({ note }) => note)].map((text) =>
              text ? (
                <Line key={text} icon={{ ios: "exclamationmark.triangle.fill", android: "warning", web: "warning" }} color={c.accentBorder}>
                  {text}
                </Line>
              ) : null,
            )}
          </View>
        </Part>

        {hasPublicMatching(item.id) ? <Openings id={item.id} /> : null}

        <View style={{ flexDirection: "row", gap: 9 }}>
          {item.sourceUrl ? (
            <View style={{ flex: 1 }}>
              <Button tone="quiet" onPress={() => void openLink(item.sourceUrl ?? "")}>
                {sourceLinkText(item.sourceUrl, "원문 보기")}
              </Button>
            </View>
          ) : null}
          {/* 미래잡끼 유형 2는 등급마다 한 번씩 받아서 통째로 "받았어요" 하지 않는다 */}
          {item.id === "mj2" ? null : (
            <View style={{ flex: 1 }}>
              <Button tone="quiet" onPress={receive}>
                이미 받았어요
              </Button>
            </View>
          )}
        </View>
        <Txt size="s" color={c.muted} style={{ textAlign: "center" }}>
          최종 자격과 날짜는 원문에서 꼭 확인해 주세요
        </Txt>
      </ScrollView>
      {found.place === "now" && link ? (
        <View style={{ paddingTop: 12, paddingBottom: bottom + 12, borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.surface }}>
          <View style={[sheet, { gap: 10, paddingTop: 0, paddingBottom: 0 }]}>
            {back && !applied ? (
              <Txt bold style={{ textAlign: "center" }}>
                신청을 마쳤나요?
              </Txt>
            ) : null}
            <View style={{ flexDirection: "row", gap: 9 }}>
              <View style={{ flex: 1 }}>
                <Button tone={back && !applied ? "primary" : "quiet"} icon={applied ? { ios: "arrow.uturn.backward", android: "undo", web: "undo" } : { ios: "checkmark", android: "check", web: "check" }} onPress={apply}>
                  {applied ? "아직 안 했어요" : "신청했어요"}
                </Button>
              </View>
              <View style={{ flex: 1 }}>
                <Button tone={back || applied ? "quiet" : "primary"} onPress={() => void goApply(link.href)}>
                  {link.label}
                </Button>
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
