import { Linking } from "react-native";

/** 기기 기본 브라우저에서 공식 사이트를 연다. 열지 못해도 화면은 그대로 둔다. */
export function openExternalUrl(url: string): void {
  void Linking.openURL(url).catch(() => undefined);
}
