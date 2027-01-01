import { MONEY_GAP, plainNumerals } from "@/lib/sentences";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { ReactNode } from "react";
import { Platform, Pressable, Switch, Text, View, type StyleProp, type TextProps, type TextStyle, type ViewStyle } from "react-native";

import { keepWords } from "~/lib/keep-words";
import { buzz } from "~/lib/phone";
import { useSize } from "~/size";
import { c, DISPLAY } from "~/theme";

type Size = "s" | "m" | "l" | "xl" | "xxl";
const SIZE: Readonly<Record<Size, TextStyle>> = {
  s: { fontSize: 13, lineHeight: 18 },
  m: { fontSize: 15, lineHeight: 22 },
  l: { fontSize: 17, lineHeight: 24 },
  xl: { fontSize: 22, lineHeight: 29 },
  xxl: { fontSize: 30, lineHeight: 38 },
};
/** 태블릿은 휴대폰보다 멀리 두고 본다 */
const BIGGER: Readonly<Record<Size, TextStyle>> = {
  s: { fontSize: 14.5, lineHeight: 20 },
  m: { fontSize: 16.5, lineHeight: 24 },
  l: { fontSize: 19, lineHeight: 27 },
  xl: { fontSize: 24, lineHeight: 32 },
  xxl: { fontSize: 34, lineHeight: 43 },
};

/** 이어 붙인 글자는 화면을 읽어 주는 기능이 더듬을 수 있어, 읽을 말은 원래 글로 따로 준다. 복사하는 글(copied)에는 섞이면 안 된다 */
function wordsOf(children: ReactNode, copied: boolean): { readonly children: ReactNode; readonly accessibilityLabel?: string } {
  const parts = [children].flat().filter((part) => part !== null && part !== undefined && typeof part !== "boolean");
  if (!parts.every((part) => typeof part === "string" || typeof part === "number")) return { children };
  const text = plainNumerals(parts.join(""));
  if (copied) return { children: text };
  const shown = text.replace(MONEY_GAP, "$1\u00a0");
  return Platform.OS === "android" && /[가-힣]/.test(text) ? { children: keepWords(shown), accessibilityLabel: text } : { children: shown };
}

/** 글자. title은 브랜드 글꼴이라 제목과 숫자에만 쓴다 */
export function Txt({
  size = "m",
  title,
  bold,
  color = c.ink,
  style,
  children,
  ...rest
}: TextProps & { readonly size?: Size; readonly title?: boolean; readonly bold?: boolean; readonly color?: string }) {
  const { two } = useSize();
  const weight: TextStyle = title ? { fontFamily: DISPLAY } : { fontWeight: bold ? "700" : "500" };
  return (
    <Text accessibilityRole={title ? "header" : undefined} lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.5} {...wordsOf(children, rest.selectable === true)} {...rest} style={[(two ? BIGGER : SIZE)[size], weight, { color }, style]} />
  );
}

export type IconName = Extract<SymbolViewProps["name"], object>;

/** 아이폰은 애플 아이콘, 안드로이드는 구글 아이콘으로 나온다. 화면을 읽어 주는 기능이 "벨"처럼 그림 이름까지 읽지 않게 숨긴다 */
export function Icon({ name, size = 22, color = c.primary }: { readonly name: IconName; readonly size?: number; readonly color?: string }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SymbolView name={name} size={size} tintColor={color} style={{ width: size, height: size }} />
    </View>
  );
}

/** 누를 수 있는 것. 누르면 살짝 줄고 짧게 떨린다 */
export function Press({
  label,
  onPress,
  children,
  style,
  selected,
  disabled,
  more = [],
}: {
  readonly label?: string;
  readonly onPress: () => void;
  readonly children: ReactNode;
  readonly style?: StyleProp<ViewStyle>;
  readonly selected?: boolean;
  readonly disabled?: boolean;
  /** 밀어서 하는 일. 화면을 읽어 주는 기능을 쓰면 밀 수 없으니 메뉴로도 할 수 있게 한다 */
  readonly more?: readonly { readonly label: string; readonly run: () => void }[];
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label === undefined ? undefined : plainNumerals(label)}
      accessibilityActions={more.map((item) => ({ name: item.label, label: item.label }))}
      onAccessibilityAction={({ nativeEvent }) => more.find((item) => item.label === nativeEvent.actionName)?.run()}
      accessibilityState={{ ...(selected === undefined ? {} : { selected }), ...(disabled ? { disabled } : {}) }}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        buzz("tap");
        onPress();
      }}
      style={({ pressed }) => [style, { opacity: pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
    >
      {children}
    </Pressable>
  );
}

export function Button({
  children,
  icon,
  tone = "primary",
  ...rest
}: {
  readonly children: string;
  readonly icon?: IconName;
  /** primary: 가장 중요한 하나 · light: 짙은 칸 위의 흰 단추 · quiet: 나머지 */
  readonly tone?: "primary" | "light" | "quiet";
  readonly onPress: () => void;
  readonly disabled?: boolean;
}) {
  const ink = rest.disabled ? c.muted : tone === "primary" ? c.inverse : c.primary;
  return (
    <Press
      {...rest}
      style={{
        minHeight: 48,
        paddingHorizontal: 18,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: 16,
        borderCurve: "continuous",
        backgroundColor: rest.disabled ? c.line : { primary: c.primary, light: c.surface, quiet: c.primarySoft }[tone],
      }}
    >
      {icon ? <Icon name={icon} size={19} color={ink} /> : null}
      <Txt size="m" bold color={ink}>
        {children}
      </Txt>
    </Press>
  );
}

export function Pill({ children, tone = "soft" }: { readonly children: string; readonly tone?: "hot" | "soft" | "ok" | "info" | "night" }) {
  const [back, ink] = { hot: [c.accent, c.ink], soft: [c.accentSoft, c.accentInk], ok: [c.okSoft, c.ok], info: [c.primarySoft, c.primary], night: ["rgba(255, 255, 255, 0.16)", c.inverse] }[tone] as [string, string];
  return (
    <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: back }}>
      <Txt size="s" bold color={ink} style={{ fontVariant: ["tabular-nums"] }}>
        {children}
      </Txt>
    </View>
  );
}

/** 켜고 끄는 단추. activeThumbColor는 PC 미리보기에서만 쓰인다(휴대폰은 원래 흰색) */
export function Toggle({ label, on, onChange }: { readonly label: string; readonly on: boolean; readonly onChange: (on: boolean) => void }) {
  return <Switch accessibilityLabel={label} value={on} onValueChange={onChange} trackColor={{ true: c.primary, false: c.lineStrong }} thumbColor="#FFFFFF" {...({ activeThumbColor: "#FFFFFF" } as object)} />;
}

/** 여럿 중 하나를 고르는 줄 */
export function Chips<T extends string | number>({
  options,
  value,
  onChange,
  wrap = true,
}: {
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
  /** 옆으로 밀어 보는 칸 안에서는 줄을 바꾸지 않는다 */
  readonly wrap?: boolean;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: wrap ? "wrap" : "nowrap", gap: 8 }}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Press
            key={option.value}
            selected={on}
            onPress={() => onChange(option.value)}
            style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 15, borderRadius: 999, borderWidth: 1.5, borderColor: on ? c.primary : c.lineStrong, backgroundColor: on ? c.primary : c.surface }}
          >
            <Txt bold color={on ? c.inverse : c.ink}>
              {option.label}
            </Txt>
          </Press>
        );
      })}
    </View>
  );
}
