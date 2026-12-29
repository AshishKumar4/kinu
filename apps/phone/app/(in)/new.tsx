import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useWorkspaceRoster, workspaceDisplayTitle, type ShownAttachment } from 'kinu';
import { Composer } from '~/chat/Composer';
import { Foot } from '~/look/Foot';
import { IconButton, useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { SPACE, usePalette } from '~/look/theme';
import { carry } from '~/session/carried';

/** Says what one wants done; a workspace is made for it, and starts. */
export default function New() {
  const palette = usePalette();
  const router = useRouter();
  const roster = useWorkspaceRoster();
  const [words, setWords] = useState('');
  const [files, setFiles] = useState<readonly File[]>([]);
  const { act, busy, problem } = useAct();
  const shown: ShownAttachment[] = files.map((file, at) => ({ key: `${file.name}-${String(at)}`, file, name: file.name, mediaType: file.type, preview: null, state: { kind: 'held' } }));

  const start = () => {
    act(async () => {
      const { name } = await roster.create(words);

      carry(name, files);
      router.dismiss();
      router.push({ pathname: '/w/[name]', params: { name } });
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.bg }}>
      <View style={{ paddingHorizontal: SPACE.edge, paddingTop: 20, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text kind="hero">What should it do?</Text>
          <IconButton name="close" label="Close" size={36} ground={palette.fill} onPress={() => { router.back(); }} />
        </View>
        <Text kind="body" ink="text2">Kinu makes a workspace for it, with its own files and computer, and starts.</Text>
      </View>
      <Foot>
        <Composer draft={words} onDraft={setWords} placeholder="Research, build, fix, write…" autoFocus busy={busy} names={roster.entries.map(workspaceDisplayTitle)} attachments={shown}
          onAttach={(more) => { setFiles((was) => [...was, ...more]); }} onDetach={(at) => { setFiles((was) => was.filter((_, each) => each !== at)); }} onSend={() => { if (words.trim() !== '') start(); }}
          above={problem !== null && <Text kind="quiet" ink="danger" style={{ paddingHorizontal: 14 }}>{problem}</Text>} />
      </Foot>
    </View>
  );
}
