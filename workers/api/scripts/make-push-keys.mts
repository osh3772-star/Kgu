import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** 마감 알림(웹 알림) 서명 열쇠를 만든다. 개인 열쇠는 화면에 찍지 않고 저장소 바깥의 임시 파일에만 둔다. */
const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
const publicKey = Buffer.from((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer).toString("base64url");
const { d: privateKey } = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey;
const file = join(tmpdir(), "vapid-private-key.txt");
writeFileSync(file, privateKey ?? "", { mode: 0o600 });
console.log(`VAPID_PUBLIC_KEY(wrangler.jsonc의 vars에 적기): ${publicKey}`);
console.log(`개인 열쇠 파일: ${file}`);
console.log("넣기: 위 파일 내용을 wrangler secret put VAPID_PRIVATE_KEY에 넣고 파일을 지우세요.");
