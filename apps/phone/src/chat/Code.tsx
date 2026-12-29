import * as Clipboard from 'expo-clipboard';
import { memo, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { feel } from '~/look/feel';
import { Icon } from '~/look/Icon';
import { Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { usePalette, type Palette } from '~/look/theme';
import { highlight, type Shade } from './highlight';
import { detachPromise } from 'kinu';

/** Lines a block shows before it is asked for all of them. */
const SHOWN = 24;

export function shadeOf(palette: Palette, shade: Shade): string {
  switch (shade) {
    case 'plain': return palette.text;
    case 'added': return palette.success;
    case 'removed': return palette.danger;
    case 'place': return palette.info;
    case 'keyword': case 'string': case 'number': case 'type': case 'call': case 'comment': case 'mark': return palette[shade];
  }
}

export function useCopied(text: string) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    detachPromise(() => Clipboard.setStringAsync(text));
    feel.done();
    setCopied(true);
    setTimeout(() => { setCopied(false); }, 1400);
  };

  return { copied, copy };
}

/** `wrap`: for what is read, such as a tool's arguments; code keeps its lines and scrolls to the side. */
export const Code = memo(function Code({ code, language = '', wrap = false, head = true }: { code: string; language?: string; wrap?: boolean; head?: boolean }) {
  const palette = usePalette();
  const text = code.replace(/\n$/u, '');
  const lines = useMemo(() => highlight(text, language), [text, language]);
  const [whole, setWhole] = useState(false);
  const { copied, copy } = useCopied(text);
  const shown = whole ? lines : lines.slice(0, SHOWN);

  const body = (
    <Text kind="mono" selectable style={{ paddingHorizontal: 14, paddingVertical: 11 }}>
      {shown.map((line, at) => (
        <Text key={at} kind="mono">
          {line.map((token, place) => <Text key={place} kind="mono" style={{ color: shadeOf(palette, token.shade), fontStyle: token.shade === 'comment' ? 'italic' : 'normal' }}>{token.text}</Text>)}
          {at < shown.length - 1 ? '\n' : ''}
        </Text>
      ))}
    </Text>
  );

  return (
    <View style={{ borderRadius: 13, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: palette.sunken, borderWidth: 0.67, borderColor: palette.border }}>
      {head && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 14, height: 34, borderBottomWidth: 0.67, borderColor: palette.dash }}>
          <Text kind="meta" ink="text3" style={{ fontWeight: '500' }}>{language === '' ? 'text' : language}</Text>
          <Press onPress={copy} accessibilityLabel="Copy" hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 13, height: 34 }}>
            <Icon name={copied ? 'check' : 'copy'} size={12} color={copied ? palette.success : palette.text3} />
            <Text kind="meta" ink={copied ? 'success' : 'text3'}>{copied ? 'Copied' : 'Copy'}</Text>
          </Press>
        </View>
      )}
      {wrap ? body : <ScrollView horizontal showsHorizontalScrollIndicator={false} bounces={false}>{body}</ScrollView>}
      {lines.length > SHOWN && (
        <Press onPress={() => { setWhole(!whole); }} style={{ height: 38, alignItems: 'center', justifyContent: 'center', borderTopWidth: 0.67, borderColor: palette.dash }}>
          <Text kind="label" ink="text2">{whole ? 'Show less' : `Show all ${String(lines.length)} lines`}</Text>
        </Press>
      )}
    </View>
  );
});
