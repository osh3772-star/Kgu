import { isEmbeddedBrowser } from "@/lib/google-calendar-connect";

/** 내려받은 뒤에 할 말. 카카오톡 같은 앱 안에서는 파일이 말없이 안 받아질 수 있어 "받았어요"라고 하지 않는다 */
export function savedMessage(done: string): string {
  return isEmbeddedBrowser(window.navigator.userAgent) ? '파일이 안 보이면 메뉴에서 "다른 브라우저로 열기"를 누르고 다시 받아 주세요' : done;
}

/** 내용을 파일로 내려받게 한다. 주소를 바로 지우면 느린 기기에서 못 받을 수 있어 잠시 둔다 */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
