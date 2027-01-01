import { categoryForDocName } from "@/lib/manager-engine";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Cover } from "~/components/cover";
import { say } from "~/components/toast";
import { Button, Chips, Icon, Press, Txt } from "~/components/ui";
import { attachFile } from "~/lib/actions";
import { docChoices } from "~/lib/cards";
import { discard, savePages, takePhoto } from "~/lib/documents";
import type { Box } from "~/lib/mask";
import type { Page } from "~/lib/pdf";
import { buzz } from "~/lib/phone";
import { useOverview } from "~/overview";
import { DEVICE, useSize } from "~/size";
import { documents, manager } from "~/state";
import { c, card } from "~/theme";

/** 주민등록번호나 계좌번호가 적혀 있을 만한 서류. 가리지 않고 저장하려 하면 한 번 더 묻는다 */
const PRIVATE = new Set(["income", "proof", "bank"]);
/** 이보다 작은 칸은 손가락이 스친 것으로 본다 */
const TINY = 0.012;

/** 찍은 한 장. 손가락으로 문지르면 그 자리가 가려진다 */
function Paper({ page, onHide }: { readonly page: Page; readonly onHide: (box: Box) => void }) {
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [drawing, setDrawing] = useState<Box | null>(null);
  const start = useRef({ x: 0, y: 0 });
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 3,
    onBegin: ({ x, y }) => {
      start.current = { x, y };
    },
    onUpdate: ({ x, y }) => {
      const from = start.current;
      setDrawing({ x: Math.min(from.x, x) / size.width, y: Math.min(from.y, y) / size.height, w: Math.abs(x - from.x) / size.width, h: Math.abs(y - from.y) / size.height });
    },
    onFinalize: () => {
      if (drawing && drawing.w > TINY && drawing.h > TINY) onHide(drawing);
      setDrawing(null);
    },
  });
  const boxes = drawing ? [...page.hidden, drawing] : page.hidden;
  return (
    <GestureDetector gesture={pan}>
      <View
        accessibilityLabel="찍은 서류. 가릴 곳을 문질러 주세요"
        onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}
        style={{ alignSelf: "center", height: "100%", maxWidth: "100%", aspectRatio: page.photo.width / page.photo.height, overflow: "hidden", borderRadius: 10, backgroundColor: c.surface }}
      >
        {/* 그림 부품은 본 것을 휴대폰에 따로 적어 둔다. 가리기 전 모습이라 적지 않게 한다 */}
        <Image source={page.photo.uri} cachePolicy="none" contentFit="fill" style={{ width: "100%", height: "100%" }} />
        {boxes.map(({ x, y, w, h }, at) => (
          <View key={at} style={{ position: "absolute", left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%`, backgroundColor: "#000000" }} />
        ))}
      </View>
    </GestureDetector>
  );
}

export default function ScanScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  /** 가로로 들면 높이가 모자라 서류가 작아진다. 주민등록번호를 정확히 가리려면 커야 해서 단추를 옆으로 옮긴다 */
  const { landscape } = useSize();
  const { doc = "" } = useLocalSearchParams<{ doc?: string }>();
  const [docType, setDocType] = useState(doc);
  const [pages, setPages] = useState<readonly Page[]>([]);
  const [at, setAt] = useState(0);
  const [denied, setDenied] = useState(false);
  const [warned, setWarned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const page = pages[at];
  const { state, catalog } = useOverview();
  // 고르는 동안 순서가 바뀌지 않게 처음 한 번만 정한다
  const choices = useMemo(() => docChoices(state, catalog, documents.get()).map((name) => ({ value: name, label: name })), []); // eslint-disable-line react-hooks/exhaustive-deps
  const cat = categoryForDocName(docType);

  /** 화면이 닫힐 때 치울 사진들. 뒤로 단추로 나가도 가리기 전 사진이 남으면 안 된다 */
  const kept = useRef(pages);
  kept.current = pages;
  const [closed, saving] = [useRef(false), useRef(false)];
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      // 저장하는 중이면 저장이 사진을 다 읽은 다음에 치운다
      if (!saving.current) discard(kept.current);
    };
  }, [closed, saving]);

  const shoot = useCallback(async (first: boolean): Promise<void> => {
    const photo = await takePhoto().catch(() => null);
    if (closed.current) return photo && photo !== "denied" ? discard([{ photo, hidden: [] }]) : undefined;
    if (photo === "denied") return setDenied(true);
    if (!photo) return first ? router.back() : undefined;
    setPages((now) => {
      setAt(now.length);
      return [...now, { photo, hidden: [] }];
    });
  }, [closed, router]);
  // 화면을 열면 바로 카메라가 뜬다. 한 번 더 누르게 하지 않는다
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    void shoot(true);
  }, [shoot]);

  const change = (hidden: (now: readonly Box[]) => readonly Box[]): void => setPages((now) => now.map((item, index) => (index === at ? { ...item, hidden: hidden(item.hidden) } : item)));
  const save = async (): Promise<void> => {
    if (!warned && PRIVATE.has(cat) && pages.every(({ hidden }) => hidden.length === 0)) {
      buzz("warn");
      return setWarned(true);
    }
    setBusy(true);
    setFailed(false);
    saving.current = true;
    try {
      const saved = await savePages(pages, { name: `${docType}.pdf`, cat, docType });
      manager.set((now) => attachFile(now, saved));
      buzz("done");
      say(`${docType}, 서류함에 넣었어요`);
      if (!closed.current) router.back();
    } catch {
      if (closed.current) return discard(pages);
      setBusy(false);
      buzz("warn");
      setFailed(true);
    } finally {
      saving.current = false;
    }
  };

  return (
    <View style={{ flex: 1, gap: 14, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 14, backgroundColor: c.night }}>
      <StatusBar style="light" />
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12 }}>
        <Press label="닫기" onPress={() => router.back()} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <Icon name={{ ios: "xmark", android: "close", web: "close" }} color={c.inverse} />
        </Press>
        <Txt size="l" title color={c.inverse} style={{ flex: 1, textAlign: "center" }}>
          {doc || "서류 찍기"}
        </Txt>
        <View style={{ width: 44 }} />
      </View>

      {denied ? (
        <View style={{ flex: 1, width: "100%", maxWidth: 520, alignSelf: "center", justifyContent: "center", gap: 14, padding: 28 }}>
          <Txt size="l" bold color={c.inverse} style={{ textAlign: "center" }}>
            카메라를 쓸 수 없어요
          </Txt>
          <Txt color={c.sky} style={{ textAlign: "center" }}>
            {DEVICE} 설정에서 카메라를 허용하면 서류를 찍을 수 있어요
          </Txt>
          <Button tone="light" onPress={() => void Linking.openSettings()}>
            설정 열기
          </Button>
        </View>
      ) : page ? (
        <View key={landscape ? "가로" : "세로"} style={{ flex: 1, gap: 14, flexDirection: landscape ? "row" : "column" }}>
          <View style={{ flex: 1, paddingHorizontal: 18 }}>
            <Paper key={at} page={page} onHide={(box) => change((now) => [...now, box])} />
          </View>
          <View style={[{ gap: 14 }, landscape ? { width: 380, paddingRight: 14, justifyContent: "center" } : { width: "100%", maxWidth: 640, alignSelf: "center" }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 18 }}>
              <Txt bold color={c.sky} style={{ flex: 1 }}>
                {page.hidden.length > 0 ? "가린 곳은 파일에서 아예 지워져요" : "주민등록번호 뒷자리는 손가락으로 문질러 가려요"}
              </Txt>
              {page.hidden.length > 0 ? (
                <Press label="가린 것 하나 되돌리기" onPress={() => change((now) => now.slice(0, -1))} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={{ ios: "arrow.uturn.backward", android: "undo", web: "undo" }} color={c.inverse} />
                </Press>
              ) : null}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 9, paddingHorizontal: 18 }}>
              {pages.map((item, index) => (
                <Press key={item.photo.uri.slice(-40) + index} label={`${index + 1}번째 장`} selected={index === at} onPress={() => setAt(index)} style={{ width: 46, height: 60, overflow: "hidden", borderRadius: 8, borderWidth: 2, borderColor: index === at ? c.accent : "transparent" }}>
                  <Image source={item.photo.uri} cachePolicy="none" contentFit="cover" style={{ flex: 1 }} />
                </Press>
              ))}
              <Press label="한 장 더 찍기" onPress={() => void shoot(false)} style={{ width: 46, height: 60, alignItems: "center", justifyContent: "center", borderRadius: 8, backgroundColor: "rgba(255, 255, 255, 0.14)" }}>
                <Icon name={{ ios: "plus", android: "add", web: "add" }} color={c.inverse} />
              </Press>
            </View>
            <View style={[card, { marginHorizontal: 14, gap: 12 }]}>
              {doc ? null : (
                <View style={{ gap: 8 }}>
                  <Txt bold>무슨 서류예요?</Txt>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ paddingHorizontal: 18 }}>
                    <Chips options={choices} value={docType} onChange={setDocType} wrap={false} />
                  </ScrollView>
                </View>
              )}
              {warned && page.hidden.length === 0 ? <Txt bold color={c.no}>주민등록번호나 계좌번호가 보이면 문질러 가려 주세요. 없으면 그대로 저장해요</Txt> : null}
              {failed ? <Txt bold color={c.no}>저장하지 못했어요. 저장 공간을 확인하고 다시 눌러 주세요</Txt> : null}
              <Button disabled={!docType || busy} onPress={() => void save()}>
                {busy ? "저장하는 중" : warned && page.hidden.length === 0 ? "가릴 곳 없어요, 저장" : pages.length > 1 ? `${pages.length}장을 PDF로 저장` : "PDF로 저장"}
              </Button>
            </View>
          </View>
        </View>
      ) : null}
      <Cover />
    </View>
  );
}
