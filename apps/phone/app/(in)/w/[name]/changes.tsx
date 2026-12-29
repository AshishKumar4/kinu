import { useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { countOf, PLANE, useAsyncResource, useReloadWhenMoved, type FileDiff } from 'kinu';
import { nameOf } from '~/look/format';
import { Icon } from '~/look/Icon';
import { Empty, Loaded, Page } from '~/look/Page';
import { Button, Press, useAct } from '~/look/Press';
import { Sheet } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { clear, SPACE, usePalette } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

const LINES = 400;

const LINE = { add: { sign: '+', ink: 'text' }, del: { sign: '−', ink: 'text' }, ctx: { sign: ' ', ink: 'text2' }, hunk: { sign: ' ', ink: 'text3' } } as const;

function Lines({ file }: { file: FileDiff }) {
  const palette = usePalette();

  if (file.omitted !== undefined) return <Text kind="quiet" ink="text3" style={{ padding: 13 }}>{file.omitted === 'binary' ? 'Not a text file.' : 'Too large to compare here.'}</Text>;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ backgroundColor: palette.sunken }} contentContainerStyle={{ minWidth: '100%', paddingVertical: 7 }}>
      <View style={{ minWidth: '100%' }}>
        {file.lines.slice(0, LINES).map((line, at) => (
          <View key={at} style={{ paddingHorizontal: 13, backgroundColor: { add: clear(palette.success, 0.13), del: clear(palette.danger, 0.13), ctx: undefined, hunk: undefined }[line.kind] }}>
            <Text kind="mono" ink={LINE[line.kind].ink} style={{ lineHeight: 19 }}>{`${LINE[line.kind].sign} ${line.text}`}</Text>
          </View>
        ))}
        {(file.truncated === true || file.lines.length > LINES) && <Text kind="meta" ink="text3" style={{ padding: 13 }}>The rest is in the file.</Text>}
      </View>
    </ScrollView>
  );
}

function Changed({ file }: { file: FileDiff }) {
  const palette = usePalette();
  const [open, setOpen] = useState(false);
  const folder = file.path.slice(0, -nameOf(file.path).length);
  const ink = { added: palette.success, removed: palette.danger, changed: palette.info }[file.status];

  return (
    <View style={{ marginHorizontal: SPACE.edge - 4, borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: palette.surface }}>
      <Press look="row" onPress={() => { setOpen(!open); }} accessibilityState={{ expanded: open }} accessibilityLabel={`${file.path}, ${file.status}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 14, minHeight: 54, paddingVertical: 8 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: ink }} />
        <View style={{ flex: 1 }}><Text kind="row" numberOfLines={1} style={{ fontWeight: '500' }}>{nameOf(file.path)}</Text>{folder !== '' && <Text kind="meta" ink="text3" numberOfLines={1}>{folder}</Text>}</View>
        {file.added > 0 && <Text kind="label" ink="success" tabular>{`+${String(file.added)}`}</Text>}
        {file.removed > 0 && <Text kind="label" ink="danger" tabular>{`−${String(file.removed)}`}</Text>}
        <Icon name={open ? 'down' : 'next'} size={11} color={palette.text3} />
      </Press>
      {open && <Lines file={file} />}
    </View>
  );
}

export default function Changes() {
  const { rpc, changesMoved } = useWorkspace();
  const [asking, setAsking] = useState(false);
  const { act, busy, problem } = useAct();

  const { resource, reload } = useAsyncResource(useCallback(async () => {
    const diff = await rpc('getExecutorDiff', [PLANE]);

    if (diff.error !== undefined) throw new Error(diff.error);

    return diff;
  }, [rpc]));

  useReloadWhenMoved(changesMoved, reload);
  const files = resource.status === 'ready' ? resource.value.files : [];

  return (
    <Page title="Changes" onRefresh={reload} about={files.length === 0 ? undefined : `${countOf(files.length, 'file')} since the last mark`}>
      <Loaded from={resource} retry={reload}>
        {(diff) => (diff.files.length === 0
          ? <Empty icon="changes" words="Nothing has changed since the last mark." />
          : (
            <View style={{ gap: 9 }}>
              {diff.files.map((file) => <Changed key={file.path} file={file} />)}
              <Button label="Mark all as seen" icon="check" onPress={() => { setAsking(true); }} style={{ alignSelf: 'center', marginTop: 10 }} />
            </View>
          ))}
      </Loaded>
      <Sheet open={asking} onClose={() => { setAsking(false); }} title="Start from here?">
        <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 16 }}>
          <Text kind="body" ink="text2">Your files stay as they are. This list starts again, and shows only what changes from now on.</Text>
          {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
          <Button look="primary" size="large" label="Start from here" busy={busy} onPress={() => { act(async () => { await rpc('resetWorkspaceBaseline', []); setAsking(false); reload(); }); }} />
        </View>
      </Sheet>
    </Page>
  );
}
