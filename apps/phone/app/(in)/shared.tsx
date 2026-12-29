import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef } from 'react';
import { ActivityIndicator, Share, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ears, useHead } from '~/look/Ears';
import { IconButton } from '~/look/Press';
import { usePalette } from '~/look/theme';
import { detachPromise } from 'kinu';

/** Something another person shares, on Kinu's own page for it. */
export default function Shared() {
  const { url } = useLocalSearchParams<{ url: string; title?: string }>();
  const palette = usePalette();
  const router = useRouter();
  const { height } = useHead();
  const page = useRef<WebView<object>>(null);

  return (
    <View style={{ flex: 1, backgroundColor: palette.bg, paddingTop: height }}>
      <WebView ref={page} source={{ uri: url }} sharedCookiesEnabled allowsBackForwardNavigationGestures allowsInlineMediaPlayback startInLoadingState renderLoading={() => <ActivityIndicator color={palette.accent} style={{ position: 'absolute', inset: 0 }} />} style={{ flex: 1, backgroundColor: palette.bg }} />
      <Ears left={<IconButton name="close" label="Close" size={36} color={palette.text} onPress={() => { router.back(); }} />} right={<IconButton name="share" label="Share its address" size={36} onPress={() => { detachPromise(() => Share.share({ url, message: url })); }} />} />
    </View>
  );
}
