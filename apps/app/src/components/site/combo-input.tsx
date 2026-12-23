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
 * 글자를 치면 아래에 고를 것이 뜨는 입력 칸. 브라우저 기본 <datalist> 대신 쓴다.
 * (<datalist>는 모양을 못 바꾸고, 목록이 길면 화면을 통째로 덮는다.)
 * - 목록에 없는 글자도 그대로 입력할 수 있다. 거르고 줄 세우는 일은 쓰는 쪽이 한다.
 * - Dropdown과 같은 `.dd` / `.dd-panel`을 화면 기준(fixed)으로 띄워 카드·대화상자 밖으로 잘리지 않는다.
 */

export type ComboOption = {
  /** 고르면 칸에 들어가는 글자 */
  readonly label: string;
  /** 옆이나 아래에 작게 붙는 설명 */
  readonly sub?: string;
};

const PANEL_MAX = 320;
/** 한 줄짜리 목록은 칸이 아주 넓어도 이만큼만 펼친다(이름과 설명이 멀어지지 않게) */
const INLINE_PANEL_WIDTH = 480;

export function ComboInput({
  value,
  onChange,
  options,
  emptyText,
  onPick,
  onEnter,
  inline = false,
  placeholder,
  maxLength,
  id,
  ariaLabel,
}: {
  readonly value: string;
  readonly onChange: (next: string) => void;
  /** 지금 글자에 맞게 이미 거른 목록 */
  readonly options: readonly ComboOption[];
  /** 맞는 것이 없을 때 목록 자리에 적는 말 */
  readonly emptyText: string;
  /** 목록에서 하나를 골랐을 때만(직접 입력은 제외) */
  readonly onPick?: (label: string) => void;
  /** 고를 것이 없거나 이미 다 적었을 때 Enter */
  readonly onEnter?: () => void;
  /** 설명을 이름 옆 한 줄에 둔다 */
  readonly inline?: boolean;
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
    // 한 줄짜리는 폭을 정해 둔다. 안 그러면 글자를 칠 때마다 가장 긴 이름에 맞춰 폭이 바뀐다
    const inlineWidth = Math.min(Math.max(rect.width, 260), INLINE_PANEL_WIDTH, window.innerWidth - 16);
    const minWidth = inline ? inlineWidth : rect.width;
    const width = inline ? inlineWidth : Math.max(minWidth, panel.offsetWidth);
    let left = rect.left;
    if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - width);
    setStyle({
      left,
      top: up ? Math.max(8, rect.top - height - 6) : rect.bottom + 6,
      minWidth,
      maxWidth: inline ? inlineWidth : Math.min(440, window.innerWidth - 16),
      maxHeight,
    });
  }, [inline]);

  const close = useCallback(() => {
    setOpen(false);
    setStyle({ left: 0, top: 0, visibility: "hidden" });
  }, []);

  const show = () => {
    setActive(0);
    setOpen(true);
  };

  const pick = (option: ComboOption) => {
    onChange(option.label);
    close();
    onPick?.(option.label);
  };

  useLayoutEffect(() => {
    if (open) placePanel();
  }, [open, options, placePanel]);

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
    if (key === "Enter") {
      // 한글을 조합하는 중의 Enter는 글자를 끝내는 것이라 고르기로 보지 않는다
      if (event.nativeEvent.isComposing) return;
      const hit = open ? options[active] : undefined;
      if (hit && hit.label !== value.trim()) {
        event.preventDefault();
        pick(hit);
      } else if (onEnter) {
        event.preventDefault();
        close();
        onEnter();
      } else if (hit) {
        event.preventDefault();
        pick(hit);
      }
      return;
    }
    if (!open) {
      if (key === "ArrowDown" || key === "ArrowUp") {
        event.preventDefault();
        show();
      }
      return;
    }
    if (key === "ArrowDown") {
      event.preventDefault();
      if (options.length > 0) setActive((index) => Math.min(options.length - 1, index + 1));
    } else if (key === "ArrowUp") {
      event.preventDefault();
      if (options.length > 0) setActive((index) => Math.max(0, index - 1));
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
        aria-activedescendant={open && options.length > 0 ? `${listId}-${active}` : undefined}
        maxLength={maxLength}
        placeholder={placeholder}
        value={value}
        autoComplete="off"
        onFocus={show}
        onClick={show}
        onChange={(event) => {
          onChange(event.target.value);
          show();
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
          aria-label={ariaLabel}
          style={style}
          onMouseDown={(event) => event.preventDefault()}
          // <label> 안에 있으면 누른 것이 입력 칸으로 넘어가 목록이 다시 열린다
          onClick={(event) => event.preventDefault()}
        >
          {options.length === 0 ? (
            <span className="dd-opt dd-sub">{emptyText}</span>
          ) : (
            options.map((option, index) => (
              <span
                key={option.label}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={option.label === value}
                className={`dd-opt ${inline ? "dd-opt-line" : "dd-opt-row"}${option.label === value ? " sel" : ""}${index === active ? " hi" : ""}`}
                onClick={() => pick(option)}
                onMouseMove={() => setActive(index)}
              >
                <span>{option.label}</span>
                {option.sub ? <span className="dd-sub">{option.sub}</span> : null}
              </span>
            ))
          )}
        </span>
      ) : null}
    </span>
  );
}
