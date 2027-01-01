import { NativeTabs } from "expo-router/native-tabs";

import { hotCount } from "~/lib/today";
import { useOverview } from "~/overview";
import { TABS } from "~/tabs";
import { c } from "~/theme";

/** 휴대폰의 진짜 탭: 아이폰은 유리, 안드로이드는 머티리얼 모양으로 나온다 */
export default function TabLayout() {
  const hot = hotCount(useOverview());
  return (
    <NativeTabs tintColor={c.primary} backgroundColor={c.surface} indicatorColor={c.accentSoft} minimizeBehavior="onScrollDown" labelVisibilityMode="labeled">
      {TABS.map(({ name, label, sf, md }) => (
        <NativeTabs.Trigger key={name} name={name}>
          <NativeTabs.Trigger.Icon sf={sf} md={md} />
          <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
          {name === "index" && hot > 0 ? <NativeTabs.Trigger.Badge>{String(hot)}</NativeTabs.Trigger.Badge> : null}
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
