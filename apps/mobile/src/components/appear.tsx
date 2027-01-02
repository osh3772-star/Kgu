import { useEffect, useState, type ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";

/**
 * 살짝 밀려 들어오며 나타난다. 투명하게 시작하지 않는다.
 * 전에는 Reanimated의 entering(FadeIn)을 썼는데, 안드로이드에서 가끔 효과가 시작되지 않아 달력의 날짜가 투명한 채로 남았다(2027-01-01 가상 기기에서 확인).
 * 이렇게 하면 효과가 안 돌아도 몇 픽셀 어긋날 뿐 내용은 보인다. 다시 나타나게 하려면 key를 바꾼다.
 */
export function Appear({ x = 0, y = 0, style, children }: { readonly x?: number; readonly y?: number; readonly style?: StyleProp<ViewStyle>; readonly children: ReactNode }) {
  const [left] = useState(() => new Animated.Value(1));
  useEffect(() => {
    const move = Animated.timing(left, { toValue: 0, duration: 180, useNativeDriver: true });
    move.start();
    return () => move.stop();
  }, [left]);
  const from = (distance: number) => left.interpolate({ inputRange: [0, 1], outputRange: [0, distance] });
  return <Animated.View style={[style, { transform: [{ translateX: from(x) }, { translateY: from(y) }] }]}>{children}</Animated.View>;
}
