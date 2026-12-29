import '~/start';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { Fragment, useEffect } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { detachPromise } from 'kinu';
import { usePalette } from '~/look/theme';
import { useServer } from '~/session/server';
import { useComingsAndGoings } from '~/session/on-phone';

SplashScreen.setOptions({ duration: 260, fade: true });

/** The router knows the phone's safe areas, and gives a browser none. */
const Room = Platform.OS === 'web' ? SafeAreaProvider : Fragment;

export default function App() {
  const palette = usePalette();
  const server = useServer();

  useComingsAndGoings();

  useEffect(() => { detachPromise(() => SystemUI.setBackgroundColorAsync(palette.bg)); }, [palette.bg]);

  const base = palette.mode === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: palette.bg }}>
      <KeyboardProvider>
        <ThemeProvider value={{ ...base, colors: { ...base.colors, background: palette.bg, card: palette.bg, primary: palette.accent, text: palette.text, border: palette.border } }}>
          <StatusBar style={palette.mode === 'dark' ? 'light' : 'dark'} hidden />
          <Room>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.bg }, animation: 'fade' }}>
              <Stack.Protected guard={server !== null}><Stack.Screen name="(in)" /></Stack.Protected>
              <Stack.Protected guard={server === null}><Stack.Screen name="sign-in" /></Stack.Protected>
            </Stack>
          </Room>
        </ThemeProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
