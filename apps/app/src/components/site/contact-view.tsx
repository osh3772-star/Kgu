import { useState, type FormEvent } from "react";

import { NavLink } from "@/components/site/nav-link";
import { DocFrame } from "@/components/site/site-frame";
import { getSupabase } from "@/lib/supabase";

const MESSAGE_MIN = 5;
const MESSAGE_MAX = 2000;

type Sent = "idle" | "sending" | "done";

/**
 * 사이트 문의. 로그인 없이 보낼 수 있고, Workers가 Supabase에 저장한 뒤 운영자 메일로 알린다.
 * website 칸은 사람에게 보이지 않는 봇 거르기 칸이다(채워져 오면 서버가 저장하지 않는다).
 */
export function ContactView() {
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  const [message, setMessage] = useState("");
  const [replyEmail, setReplyEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [sent, setSent] = useState<Sent>("idle");
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (message.trim().length < MESSAGE_MIN) {
      setError("문의 내용을 5자 이상 적어 주세요.");
      return;
    }
    if (!apiBase) {
      setError("지금은 문의를 보낼 수 없어요. 잠시 뒤 다시 시도해 주세요.");
      return;
    }
    setSent("sending");
    setError(null);
    // 로그인했으면 같이 보내 답장할 때 참고한다(안 해도 보낼 수 있다)
    const session = await getSupabase()?.auth.getSession().catch(() => null);
    const token = session?.data.session?.access_token?.trim();
    const from = typeof document !== "undefined" && document.referrer ? new URL(document.referrer).pathname : "";
    try {
      const res = await fetch(`${apiBase}/api/contact`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ message: message.trim(), replyEmail: replyEmail.trim(), page: from.slice(0, 200), website }),
      });
      if (res.ok) {
        setSent("done");
        return;
      }
      const body: unknown = await res.json().catch(() => null);
      const text =
        body && typeof body === "object" && "message" in body && typeof body.message === "string"
          ? body.message
          : res.status === 429
            ? "잠시 뒤 다시 보내 주세요. 한 시간에 5건까지 보낼 수 있어요."
            : "문의를 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.";
      setError(text);
    } catch {
      setError("인터넷 연결을 확인하고 다시 보내 주세요.");
    }
    setSent("idle");
  };

  return (
    <DocFrame id="contact" title="문의하기" lead="궁금한 점, 틀린 정보, 바라는 기능을 알려 주세요. 로그인하지 않아도 보낼 수 있어요.">
      {sent === "done" ? (
        <section className="card" aria-live="polite">
          <h2>보냈어요</h2>
          <p className="meta" style={{ marginTop: 8 }}>
            {replyEmail.trim() ? "적어 주신 메일로 답장을 드릴게요." : "꼼꼼히 읽고 서비스에 반영할게요."}
          </p>
          <p style={{ marginTop: 16 }}>
            <NavLink href="/" className="btn primary">
              처음 화면으로
            </NavLink>
          </p>
        </section>
      ) : (
        <form className="card admin-form-stack" onSubmit={(event) => void submit(event)} noValidate>
          <label className="field" htmlFor="contact-message">
            <span>
              문의 내용 <span className="req" aria-hidden="true">*</span>
            </span>
            <textarea
              id="contact-message"
              rows={6}
              minLength={MESSAGE_MIN}
              maxLength={MESSAGE_MAX}
              required
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="예: 국가장학금 마감일이 공지와 달라요."
            />
            <span className="small">
              {message.trim().length}/{MESSAGE_MAX}자 · 이름·학번·주민등록번호는 적지 말아 주세요.
            </span>
          </label>
          <label className="field" htmlFor="contact-email">
            <span>답장 받을 메일 (선택)</span>
            <input
              id="contact-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              maxLength={200}
              value={replyEmail}
              onChange={(event) => setReplyEmail(event.target.value)}
              placeholder="답장이 필요할 때만 적어 주세요"
            />
          </label>
          {/* 봇 거르기: 사람에게는 보이지 않는다 */}
          <div aria-hidden="true" style={{ position: "absolute", left: -10000, width: 1, height: 1, overflow: "hidden" }}>
            <label>
              웹사이트
              <input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
            </label>
          </div>
          {error ? (
            <p className="meta" role="alert" style={{ color: "var(--danger, #B42318)" }}>
              {error}
            </p>
          ) : null}
          <p className="meta small">
            보낸 내용과 메일은 답장하는 데만 써요. 자세한 내용은 <NavLink href="/privacy">개인정보처리방침</NavLink>에
            있어요.
          </p>
          <div className="modal-actions">
            <button type="submit" className="btn primary" disabled={sent === "sending"}>
              {sent === "sending" ? "보내는 중…" : "보내기"}
            </button>
          </div>
        </form>
      )}
    </DocFrame>
  );
}
