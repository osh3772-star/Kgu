import { Tabs } from "expo-router/js-tabs";

import { Icon } from "~/components/ui";
import { hotCount } from "~/lib/today";
import { useOverview } from "~/overview";
import { TABS } from "~/tabs";
import { c } from "~/theme";

/** PC 미리보기용 탭 */
export default function TabLayout() {
  const hot = hotCount(useOverview());
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.primary, tabBarInactiveTintColor: c.muted, tabBarStyle: { height: 76, paddingTop: 6, paddingBottom: 14, backgroundColor: c.surface, borderTopColor: c.line }, tabBarLabelStyle: { fontSize: 12, fontWeight: "700" } }}>
      {TABS.map(({ name, label, sf, md }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{ title: label, ...(name === "index" && hot > 0 ? { tabBarBadge: hot } : {}), tabBarIcon: ({ focused }) => <Icon name={{ ios: sf, android: md, web: md }} size={26} color={focused ? c.primary : c.muted} /> }}
        />
      ))}
    </Tabs>
  );
}
