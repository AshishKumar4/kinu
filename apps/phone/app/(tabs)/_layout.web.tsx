import { Tabs } from 'expo-router';
import { useRosterActivity } from 'kinu';
import { Icon, type IconName } from '~/look/Icon';
import { usePalette } from '~/look/theme';

const PLACES = [['index', 'Home', 'home'], ['library', 'Library', 'library'], ['mail', 'Mail', 'mail'], ['you', 'You', 'you']] as const satisfies readonly (readonly [string, string, IconName])[];

/** The places where the app is looked at in a browser, which has no tab bar of its own: at the bottom, as the phone's. */
export default function TabsInBrowser() {
  const palette = usePalette();
  const { decisions } = useRosterActivity();

  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: palette.accentFg, tabBarInactiveTintColor: palette.text3, tabBarLabelStyle: { fontSize: 10.5, fontWeight: '600' }, tabBarStyle: { position: 'absolute', bottom: 20, height: 56, borderRadius: 28, borderTopWidth: 0, paddingBottom: 6, paddingTop: 5, marginHorizontal: 52, backgroundColor: palette.overlay } }} safeAreaInsets={{ bottom: 0 }}>
      {PLACES.map(([name, title, icon]) => (
        <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color }) => <Icon name={icon} size={20} color={String(color)} />, ...(name === 'index' && decisions > 0 && { tabBarBadge: decisions }) }} />
      ))}
    </Tabs>
  );
}
