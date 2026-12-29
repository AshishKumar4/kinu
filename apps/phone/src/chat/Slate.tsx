import { useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Text } from '~/look/Text';
import { usePalette } from '~/look/theme';

/** A page an answer drew inside the chat, as tall as what it shows. It is the agent's own markup: it runs at no address, so
 *  it holds no cookie and nothing of Kinu answers it. */
export function Slate({ name, html, done }: { workspace: string; name: string; html: string; done: boolean; message: string }) {
  const palette = usePalette();
  const [height, setHeight] = useState(180);

  if (!done) return <View style={{ height: 120, borderRadius: 16, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' }}><Text kind="quiet" ink="text3">Drawing {name}…</Text></View>;

  const page = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{color-scheme:${palette.mode}}body{margin:0;font:15px -apple-system;color:${palette.text};background:transparent}</style>${html}
<script>new ResizeObserver(()=>window.ReactNativeWebView?.postMessage(String(document.documentElement.scrollHeight))).observe(document.documentElement)</script>`;

  return (
    <View style={{ height, borderRadius: 16, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 0.67, borderColor: palette.border, backgroundColor: palette.surface }}>
      <WebView source={{ html: page }} incognito sharedCookiesEnabled={false} originWhitelist={['about:*']} scrollEnabled={false} style={{ backgroundColor: 'transparent' }} onMessage={({ nativeEvent }) => { setHeight(Math.min(900, Math.max(60, Number(nativeEvent.data)))); }} />
    </View>
  );
}
