import { searchKguDepartments } from "@kgu/scholarship-data/departments";
import { useMemo } from "react";

import { ComboInput, type ComboOption } from "@/components/site/combo-input";

/**
 * 경기대학교 공식 학부·학과(전공) 검색 칸.
 * 목록에서 고르면 공식 학과명으로 확정되고, 목록에 없는 전공(연계·신설 등)도 그대로 입력할 수 있다.
 */
export function DepartmentPicker({
  value,
  onChange,
  onPick,
  placeholder = "예: 경영학부, AI컴퓨터공학부",
  maxLength = 60,
  id,
  ariaLabel,
}: {
  readonly value: string;
  readonly onChange: (next: string) => void;
  /** 목록에서 하나를 골랐을 때만(직접 입력은 제외) */
  readonly onPick?: (name: string) => void;
  readonly placeholder?: string;
  readonly maxLength?: number;
  readonly id?: string;
  readonly ariaLabel?: string;
}) {
  const options: readonly ComboOption[] = useMemo(
    () =>
      searchKguDepartments(value).map((dept) => ({
        label: dept.name,
        sub: `${dept.college}${dept.school ? ` · ${dept.school}` : ""}`,
      })),
    [value],
  );
  return (
    <ComboInput
      value={value}
      onChange={onChange}
      onPick={onPick}
      options={options}
      emptyText="목록에 없는 전공이에요. 그대로 입력해도 저장돼요."
      placeholder={placeholder}
      maxLength={maxLength}
      id={id}
      ariaLabel={ariaLabel}
    />
  );
}
