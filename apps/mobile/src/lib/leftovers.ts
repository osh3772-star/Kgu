/** 앱이 도중에 꺼져서 남은 파일 찾기. 지우는 것은 lib/documents가 한다 */

/** 카메라·사진 자르기·파일 고르기·보내기가 잠깐 쓰는 폴더. 가리기 전 사진이 남을 수 있다 */
export const TEMP_FOLDERS = ["ImagePicker", "ImageManipulator", "DocumentPicker", "send"] as const;

/** 내려받다 끊긴 반쪽 파일 */
export const isHalfFile = (name: string): boolean => name.endsWith(".part");

/**
 * 서류 폴더의 파일 가운데 어느 목록에도 없는 것. saved는 휴대폰에 적힌 목록 글자 그대로다(지금 서류함, 다른 계정이 두고 간 것).
 * 하나뿐인 서류를 지우면 되돌릴 수 없으니, 서류함 목록을 읽을 수 없으면 아무것도 고르지 않는다.
 */
export function strayFiles(names: readonly string[], list: string | null, parked: string | null): readonly string[] {
  try {
    if (!Array.isArray(JSON.parse(list ?? "null"))) return [];
  } catch {
    return [];
  }
  const known = `${list}${parked ?? ""}`;
  return names.filter((name) => !known.includes(`"${name.replace(/\.\w+$/, "")}"`));
}
