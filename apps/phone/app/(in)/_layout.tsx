import { Stack } from 'expo-router';
import { WorkspaceRosterProvider } from 'kinu';
import { usePalette } from '~/look/theme';
import { useServer } from '~/session/server';

/** Everything of the person signed in: no screen in here draws before there is one. */
export default function In() {
  const palette = usePalette();

  return (
    <WorkspaceRosterProvider key={useServer()}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bg }, fullScreenGestureEnabled: true, freezeOnBlur: true }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="new" options={{ presentation: 'modal' }} />
      </Stack>
    </WorkspaceRosterProvider>
  );
}
