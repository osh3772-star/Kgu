import { searchKguDepartments, type KguDepartment } from "@kgu/scholarship-data/departments";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";

const PANEL_MAX = 320;

/**
 * 경기대학교 공식 학부·학과(전공) 검색형 자동완성 콤보박스.
 * - 목록에서 고르면 공식 학과명으로 확정되고, 목록에 없는 전공(연계·신설 등)도 그대로 입력할 수 있다.
 * - Dropdown과 동일한 `.dd` / `.dd-panel` 고정(fixed) 패널 스타일을 써 카드·모달 밖으로 잘리지 않는다.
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
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [style, setStyle] = useState<CSSProperties>({ left: 0, top: 0, visibility: "hidden" });
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const listId = useId();

  const filtered: readonly KguDepartment[] = useMemo(() => searchKguDepartments(value), [value]);

  const placePanel = useCallback(() => {
    const input = inputRef.current;
    const panel = panelRef.current;
    if (!input || !panel) return;
    const rect = input.getBoundingClientRect();
    // 휴대폰 자판이 올라오면 보이는 높이는 visualViewport에만 반영된다
    const view = window.visualViewport;
    const below = (view ? view.offsetTop + view.height : window.innerHeight) - rect.bottom - 10;
    const above = rect.top - (view?.offsetTop ?? 0) - 10;
    const wanted = Math.min(panel.scrollHeight, PANEL_MAX);
    // 아래로 서너 줄이 들어가면 아래로 연다(위로 뒤집으면 휴대폰에서 주소창 밑에 가려지기 쉽다)
    const up = wanted > below && below < 150 && above > below;
    const maxHeight = Math.max(120, Math.min(PANEL_MAX, up ? above : below));
    const height = Math.min(wanted, maxHeight);
    const width = Math.max(rect.width, panel.offsetWidth);
    let left = rect.left;
    if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - width);
    setStyle({
      left,
      top: up ? Math.max(8, rect.top - height - 6) : rect.bottom + 6,
      minWidth: rect.width,
      maxWidth: Math.min(440, window.innerWidth - 16),
      maxHeight,
    });
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setStyle({ left: 0, top: 0, visibility: "hidden" });
  }, []);

  const pick = (dept: KguDepartment) => {
    onChange(dept.name);
    close();
    onPick?.(dept.name);
  };

  useLayoutEffect(() => {
    if (open) placePanel();
  }, [open, filtered, placePanel]);

  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const item = panel?.children[active] as HTMLElement | undefined;
    if (!panel || !item) return;
    if (item.offsetTop < panel.scrollTop) panel.scrollTop = item.offsetTop;
    else if (item.offsetTop + item.offsetHeight > panel.scrollTop + panel.clientHeight) {
      panel.scrollTop = item.offsetTop + item.offsetHeight - panel.clientHeight;
    }
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && !panelRef.current?.contains(target) && !inputRef.current?.contains(target)) {
        close();
      }
    };
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (!target || !panelRef.current?.contains(target)) placePanel();
    };
    document.addEventListener("mousedown", outside, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", placePanel);
    window.visualViewport?.addEventListener("resize", placePanel);
    window.visualViewport?.addEventListener("scroll", placePanel);
    return () => {
      document.removeEventListener("mousedown", outside, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", placePanel);
      window.visualViewport?.removeEventListener("resize", placePanel);
      window.visualViewport?.removeEventListener("scroll", placePanel);
    };
  }, [open, close, placePanel]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const key = event.key;
    if (!open) {
      if (key === "ArrowDown" || key === "ArrowUp") {
        event.preventDefault();
        setActive(0);
        setOpen(true);
      }
      return;
    }
    if (key === "ArrowDown") {
      event.preventDefault();
      if (filtered.length > 0) setActive((index) => Math.min(filtered.length - 1, index + 1));
    } else if (key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length > 0) setActive((index) => Math.max(0, index - 1));
    } else if (key === "Enter") {
      const hit = filtered[active];
      if (hit) {
        event.preventDefault();
        pick(hit);
      }
    } else if (key === "Escape") {
      event.preventDefault();
      close();
    } else if (key === "Tab") {
      close();
    }
  };

  return (
    <span className={`dd${open ? " open" : ""}`}>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-autocomplete="list"
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && filtered.length > 0 ? `${listId}-${active}` : undefined}
        maxLength={maxLength}
        placeholder={placeholder}
        value={value}
        autoComplete="off"
        onFocus={() => {
          setActive(0);
          setOpen(true);
        }}
        onClick={() => {
          setActive(0);
          setOpen(true);
        }}
        onChange={(event) => {
          onChange(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => close()}
      />
      {open ? (
        <span
          ref={panelRef}
          id={listId}
          className="dd-panel"
          role="listbox"
          style={style}
          onMouseDown={(event) => event.preventDefault()}
        >
          {filtered.length === 0 ? (
            <span className="dd-opt dd-sub">
              목록에 없는 전공이에요. 그대로 입력해도 저장돼요.
            </span>
          ) : (
            filtered.map((dept, index) => (
              <span
                key={dept.name}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={dept.name === value}
                className={`dd-opt dd-opt-row${dept.name === value ? " sel" : ""}${index === active ? " hi" : ""}`}
                onClick={() => pick(dept)}
                onMouseMove={() => setActive(index)}
              >
                <span>{dept.name}</span>
                <span className="dd-sub">
                  {dept.college}
                  {dept.school ? ` · ${dept.school}` : ""}
                </span>
              </span>
            ))
          )}
        </span>
      ) : null}
    </span>
  );
}
