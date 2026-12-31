import { mailtoLink, SUBMIT_EMAIL, SUBMIT_PART_LABEL, submitText } from "@/lib/mirae-submit";
import { useState } from "react";
import { ScrollView, View } from "react-native";

import { Button, Icon, Pill, Press, Txt } from "~/components/ui";
import { sendMerged } from "~/lib/documents";
import { fillsBy, useFillDoc } from "~/lib/fill-doc";
import { confirmOwner } from "~/lib/lock";
import { useGo, useOpen } from "~/lib/open";
import { buzz } from "~/lib/phone";
import { useStore } from "~/lib/store";
import { lackingParts, PART_DOC, submitFiles } from "~/lib/submit";
import { useOverview } from "~/overview";
import { DEVICE } from "~/size";
import { documents, settings } from "~/state";
import { c, card, sheet } from "~/theme";

function Row({ name, value }: { readonly name: string; readonly value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Txt size="s" color={c.muted}>
        {name}
      </Txt>
      <Txt bold selectable>
        {value}
      </Txt>
    </View>
  );
}

/** 미래잡끼 유형 1은 메일로 낸다. 서류를 PDF 하나로 합치고 메일 문구를 채워 준다. 보내는 것은 학생이 한다 */
export default function SubmitSheet() {
  const { state, nowMs } = useOverview();
  const fill = useFillDoc();
  const go = useGo();
  const open = useOpen();
  const files = submitFiles(useStore(documents));
  /** 이번에는 빼기로 한 파일 */
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const text = submitText(state.profile, nowMs);
  const picked = files.filter(({ file }) => !left.has(file.id));
  const lacking = lackingParts(picked);

  const toggle = (id: string): void => setLeft((now) => (now.has(id) ? new Set([...now].filter((item) => item !== id)) : new Set([...now, id])));
  const send = async (): Promise<void> => {
    // 서류함을 잠갔으면 서류를 내보내는 다른 길에서도 본인인지 확인한다
    if (settings.get().lock && !(await confirmOwner().catch(() => false))) return;
    setBusy(true);
    const failed = await sendMerged(picked.map(({ file }) => file), text.fileName).catch(() => "합치지 못했어요. 저장 공간을 확인하고 다시 눌러 주세요");
    setBusy(false);
    setProblem(failed);
    buzz(failed ? "warn" : "done");
  };

  return (
    <ScrollView style={{ backgroundColor: c.paper }} contentContainerStyle={[sheet, { gap: 14 }]}>
      <Txt size="xl" title>
        메일로 낼 준비
      </Txt>
      <Txt color={c.muted}>미래잡끼 장학금 유형Ⅰ은 메일로 신청해요. 신청 기간은 공고에서 확인해 주세요</Txt>

      <Txt size="l" title style={{ marginTop: 6 }}>
        1. 서류를 PDF 하나로
      </Txt>
      <View style={[card, { gap: 0, paddingVertical: 6 }]}>
        {files.map(({ file, part }, at) => {
          const on = !left.has(file.id);
          return (
            <Press key={file.id} selected={on} label={`${file.certName || file.docType || file.name}, ${SUBMIT_PART_LABEL[part]}`} onPress={() => toggle(file.id)} style={{ minHeight: 58, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: at === 0 ? 0 : 1, borderTopColor: c.surfaceMuted }}>
              <Icon name={on ? { ios: "checkmark.circle.fill", android: "check_circle", web: "check_circle" } : { ios: "circle", android: "radio_button_unchecked", web: "radio_button_unchecked" }} color={on ? c.primary : c.lineStrong} />
              <View style={{ flex: 1 }}>
                <Txt bold numberOfLines={1}>
                  {file.certName || file.docType || file.name}
                </Txt>
                <Txt size="s" color={c.muted}>
                  {SUBMIT_PART_LABEL[part]}
                </Txt>
              </View>
            </Press>
          );
        })}
        {lacking.map((part, at) => (
          <Press key={part} label={`${SUBMIT_PART_LABEL[part]} 넣기`} onPress={() => fill(PART_DOC[part])} style={{ minHeight: 58, paddingVertical: 8, flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: at + files.length === 0 ? 0 : 1, borderTopColor: c.surfaceMuted }}>
            <Icon name={{ ios: "circle.dashed", android: "pending", web: "pending" }} color={c.accentBorder} />
            <View style={{ flex: 1 }}>
              <Txt bold>{SUBMIT_PART_LABEL[part]}</Txt>
              {part === "form" ? (
                <Txt size="s" color={c.muted}>
                  KUTIS에서 출력한 PDF를 그대로 써요
                </Txt>
              ) : null}
            </View>
            <Pill tone="hot">{fillsBy(PART_DOC[part]) === "file" ? "고르기" : "찍기"}</Pill>
          </Press>
        ))}
      </View>
      {problem ? <Txt bold color={c.no}>{problem}</Txt> : null}
      <Button disabled={busy || picked.length === 0} tone={lacking.length > 0 ? "quiet" : "primary"} icon={{ ios: "square.and.arrow.up", android: "share", web: "share" }} onPress={() => void send()}>
        {busy ? "합치는 중" : lacking.length > 0 ? "있는 것만 합쳐서 보내기" : "PDF 하나로 합쳐서 보내기"}
      </Button>

      <Txt size="l" title style={{ marginTop: 10 }}>
        2. 메일 문구
      </Txt>
      <View style={[card, { gap: 12 }]}>
        <Row name="받는 사람" value={SUBMIT_EMAIL} />
        <Row name="제목" value={text.subject} />
        <Row name="본문" value={text.body} />
      </View>
      {text.field ? (
        <Press onPress={() => go("/me", { screen: "info", ...text.field })} style={[card, { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.accentSoft }]}>
          <View style={{ flex: 1 }}>
            <Txt bold>아직 비어 있어요: {text.missing.join(", ")}</Txt>
            <Txt size="s">하나라도 빠지면 접수가 안 돼요</Txt>
          </View>
          <Pill tone="hot">넣기</Pill>
        </Press>
      ) : null}
      <Button tone={text.field ? "quiet" : "primary"} icon={{ ios: "envelope.fill", android: "mail", web: "mail" }} onPress={() => open(mailtoLink(text))}>
        메일 앱 열기
      </Button>
      <Txt size="s" color={c.muted} style={{ textAlign: "center" }}>
        파일은 메일에 직접 붙여 주세요. 파일은 이 {DEVICE} 안에서만 합쳐요
      </Txt>
    </ScrollView>
  );
}
