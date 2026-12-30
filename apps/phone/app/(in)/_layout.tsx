import { Stack } from 'expo-router';
import { WorkspaceRosterProvider } from 'kinu';
import { useFollowedTheme } from '~/look/follow-theme';
import { usePalette } from '~/look/theme';
import { useServer } from '~/session/server';

/** Everything of the person signed in: no screen in here draws before there is one. The space beside the island is the app's. */
export default function In() {
  const palette = usePalette();

  useFollowedTheme();

  return (
    <WorkspaceRosterProvider key={useServer()}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bg }, fullScreenGestureEnabled: true, freezeOnBlur: true, statusBarHidden: true }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="new" options={{ presentation: 'modal' }} />
      </Stack>
    </WorkspaceRosterProvider>
  );
}
