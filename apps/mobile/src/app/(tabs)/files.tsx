import { formatSize, type VaultFileMeta } from "@/lib/manager-engine";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import Swipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { Image } from "expo-image";

import { Cover } from "~/components/cover";
import { Columns, Screen } from "~/components/screen";
import { useSwipeGuard } from "~/components/swipe-guard";
import { say } from "~/components/toast";
import { Button, Icon, Press, Toggle, Txt } from "~/components/ui";
import { missingDocs } from "~/lib/cards";
import { useFilePlace } from "~/lib/account";
import { attachFile, detachFile } from "~/lib/actions";
import { importFile, removeDocument, sendDocument } from "~/lib/documents";
import { fillsBy, useFillDoc } from "~/lib/fill-doc";
import { confirmOwner } from "~/lib/lock";
import { useGo } from "~/lib/open";
import { buzz } from "~/lib/phone";
import { useStore } from "~/lib/store";
import { useOverview } from "~/overview";
import { DEVICE, useSize } from "~/size";
import { documents, manager, settings } from "~/state";
import { c, card } from "~/theme";

/** 앱을 벗어난 지 이만큼 지나면 다시 잠근다. 카메라를 다녀오는 동안에는 잠그지 않는다 */
const AWAY_MS = 60_000;

/** 서류함이 열려 있는지. 열 때마다 지문·얼굴을 묻고, 앱을 오래 벗어나면 다시 잠근다 */
function useLock(): { readonly open: boolean; readonly ask: () => void } {
  const { lock } = useStore(settings);
  const [passed, setPassed] = useState(false);
  const asking = useRef(false);
  const ask = useCallback(() => {
    if (asking.current) return;
    asking.current = true;
    void confirmOwner()
      .then(setPassed, () => setPassed(false))
      .finally(() => {
        asking.current = false;
      });
  }, []);
  useEffect(() => {
    let left: number | null = null;
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "background") left = Date.now();
      if (status !== "active") return;
      if (left !== null && Date.now() - left > AWAY_MS) setPassed(false);
      left = null;
    });
    return () => listener.remove();
  }, []);
  const open = !lock || passed;
  useFocusEffect(
    useCallback(() => {
      if (!open) ask();
    }, [ask, open]),
  );
  return { open, ask };
}

/** 모은 서류 한 줄. 누르면 보내고, 밀면 지운다 */
function FileRow({ file, uploading, onRemove }: { readonly file: VaultFileMeta; readonly uploading: boolean; readonly onRemove: () => void }) {
  const { swiping, press } = useSwipeGuard();
  return (
    <Swipeable
      {...swiping}
      friction={1.6}
      renderRightActions={() => (
        <Press label={`${file.name} 지우기`} onPress={onRemove} style={{ width: 92, margin: 1, marginLeft: 8, alignItems: "center", justifyContent: "center", borderRadius: 20, backgroundColor: c.no }}>
          <Txt bold color="#FFFFFF">
            지우기
          </Txt>
        </Press>
      )}
    >
      <Press label={`${file.docType || file.name} 보내기`} more={[{ label: "지우기", run: onRemove }]} onPress={press(() => void sendDocument(file))} style={[card, { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 20 }]}>
        <View style={{ width: 44, height: 52, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: c.primarySoft }}>
          <Txt size="s" bold color={c.primary}>
            {file.type === "application/pdf" ? "PDF" : "사진"}
          </Txt>
        </View>
        <View style={{ flex: 1 }}>
          <Txt bold numberOfLines={1}>
            {file.docType || file.name}
          </Txt>
          <Txt size="s" color={c.muted}>
            {new Date(file.added + 9 * 3_600_000).toISOString().slice(0, 10).replaceAll("-", ".")} · {formatSize(file.size)}
            {uploading ? " · 계정에 올리는 중" : ""}
          </Txt>
        </View>
        <Icon name={{ ios: "square.and.arrow.up", android: "share", web: "share" }} size={20} />
      </Press>
    </Swipeable>
  );
}

export default function FilesScreen() {
  const router = useRouter();
  const go = useGo();
  const fill = useFillDoc();
  const { state, catalog } = useOverview();
  const files = useStore(documents);
  const { lock } = useStore(settings);
  const { two } = useSize();
  const { open, ask } = useLock();
  const { place, waiting, full } = useFilePlace();
  const sub = place === "account" ? "PC의 서류함과 이어져 있어요" : `이 ${DEVICE}에 있어요`;
  const missing = missingDocs(state, catalog, files);

  if (!open) {
    return (
      <Screen narrow title="서류함" sub={sub}>
        <View style={[card, { alignItems: "center", gap: 14, padding: 28 }]}>
          <Image source={require("../../../public/zip/purse-closed.webp")} contentFit="contain" style={{ width: 150, height: 150 }} />
          <Txt size="l" title>
            서류함이 잠겨 있어요
          </Txt>
          <View style={{ alignSelf: "stretch" }}>
            <Button icon={{ ios: "faceid", android: "fingerprint", web: "fingerprint" }} onPress={ask}>
              지문·얼굴로 열기
            </Button>
          </View>
        </View>
      </Screen>
    );
  }

  const bring = async (): Promise<void> => {
    const added = await importFile();
    if (added === "unsupported") return say("PDF, JPG, PNG만 넣을 수 있어요");
    if (!added) return;
    manager.set((now) => attachFile(now, added));
    say(`${added.docType || added.name}, 서류함에 넣었어요`);
  };
  /** 하나뿐인 서류일 수 있고 계정에서도 지워진다. 되돌릴 수 없으니 한 번 더 묻는다 */
  const remove = (file: VaultFileMeta): void => {
    buzz("warn");
    say(
      `${file.docType || file.name}, 지우면 되돌릴 수 없어요`,
      () => {
        removeDocument(file);
        manager.set((now) => detachFile(now, file.id));
        say("서류를 지웠어요");
      },
      "네, 지우기",
    );
  };

  return (
    <>
      <Screen title="서류함" sub={sub}>
        <Columns on={two}>
          <>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1.5 }}>
                <Button icon={{ ios: "camera.fill", android: "photo_camera", web: "photo_camera" }} onPress={() => router.push("/scan")}>
                  서류 찍기
                </Button>
              </View>
              <View style={{ flex: 1 }}>
                <Button tone="quiet" icon={{ ios: "folder.fill", android: "folder", web: "folder" }} onPress={() => void bring()}>
                  파일
                </Button>
              </View>
            </View>

            {missing.length > 0 ? (
              <View style={{ gap: 9 }}>
                <Txt size="l" title style={{ marginTop: 6 }}>
                  더 모을 서류 {missing.length}개
                </Txt>
                <View style={[card, { gap: 0, paddingVertical: 6 }]}>
                  {missing.map(({ name, wantedBy }, at) => (
                    <Press key={name} label={`${name} ${fillsBy(name) === "file" ? "고르기" : "찍기"}`} onPress={() => fill(name)} style={{ minHeight: 60, flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: at === 0 ? 0 : 1, borderTopColor: c.surfaceMuted }}>
                      <Icon name={fillsBy(name) === "file" ? { ios: "folder.fill", android: "folder", web: "folder" } : { ios: "camera.fill", android: "photo_camera", web: "photo_camera" }} size={20} color={c.accentBorder} />
                      <View style={{ flex: 1 }}>
                        <Txt bold>{name}</Txt>
                        <Txt size="s" color={c.muted} numberOfLines={1}>
                          {wantedBy.length > 1 ? `장학금 ${wantedBy.length}개에 필요해요` : `${wantedBy[0]}에 필요해요`}
                        </Txt>
                      </View>
                      <Icon name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }} size={16} color={c.muted} />
                    </Press>
                  ))}
                </View>
              </View>
            ) : state.prepared.length === 0 ? (
              <View style={[card, { flexDirection: "row", alignItems: "center", gap: 14 }]}>
                <Image source={require("../../../public/zip/idcard.webp")} contentFit="contain" style={{ width: 54, height: 54 }} />
                <View style={{ flex: 1, gap: 8 }}>
                  <Txt bold>장학금을 담으면 필요한 서류를 모아 드려요</Txt>
                  <Press onPress={() => go("/scholarships")} style={{ alignSelf: "flex-start", minHeight: 32, justifyContent: "center" }}>
                    <Txt bold color={c.accentInk}>
                      장학금 고르러 가기
                    </Txt>
                  </Press>
                </View>
              </View>
            ) : null}
          </>
          <>
            {files.length > 0 ? (
              <Txt size="l" title style={{ marginTop: two ? 0 : 6 }}>
                모은 서류 {files.length}개
              </Txt>
            ) : null}
            {full ? <Txt bold color={c.no}>계정의 서류함이 가득 찼어요. 안 쓰는 서류를 지우면 다시 올려요</Txt> : null}
            {files.map((file) => (
              <FileRow key={file.id} file={file} uploading={waiting.includes(file.id)} onRemove={() => remove(file)} />
            ))}

            <View style={[card, { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 6 }]}>
              <Icon name={{ ios: "lock.fill", android: "lock", web: "lock" }} />
              <View style={{ flex: 1 }}>
                <Txt bold>지문·얼굴로 잠그기</Txt>
                <Txt size="s" color={c.muted}>
                  {place === "account" ? "내 계정에도 저장해 PC에서 바로 써요" : "로그인하기 전에는 서버에 올리지 않아요"}
                </Txt>
              </View>
              <Toggle
                label="지문·얼굴로 잠그기"
                on={lock}
                // 끌 때도 본인인지 확인한다. 켜진 휴대폰을 잠깐 빌린 사람이 잠금을 풀 수 있으면 잠금이 아니다
                onChange={(on) => void (on ? Promise.resolve(true) : confirmOwner()).then((ok) => ok && settings.set((now) => ({ ...now, lock: on })))}
              />
            </View>
          </>
        </Columns>
      </Screen>
      <Cover />
    </>
  );
}
