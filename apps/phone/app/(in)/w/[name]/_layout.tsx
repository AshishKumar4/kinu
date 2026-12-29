import { Stack, useLocalSearchParams } from 'expo-router';
import { usePalette } from '~/look/theme';
import { WorkspaceProvider } from '~/workspace/Workspace';

export const unstable_settings = { initialRouteName: 'index' };

export default function WorkspaceLayout() {
  const { name } = useLocalSearchParams<{ name: string }>();
  const palette = usePalette();

  return (
    <WorkspaceProvider key={name} name={name}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bg }, fullScreenGestureEnabled: true }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="parts" options={{ presentation: 'formSheet', sheetAllowedDetents: [0.72, 1], sheetGrabberVisible: true, sheetCornerRadius: 28, contentStyle: { backgroundColor: palette.overlay } }} />
      </Stack>
    </WorkspaceProvider>
  );
}
