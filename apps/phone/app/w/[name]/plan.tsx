import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAsyncResource } from 'kinu';
import { Markdown } from '~/chat/Markdown';
import { Bare } from '~/look/Field';
import { Loaded, Page } from '~/look/Page';
import { Button, useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { clear, SPACE, usePalette } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

/** A plan to read and decide: approve it, or say what to change. */
export default function Plan() {
  const { owner, id, revision } = useLocalSearchParams<{ owner: string; id: string; revision: string }>();
  const { rpc, refreshPendingActions } = useWorkspace();
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [words, setWords] = useState('');
  const { act, busy, problem } = useAct();

  const { resource, reload } = useAsyncResource(useCallback(async () => {
    const { plans } = await rpc('listWorkspaceWork', []);
    const found = plans.find((each) => each.owner.name === owner && each.plan.id === id && String(each.plan.revision) === revision);

    if (found === undefined) throw new Error('This plan is no longer here. A newer one may have replaced it.');

    return found;
  }, [rpc, owner, id, revision]));

  const plan = resource.status === 'ready' ? resource.value.plan : null;
  const open = plan?.status === 'pending';
  const changes = words.trim() !== '';

  const decide = () => {
    act(async () => {
      await rpc('decidePlanReview', [id, Number(revision), changes ? 'request_changes' : 'approve', changes ? words.trim() : undefined]);
      await refreshPendingActions();
      router.back();
    });
  };

  const foot = open && (
    <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
      <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: insets.bottom + 6, gap: 9, backgroundColor: palette.bg, borderTopWidth: 0.67, borderColor: palette.dash }}>
        {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
        <Bare label="What should change" value={words} onChangeText={setWords} multiline placeholder="What should change? Leave empty to approve." style={{ maxHeight: 130, minHeight: 46, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 23, borderWidth: 1, borderColor: clear(palette.text, 0.12), backgroundColor: palette.composerBg }} />
        <Button look="primary" size="large" label={changes ? 'Ask for these changes' : 'Approve'} icon={changes ? 'reply' : 'check'} busy={busy} onPress={decide} />
      </View>
    </KeyboardStickyView>
  );

  return (
    <Page title="Plan" about={resource.status === 'ready' ? `By ${resource.value.owner.title}` : undefined} foot={foot}>
      <Loaded from={resource} retry={reload}>
        {({ plan: read }) => (
          <View style={{ paddingHorizontal: SPACE.edge, paddingBottom: open ? 170 : 0, gap: 20 }}>
            <Markdown text={read.content} />
            {read.feedback !== null && read.feedback !== '' && <View style={{ gap: 5 }}><Text kind="label" ink="text3">You asked for</Text><Text kind="body" ink="text2">{read.feedback}</Text></View>}
          </View>
        )}
      </Loaded>
    </Page>
  );
}
