import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";

/**
 * 받은 디자인(장학금_AI_매니저.html)의 둥근 드롭다운(.dd)을 옮긴 것. 기본 <select> 대신 쓴다.
 * - 버튼을 누르거나 ↓·↑·Enter·Space로 열고, ↑↓·Home·End로 고르고, Enter·Space로 정하고, Esc·Tab으로 닫는다.
 * - 글자를 누르면 그 글자로 시작하는 항목으로 간다. 바깥을 누르면 닫히고, 화면을 굴리면 따라 움직인다.
 * - 목록은 화면 기준(fixed)으로 띄워 카드나 대화상자 밖으로 잘리지 않게 한다.
 *   (조상에 transform이 남으면 기준이 바뀌므로, 사이트 CSS의 애니메이션은 끝에 transform: none으로 둔다.)
 * - <label> 안에 두면 이름표를 눌러도 열린다(button은 label로 이름을 받을 수 있다).
 */

export type DropdownOption = { readonly value: string; readonly label: string };

type DropdownProps = {
  readonly options: readonly DropdownOption[];
  /** 값을 바깥에서 관리할 때 */
  readonly value?: string;
  /** 값을 안에서 관리할 때 처음 값(form 안에서 name과 함께 쓴다) */
  readonly defaultValue?: string;
  readonly onChange?: (value: string) => void;
  readonly id?: string;
  /** form 제출용 숨은 입력 이름 */
  readonly name?: string;
  readonly required?: boolean;
  /** 글자 폭만큼만 차지한다 */
  readonly auto?: boolean;
  readonly "aria-describedby"?: string;
  readonly "aria-invalid"?: boolean;
  /** 이름표(<label>)가 없을 때 쓴다. 고른 값도 함께 읽어 준다 */
  readonly "aria-label"?: string;
};

const PANEL_MAX = 320;

export function Dropdown({
  options,
  value,
  defaultValue,
  onChange,
  id,
  name,
  required,
  auto,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  "aria-label": ariaLabel,
}: DropdownProps) {
  const [inner, setInner] = useState(defaultValue ?? options[0]?.value ?? "");
  const current = value ?? inner;
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === current),
  );
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selected);
  const [style, setStyle] = useState<CSSProperties>({ left: 0, top: 0, visibility: "hidden" });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const label = options.find((option) => option.value === current)?.label ?? "";

  const placePanel = useCallback(() => {
    const button = buttonRef.current;
    const panel = panelRef.current;
    if (!button || !panel) return;
    const rect = button.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 10;
    const above = rect.top - 10;
    const wanted = Math.min(panel.scrollHeight, PANEL_MAX);
    const up = wanted > below && above > below;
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

  const close = useCallback((focusButton: boolean) => {
    setOpen(false);
    setStyle({ left: 0, top: 0, visibility: "hidden" });
    if (focusButton) buttonRef.current?.focus();
  }, []);

  const openPanel = () => {
    setActive(selected);
    setOpen(true);
  };

  const pick = (index: number) => {
    const option = options[index];
    close(true);
    if (!option || option.value === current) return;
    if (value === undefined) setInner(option.value);
    onChange?.(option.value);
  };

  useLayoutEffect(() => {
    if (open) placePanel();
  }, [open, placePanel]);

  // 키보드로 옮긴 항목이 목록 밖이면 보이게 굴린다.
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
      if (target && !panelRef.current?.contains(target) && !buttonRef.current?.contains(target)) close(false);
    };
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (!target || !panelRef.current?.contains(target)) placePanel();
    };
    const onResize = () => close(false);
    const onDocKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      }
    };
    document.addEventListener("mousedown", outside, true);
    document.addEventListener("keydown", onDocKeyDown, true);
    window.addEventListener("scroll", onScroll, true);
    // 조상이 움직이며 나타나는 중에 열렸으면, 다 움직인 뒤 자리를 다시 맞춘다.
    document.addEventListener("transitionend", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", outside, true);
      document.removeEventListener("keydown", onDocKeyDown, true);
      window.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("transitionend", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, close, placePanel]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const key = event.key;
    if (!open) {
      if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") {
        event.preventDefault();
        openPanel();
      }
      return;
    }
    const last = options.length - 1;
    if (key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(last, index + 1));
    } else if (key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (key === "End") {
      event.preventDefault();
      setActive(last);
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      pick(active);
    } else if (key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (key === "Tab") {
      close(false);
    } else if (key.length === 1) {
      const letter = key.toLowerCase();
      for (let step = 1; step <= options.length; step += 1) {
        const index = (active + step) % options.length;
        if ((options[index]?.label ?? "").trim().toLowerCase().startsWith(letter)) {
          setActive(index);
          break;
        }
      }
    }
  };

  return (
    <span className={`dd${open ? " open" : ""}${auto ? " auto" : ""}`}>
      <button
        ref={buttonRef}
        type="button"
        id={id}
        className="dd-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-required={required || undefined}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        aria-label={ariaLabel ? `${ariaLabel} ${label}` : undefined}
        onClick={() => (open ? close(false) : openPanel())}
        onKeyDown={onKeyDown}
      >
        <span className="dd-lab">{label}</span>
        <svg className="dd-tri" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <path
            d="M3.5 6H16.5L10 16Z"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {name ? <input type="hidden" name={name} value={current} /> : null}
      {open ? (
        <span
          ref={panelRef}
          id={listId}
          className="dd-panel"
          role="listbox"
          aria-label={ariaLabel}
          style={style}
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => event.preventDefault()}
        >
          {options.map((option, index) => (
            <span
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option.value === current}
              className={`dd-opt${option.value === current ? " sel" : ""}${index === active ? " hi" : ""}`}
              onClick={() => pick(index)}
              onMouseMove={() => setActive(index)}
            >
              {option.label}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}
