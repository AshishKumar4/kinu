import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { detachPromise, PREVIEW_ENTRY_PATH, serverUrl, slatePreview, useAsyncResource } from 'kinu';
import { Ears, useHead } from '~/look/Ears';
import { Trouble } from '~/look/Page';
import { IconButton } from '~/look/Press';
import { Text } from '~/look/Text';
import { usePalette } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

/** An app the workspace made, on the whole screen. Kinu's own address lets its owner in and sends them on to it. */
export default function OneApp() {
  const { slate, title, url } = useLocalSearchParams<{ slate: string; title?: string; url?: string }>();
  const { rpc } = useWorkspace();
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useHead();
  const page = useRef<WebView<object>>(null);
  const [back, setBack] = useState(false);

  const { resource, reload } = useAsyncResource(useCallback(async () => {
    if (url !== undefined) return { url, title, broken: undefined };
    const read = slatePreview(slate, await rpc('previewSlate', [slate]));

    if ('refusal' in read) throw new Error(read.refusal);

    return read.preview;
  }, [rpc, slate, title, url]));

  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <View style={{ flex: 1, paddingTop: height }}>
        {resource.status === 'loading' && <ActivityIndicator color={palette.accent} style={{ flex: 1 }} />}
        {resource.status === 'error' && <Trouble words={resource.message} retry={reload} />}
        {resource.status === 'ready' && (
          <>
            {resource.value.broken !== undefined && <Text kind="quiet" ink="warning" style={{ padding: 12 }}>Its newest version does not build. This is the last one that did.</Text>}
            <WebView ref={page} source={{ uri: serverUrl(`${PREVIEW_ENTRY_PATH}?to=${encodeURIComponent(resource.value.url)}`) }} sharedCookiesEnabled allowsBackForwardNavigationGestures allowsInlineMediaPlayback pullToRefreshEnabled
              onNavigationStateChange={({ canGoBack }) => { setBack(canGoBack); }} startInLoadingState renderLoading={() => <ActivityIndicator color={palette.accent} style={{ position: 'absolute', inset: 0 }} />}
              style={{ flex: 1, backgroundColor: palette.bg }} contentInset={{ bottom: insets.bottom }} />
          </>
        )}
      </View>
      <Ears left={<IconButton name={back ? 'back' : 'close'} label={back ? 'Back in this app' : 'Close'} size={36} color={palette.text} onPress={() => { if (back) page.current?.goBack(); else router.back(); }} />}
        right={<View style={{ flexDirection: 'row' }}><IconButton name="retry" label="Reload" size={36} onPress={() => { page.current?.reload(); }} />{resource.status === 'ready' && <IconButton name="share" label="Share its address" size={36} onPress={() => { detachPromise(() => Share.share({ url: resource.value.url, message: resource.value.url })); }} />}</View>} />
    </View>
  );
}
