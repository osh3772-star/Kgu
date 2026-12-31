/** PC 미리보기용. 무엇을 하려 했는지만 적어 두어 시험이 볼 수 있게 한다 */
type Log = { readonly what: string; readonly detail: string };
const log = (what: string, detail: string): void => {
  const box = globalThis as { phoneLog?: Log[] };
  (box.phoneLog ??= []).push({ what, detail });
};

export const buzz = (kind: "tap" | "done" | "warn"): void => log("buzz", kind);
export const openLink = async (url: string): Promise<void> => log("open", url);
export async function addToPhoneCalendar(event: { readonly title: string; readonly day: string; readonly url: string | null; readonly notes: string }): Promise<boolean> {
  log("calendar", `${event.day} ${event.title}`);
  return true;
}
export async function shareText(text: string): Promise<void> {
  log("share", text);
}
export async function shareFile(uri: string, mimeType: string): Promise<void> {
  log("shareFile", `${mimeType} ${uri.slice(0, 40)}`);
}
