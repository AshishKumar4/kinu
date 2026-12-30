import { Image } from 'expo-image';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View, type TextStyle } from 'react-native';
import { serverUrl } from 'kinu';
import { Text, type TextKind } from '~/look/Text';
import { Icon } from '~/look/Icon';
import { MONO } from '~/look/Text';
import { SPACE, usePalette, type Palette } from '~/look/theme';
import { Code } from './Code';
import { useOpenLink } from './links';
import { markdownTree, type AnswerNode } from './markdown-tree';

interface Ink { readonly palette: Palette; readonly open: (url: string) => void; readonly kind: TextKind }

const HEADINGS: ReadonlyMap<number, TextStyle> = new Map([
  [1, { fontSize: 23, lineHeight: 29, letterSpacing: -0.5 }], [2, { fontSize: 20, lineHeight: 26, letterSpacing: -0.4 }], [3, { fontSize: 17.5, lineHeight: 24, letterSpacing: -0.3 }],
]);

function words(node: AnswerNode): string {
  return node.value ?? node.alt ?? (node.children ?? []).map(words).join('');
}

/** What sits inside a line of text. */
function inline(nodes: readonly AnswerNode[] | undefined, ink: Ink): ReactNode {
  const { palette } = ink;

  return (nodes ?? []).map((node, at): ReactNode => {
    switch (node.type) {
      case 'text': return node.value;
      case 'break': return '\n';
      case 'strong': return <Text key={at} kind={ink.kind} style={{ fontWeight: '600', color: palette.accentFg }}>{inline(node.children, ink)}</Text>;
      case 'emphasis': return <Text key={at} kind={ink.kind} style={{ fontStyle: 'italic' }}>{inline(node.children, ink)}</Text>;
      case 'delete': return <Text key={at} kind={ink.kind} style={{ textDecorationLine: 'line-through', color: palette.text3 }}>{inline(node.children, ink)}</Text>;
      case 'inlineCode': return <Text key={at} kind={ink.kind} style={{ fontFamily: MONO, fontSize: ink.kind === 'chat' ? 14.5 : 12.5, color: palette.accentFg, backgroundColor: palette.fill }}>{` ${node.value ?? ''} `}</Text>;

      case 'link': {
        const { url = '' } = node;

        return <Text key={at} kind={ink.kind} accessibilityRole="link" onPress={() => { ink.open(url); }} style={{ color: palette.info }}>{inline(node.children, ink)}</Text>;
      }

      case 'image': return <Text key={at} kind={ink.kind} ink="info" onPress={() => { ink.open(node.url ?? ''); }}>{node.alt ?? 'image'}</Text>;
      case 'html': return node.value?.replace(/<br\s*\/?>/giu, '\n').replace(/<[^>]*>/gu, '');
      default: return node.children === undefined ? node.value ?? null : <Text key={at} kind={ink.kind}>{inline(node.children, ink)}</Text>;
    }
  });
}

function Picture({ node, open }: { node: AnswerNode; open: (url: string) => void }) {
  const palette = usePalette();
  const [ratio, setRatio] = useState(1.6);
  const url = node.url ?? '';

  return (
    <View onTouchEnd={() => { open(url); }} accessibilityLabel={node.alt ?? 'picture'} accessibilityRole="image">
      <Image source={{ uri: serverUrl(url) }} contentFit="contain" transition={120} onLoad={({ source }) => { setRatio(source.width / Math.max(1, source.height)); }}
        style={{ width: '100%', aspectRatio: Math.max(0.6, ratio), borderRadius: 13, backgroundColor: palette.fill }} />
    </View>
  );
}

/** A column is as wide as its words ask, within a phone's reason. Narrow tables fill the line; wide ones scroll. */
function Table({ node, ink }: { node: AnswerNode; ink: Ink }) {
  const { palette } = ink;
  const { width: screen } = useWindowDimensions();
  const rows = node.children ?? [];
  const room = screen - SPACE.edge * 2;
  const columns = Math.max(...rows.map((row) => row.children?.length ?? 0));

  const widths = Array.from({ length: columns }, (_, column) => {
    const longest = Math.max(...rows.map((row, at) => {
      const cell = row.children?.[column];

      return cell === undefined ? 0 : Math.max(...words(cell).split('\n').map((line) => line.length)) * (at === 0 ? 7.6 : 7.2);
    }));

    return Math.min(230, Math.max(54, longest + 26));
  });

  const asked = widths.reduce((sum, each) => sum + each, 0);
  const stretch = asked < room ? room / asked : 1;

  const grid = (
    <View style={{ borderRadius: 13, borderCurve: 'continuous', overflow: 'hidden', borderWidth: 0.67, borderColor: palette.border, backgroundColor: palette.surface }}>
      {rows.map((row, at) => (
        <View key={at} style={{ flexDirection: 'row', borderTopWidth: at === 0 ? 0 : 0.67, borderColor: palette.dash, backgroundColor: at === 0 ? palette.fill : undefined }}>
          {widths.map((width, column) => {
            const align = node.align?.[column];

            return (
              <View key={column} style={{ width: width * stretch, paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text kind={at === 0 ? 'label' : 'quiet'} ink={at === 0 ? 'accentFg' : 'text'} selectable style={{ textAlign: align === 'right' || align === 'center' ? align : 'left', fontVariant: ['tabular-nums'] }}>
                  {inline(row.children?.[column]?.children, { ...ink, kind: at === 0 ? 'label' : 'quiet' })}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );

  return asked <= room ? grid : (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -SPACE.edge }} contentContainerStyle={{ paddingHorizontal: SPACE.edge }}>{grid}</ScrollView>
  );
}

function List({ node, ink, depth }: { node: AnswerNode; ink: Ink; depth: number }) {
  const { palette } = ink;
  const bullet = depth === 0 ? '•' : '◦';

  return (
    <View style={{ gap: 7 }}>
      {(node.children ?? []).map((item, at) => (
        <View key={at} style={{ flexDirection: 'row' }}>
          <View style={{ width: node.ordered === true ? 27 : 19, paddingTop: item.checked == null ? 0 : 4 }}>
            {item.checked == null
              ? <Text kind={ink.kind} style={{ color: palette.accent, fontWeight: node.ordered === true ? '500' : '700', fontVariant: ['tabular-nums'] }}>{node.ordered === true ? `${String((node.start ?? 1) + at)}.` : bullet}</Text>
              : <Icon name={item.checked ? 'done' : 'clock'} size={14} color={item.checked ? palette.success : palette.text3} />}
          </View>
          <View style={{ flex: 1, gap: 7 }}>{blocks(item.children, ink, depth + 1)}</View>
        </View>
      ))}
    </View>
  );
}

function blocks(nodes: readonly AnswerNode[] | undefined, ink: Ink, depth = 0): ReactNode {
  const { palette } = ink;

  return (nodes ?? []).map((node, at): ReactNode => {
    switch (node.type) {
      case 'paragraph': {
        const [only] = node.children ?? [];

        if (node.children?.length === 1 && only?.type === 'image') return <Picture key={at} node={only} open={ink.open} />;

        return <Text key={at} kind={ink.kind} selectable>{inline(node.children, ink)}</Text>;
      }

      case 'heading': return <Text key={at} kind={ink.kind} accessibilityRole="header" selectable style={[HEADINGS.get(Math.min(3, node.depth ?? 3)), { fontWeight: '700', color: palette.accentFg, marginTop: at === 0 ? 0 : 8 }]}>{inline(node.children, ink)}</Text>;
      case 'code': return <Code key={at} code={node.value ?? ''} language={node.lang ?? ''} />;
      case 'list': return <List key={at} node={node} ink={ink} depth={depth} />;
      case 'table': return <Table key={at} node={node} ink={ink} />;
      case 'thematicBreak': return <View key={at} style={{ height: 0.67, backgroundColor: palette.border, marginVertical: 6 }} />;
      case 'blockquote': return <View key={at} style={{ borderLeftWidth: 2.5, borderColor: palette.accent, paddingLeft: 13, gap: 7, opacity: 0.86 }}>{blocks(node.children, ink, depth)}</View>;
      case 'html': case 'definition': case 'footnoteDefinition': return null;
      default: return <View key={at} style={{ gap: 8 }}>{blocks(node.children, ink, depth)}</View>;
    }
  });
}

export const Markdown = memo(function Markdown({ text, kind = 'chat' }: { text: string; kind?: TextKind }) {
  const palette = usePalette();
  const open = useOpenLink();
  const tree = useMemo(() => markdownTree(text), [text]);

  return <View style={{ gap: 11 }}>{blocks(tree.children, { palette, open, kind })}</View>;
});
