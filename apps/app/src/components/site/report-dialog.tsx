import type { ReportKind, ReportReason } from "@kgu/shared";
import { useEffect, useState, type FormEvent } from "react";

import { Dialog } from "@/components/site/dialog";
import { Dropdown } from "@/components/site/dropdown";
import { NavLink } from "@/components/site/nav-link";
import { REPORT_REASON_LABELS, submitStudentReport } from "@/lib/admin-api";
import { adminFailureMessage } from "@/lib/live-data";
import { getSupabase } from "@/lib/supabase";

export type ReportDialogTarget = {
  readonly kind: ReportKind;
  readonly scheduleId?: string | null;
  readonly catalogKey?: string | null;
  readonly targetTitle?: string | null;
  readonly initialUrl?: string | null;
};

const ERROR_REASON_OPTIONS: readonly { readonly value: ReportReason; readonly label: string }[] = [
  { value: "deadline_changed", label: REPORT_REASON_LABELS.deadline_changed },
  { value: "eligibility_wrong", label: REPORT_REASON_LABELS.eligibility_wrong },
  { value: "amount_wrong", label: REPORT_REASON_LABELS.amount_wrong },
  { value: "broken_link", label: REPORT_REASON_LABELS.broken_link },
  { value: "other", label: REPORT_REASON_LABELS.other },
];

export function ReportDialog({
  target,
  onClose,
  onSubmitted,
}: {
  readonly target: ReportDialogTarget | null;
  readonly onClose: () => void;
  readonly onSubmitted?: (message: string) => void;
}) {
  const apiBase = process.env.EXPO_PUBLIC_API_URL?.trim();
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [reasonCode, setReasonCode] = useState<ReportReason>("deadline_changed");
  const [targetTitle, setTargetTitle] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    setReasonCode(target.kind === "missing_notice" ? "missing_notice" : "deadline_changed");
    setTargetTitle(target.targetTitle ?? "");
    setSourceUrl(target.initialUrl ?? "");
    setMessage("");
    setError(null);
    const client = getSupabase();
    if (!client) {
      setSignedIn(false);
      return;
    }
    let cancelled = false;
    void client.auth.getSession().then(
      ({ data }) => {
        if (!cancelled) setSignedIn(Boolean(data.session?.access_token));
      },
      () => {
        if (!cancelled) setSignedIn(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [target]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!target) return;
    if (message.trim().length < 5) {
      setError("내용을 5자 이상 적어 주세요.");
      return;
    }
    if (sourceUrl.trim() && !/^https?:\/\/\S+$/i.test(sourceUrl.trim())) {
      setError("링크는 https:// 또는 http://로 시작하는 주소여야 해요.");
      return;
    }
    const client = getSupabase();
    const session = client ? (await client.auth.getSession().catch(() => null))?.data.session ?? null : null;
    const token = session?.access_token?.trim() ?? "";
    if (!token) {
      setSignedIn(false);
      setError("로그인이 필요해요.");
      return;
    }
    setSubmitting(true);
    setError(null);
    const result = await submitStudentReport(apiBase, token, {
      kind: target.kind,
      scheduleId: target.scheduleId ?? null,
      catalogKey: target.catalogKey ?? null,
      targetTitle: targetTitle.trim() || null,
      reasonCode: target.kind === "missing_notice" ? "missing_notice" : reasonCode,
      sourceUrl: sourceUrl.trim() || null,
      message: message.trim(),
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(adminFailureMessage(result.reason, result.message));
      return;
    }
    onSubmitted?.(
      target.kind === "missing_notice"
        ? "빠진 공고를 익명으로 제보했어요. 장학팀이 확인 후 반영해요."
        : "정보 오류를 익명으로 신고했어요. 감사합니다.",
    );
    onClose();
  };

  return (
    <Dialog
      open={target !== null}
      title={target?.kind === "missing_notice" ? "빠진 장학금 공고 제보" : "공고 정보 오류 신고"}
      onClose={onClose}
    >
      <p className="meta small" style={{ marginBottom: 12 }}>
        제보 내용과 공고 링크만 장학팀에 익명으로 전달돼요. 이름·학번·계정 정보는 전달되지 않아요.
      </p>

      {signedIn === false ? (
        <div>
          <p className="meta" style={{ marginBottom: 14 }}>
            장난·스팸 방지를 위해 로그인한 학생만 제보할 수 있어요 (하루 최대 5건).
          </p>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              닫기
            </button>
            <NavLink href="/login" className="btn primary" onClick={onClose}>
              로그인하러 가기
            </NavLink>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="admin-form-stack">
          {target?.kind === "error_report" ? (
            <label className="field" htmlFor="rep-reason">
              <span>신고 사유</span>
              <Dropdown
                id="rep-reason"
                value={reasonCode}
                onChange={(val) => setReasonCode(val as ReportReason)}
                options={ERROR_REASON_OPTIONS}
              />
            </label>
          ) : null}

          <label className="field" htmlFor="rep-title">
            <span>{target?.kind === "missing_notice" ? "장학금·공고 이름" : "대상 공고"}</span>
            <input
              id="rep-title"
              type="text"
              maxLength={200}
              value={targetTitle}
              onChange={(e) => setTargetTitle(e.target.value)}
              placeholder="예: 2027-1 교외OO재단 장학금"
            />
          </label>

          <label className="field" htmlFor="rep-url">
            <span>공식 공지 원문 링크 (있으면 빠르게 확인해요)</span>
            <input
              id="rep-url"
              type="url"
              maxLength={500}
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://"
            />
          </label>

          <label className="field" htmlFor="rep-msg">
            <span>
              내용 <span className="req" aria-hidden="true">*</span>
            </span>
            <textarea
              id="rep-msg"
              rows={4}
              minLength={5}
              maxLength={2000}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                target?.kind === "missing_notice"
                  ? "신청 기간, 지원 대상, 금액 등 아시는 내용을 적어 주세요."
                  : "어느 부분이 원문과 다른지 적어 주세요."
              }
            />
          </label>

          {error ? (
            <div className="admin-msg err" role="alert">
              {error}
            </div>
          ) : null}

          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              취소
            </button>
            <button type="submit" className="btn primary" disabled={submitting || signedIn === null}>
              {submitting ? "보내는 중…" : "익명으로 보내기"}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
