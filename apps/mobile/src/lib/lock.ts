import * as LocalAuthentication from "expo-local-authentication";

/** 지문·얼굴이나 휴대폰 암호로 본인인지 확인한다. 잠금을 아예 안 쓰는 휴대폰은 확인할 방법이 없어 그냥 연다 */
export async function confirmOwner(): Promise<boolean> {
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  if (level === LocalAuthentication.SecurityLevel.NONE) return true;
  const result = await LocalAuthentication.authenticateAsync({ promptMessage: "서류함 열기", cancelLabel: "닫기" });
  return result.success;
}
