import { Redirect, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ScrollView, TextInput, View } from "react-native";

import { say } from "~/components/toast";
import { Button, Icon, Press, Txt, type IconName } from "~/components/ui";
import { account, accountReady, deleteAccount, signOut, startAccount, syncNow, useFilePlace } from "~/lib/account";
import { useStore } from "~/lib/store";
import { DEVICE } from "~/size";
import { documents } from "~/state";
import { c, card, sheet } from "~/theme";

const SAVING: Readonly<Record<"saved" | "waiting" | "offline", { readonly icon: IconName; readonly color: string; readonly title: string; readonly sub: string }>> = {
  saved: { icon: { ios: "checkmark.icloud.fill", android: "cloud_done", web: "cloud_done" }, color: c.ok, title: "내 계정에 다 저장했어요", sub: "웹에서 로그인하면 똑같이 보여요" },
  waiting: { icon: { ios: "arrow.triangle.2.circlepath.icloud.fill", android: "cloud_sync", web: "cloud_sync" }, color: c.primary, title: "내 계정에 저장하는 중이에요", sub: "앱을 꺼도 다음에 이어서 저장해요" },
  offline: { icon: { ios: "icloud.slash.fill", android: "cloud_off", web: "cloud_off" }, color: c.accentBorder, title: "아직 계정에 저장하지 못했어요", sub: `이 ${DEVICE}에 두었어요. 인터넷이 이어지면 저장해요` },
};

const CHECKING = "맞추는 중이에요";

function Row({ icon, color, title, sub }: { readonly icon: IconName; readonly color: string; readonly title: string; readonly sub: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Icon name={icon} size={24} color={color} />
      <View style={{ flex: 1 }}>
        <Txt bold>{title}</Txt>
        <Txt size="s" color={c.muted}>
          {sub}
        </Txt>
      </View>
    </View>
  );
}

function filesText(count: number, waiting: number, full: boolean): string {
  if (full) return `계정 서류함에 자리가 없어서 ${waiting}개는 이 ${DEVICE}에만 있어요. 한 사람이 100개, 200MB까지 둘 수 있어요`;
  return waiting > 0 ? `${waiting}개는 곧 올려요` : count > 0 ? `${DEVICE}에서 찍으면 PC에서 바로 쓸 수 있어요` : "서류를 찍으면 PC에서도 보여요";
}

/** 저장하지 못한 것이 있을 때만 한 번 더 묻는다 */
function SignOut() {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "busy" | "ask">("idle");
  const leave = async (anyway: boolean): Promise<void> => {
    setStep("busy");
    if ((await signOut(anyway)) === "unsaved") return setStep("ask");
    router.back();
    say("로그아웃했어요. 정보는 내 계정에 있어요");
  };
  if (step === "ask") {
    return (
      <View style={[card, { gap: 12 }]}>
        <Txt bold>아직 계정에 저장하지 못한 것이 있어요</Txt>
        <Txt color={c.muted}>지금 로그아웃하면 이 {DEVICE}에서 마지막에 고친 내용과 올리지 못한 서류가 사라져요. 인터넷을 연결하고 다시 하면 안전해요</Txt>
        <Button onPress={() => setStep("idle")}>로그아웃하지 않기</Button>
        <Press onPress={() => void leave(true)} style={{ alignSelf: "center", padding: 10 }}>
          <Txt bold color={c.no}>
            지우고 로그아웃
          </Txt>
        </Press>
      </View>
    );
  }
  return (
    <Button tone="quiet" disabled={step === "busy"} onPress={() => void leave(false)}>
      {step === "busy" ? "저장하고 나가는 중이에요" : "로그아웃"}
    </Button>
  );
}

function Leave() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const remove = async (): Promise<void> => {
    setBusy(true);
    setProblem("");
    const result = await deleteAccount();
    if (!result.ok) {
      setBusy(false);
      return setProblem(result.message);
    }
    router.back();
    say("계정과 저장된 모든 데이터를 삭제했어요");
  };
  if (!open) {
    return (
      <Press onPress={() => setOpen(true)} style={{ alignSelf: "center", padding: 12 }}>
        <Txt bold color={c.muted}>
          회원 탈퇴
        </Txt>
      </Press>
    );
  }
  return (
    <View style={[card, { gap: 12 }]}>
      <Txt size="l" title>
        탈퇴하기 전에 꼭 확인해 주세요
      </Txt>
      <Txt>
        계정과 내 정보, 내 대학생활·인턴 저장 목록, 신청 준비함, 서류함 파일이 바로 영구 삭제돼요. 되돌릴 수 없어요. 사고에 대비한 백업에는 최대 14일 남았다가 지워지고, 서류함 파일은 백업에 없어요. 이 {DEVICE}에 있는 것도 같이 지워져요.
      </Txt>
      <Txt bold>확인을 위해 &ldquo;탈퇴&rdquo;라고 적어 주세요</Txt>
      <TextInput
        accessibilityLabel="확인을 위해 탈퇴라고 적어 주세요"
        value={word}
        onChangeText={setWord}
        autoCapitalize="none"
        autoCorrect={false}
        style={{ height: 52, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1.5, borderColor: c.lineStrong, backgroundColor: c.surface, fontSize: 17, fontWeight: "700", color: c.ink }}
      />
      {problem ? (
        <Txt accessibilityLiveRegion="polite" bold color={c.no}>
          {problem}
        </Txt>
      ) : null}
      <View style={{ flexDirection: "row", gap: 9 }}>
        <Press disabled={word.trim() !== "탈퇴" || busy} onPress={() => void remove()} style={{ flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: word.trim() === "탈퇴" ? c.no : c.noSoft }}>
          <Txt bold color={word.trim() === "탈퇴" ? "#FFFFFF" : c.no}>
            {busy ? "삭제하는 중이에요" : "영구 탈퇴하기"}
          </Txt>
        </Press>
        <View style={{ flex: 1 }}>
          <Button
            tone="quiet"
            disabled={busy}
            onPress={() => {
              setOpen(false);
              setWord("");
              setProblem("");
            }}
          >
            취소
          </Button>
        </View>
      </View>
    </View>
  );
}

/** 내 계정: 누구로 로그인했는지, 웹과 잘 이어져 있는지, 로그아웃과 탈퇴 */
export default function AccountSheet() {
  const now = useStore(account);
  const count = useStore(documents).length;
  const { waiting, full } = useFilePlace();
  const ready = useStore(accountReady);
  /** 결과는 단추에 적는다. 아이폰은 이 칸이 화면 위에 떠서 아래쪽 알림 글이 가려진다 */
  const [check, setCheck] = useState("지금 맞추기");
  useEffect(startAccount, []);
  const wasIn = useRef(false);
  if (now.status === "in") wasIn.current = true;
  // 방금 로그아웃했으면 이 칸은 곧 닫힌다. 로그인한 적 없이 열었을 때만 로그인으로 보낸다
  if (now.status === "out") return ready && !wasIn.current ? <Redirect href="/login" /> : null;

  const sync = async (): Promise<void> => {
    setCheck(CHECKING);
    setCheck((await syncNow()) ? "웹과 똑같이 맞췄어요" : "연결이 안 돼요. 다시 누르기");
  };
  return (
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets style={{ backgroundColor: c.paper }} contentContainerStyle={[sheet, { gap: 14 }]}>
      <Txt size="xl" title>
        {now.label}
      </Txt>
      <View style={[card, { gap: 16 }]}>
        <Row {...SAVING[now.saving]} />
        <Row icon={{ ios: "doc.text.fill", android: "folder_open", web: "folder_open" }} color={full ? c.accentBorder : c.primary} title={`서류 ${count}개`} sub={filesText(count, waiting.length, full)} />
        <Button tone="quiet" disabled={check === CHECKING} onPress={() => void sync()}>
          {check}
        </Button>
      </View>
      <SignOut />
      <Leave />
    </ScrollView>
  );
}
