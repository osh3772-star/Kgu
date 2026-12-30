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
