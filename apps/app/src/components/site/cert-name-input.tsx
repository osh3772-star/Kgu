import { useMemo } from "react";

import { ComboInput, type ComboOption } from "@/components/site/combo-input";
import { findCertificate, searchCertificates } from "@/lib/certificates";
import { man } from "@/lib/mirae-jobkki";

/** 자격증 이름 칸. 치는 대로 미래잡끼 목록표에서 찾아 등급과 금액을 옆에 보여 준다. 목록에 없는 이름도 적을 수 있다. */
export function CertNameInput({
  value,
  onChange,
  onEnter,
  owned = [],
  first = [],
}: {
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly onEnter?: () => void;
  /** 이미 넣어 둔 자격증 이름 */
  readonly owned?: readonly string[];
  /** 빈 칸일 때 맨 앞에 보여 줄 이름(전공과 가까운 것, 내가 가진 것) */
  readonly first?: readonly string[];
}) {
  const options: readonly ComboOption[] = useMemo(() => {
    const mine = new Set(owned.map((name) => findCertificate(name)?.label ?? name));
    const top = value.trim() === "" ? first.flatMap((name) => findCertificate(name) ?? []) : [];
    const rest = searchCertificates(value).filter((cert) => !top.some((item) => item.label === cert.label));
    return [...top, ...rest].map((cert) => ({
      label: cert.label,
      sub: mine.has(cert.label) ? "이미 넣었어요" : `${cert.grade}등급 · ${man(cert.amount)}`,
    }));
  }, [value, owned, first]);
  return (
    <ComboInput
      value={value}
      onChange={onChange}
      onEnter={onEnter}
      options={options}
      emptyText="목록표에 없는 이름이에요. 그대로 적어도 돼요."
      inline
      placeholder="예: 정보처리기사"
      ariaLabel="자격증 이름"
    />
  );
}
