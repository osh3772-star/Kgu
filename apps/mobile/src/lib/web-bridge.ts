import * as ImagePicker from "expo-image-picker";

import { readAccessToken } from "~/lib/account";
import { API } from "~/lib/api";
import { allowedPath } from "~/lib/web-routes";
import { notices } from "~/state";

/**
 * 앱 안 웹 화면이 스스로 못 하는 일을 앱이 대신한다.
 * 웹 화면은 출처가 없어 우리 API가 받아 주지 않고, 안드로이드에서는 파일 고르기 창도 뜨지 않는다.
 */

export type ApiRequest = { readonly method: string; readonly path: string; readonly body: string | null; readonly signedIn: boolean };
export type ApiAnswer = { readonly status: number; readonly type: string; readonly body: string };
export type PickedImage = { readonly name: string; readonly type: string; readonly base64: string };

const JSON_TYPE = "application/json";
/** 시간표 캡처를 읽는 데 가장 오래 걸린다(웹은 70초까지 기다린다) */
const WAIT_MS = 75_000;

/** 우리 API에 대신 묻는다. 로그인 열쇠는 웹 화면에 넘기지 않고 여기서 붙인다. 인터넷이 없으면 던진다 */
export async function askApi({ method, path, body, signedIn }: ApiRequest): Promise<ApiAnswer> {
  const name = allowedPath(method, path);
  if (!name) return { status: 403, type: JSON_TYPE, body: JSON.stringify({ message: "앱에서 열 수 없는 주소예요" }) };
  // 공고는 앱이 받아 둔 것을 준다. 할 일·캘린더와 같은 공고를 보고, 인터넷이 없어도 나온다
  if (name === "/api/schedules") return { status: 200, type: JSON_TYPE, body: JSON.stringify(notices.get().raw) };
  const token = signedIn ? await readAccessToken() : "";
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { accept: JSON_TYPE, ...(body === null ? {} : { "content-type": JSON_TYPE }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body === null ? {} : { body }),
    signal: AbortSignal.timeout(WAIT_MS),
  });
  return { status: response.status, type: response.headers.get("content-type") ?? JSON_TYPE, body: await response.text() };
}

/** 사진첩에서 고른 그림. 사진첩 전체를 보는 권한은 묻지 않는다. 고른 것만 앱에 온다 */
export async function pickImages(max: number): Promise<PickedImage[]> {
  const { assets } = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: max > 1, selectionLimit: max, base64: true, quality: 1 });
  return (assets ?? []).flatMap(({ base64, mimeType, fileName }, at) => (base64 ? [{ name: fileName ?? `사진-${at + 1}.jpg`, type: mimeType ?? "image/jpeg", base64 }] : []));
}
