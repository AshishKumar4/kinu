import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { PLANE, serverUrl, uploadHref, useAsyncResource } from 'kinu';
import { Code } from '~/chat/Code';
import { Markdown } from '~/chat/Markdown';
import { languageOf, nameOf } from '~/look/format';
import { Loaded, Page, Trouble } from '~/look/Page';
import { Button, IconButton, useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { SPACE, usePalette } from '~/look/theme';
import { lookAt } from '~/parts/look-at';
import { useWorkspace } from '~/workspace/Workspace';

const PICTURE = /\.(png|jpe?g|gif|webp|avif|heic)$/iu;

const OTHER = /\.(pdf|zip|tar|gz|mp4|mov|mp3|wav|docx?|xlsx?|pptx?|ttf|woff2?|wasm|bin)$/iu;

/** A file as one reads it: its words, its picture, or the phone's own viewer for what only that can show. */
export default function OneFile() {
  const { path, reference } = useLocalSearchParams<{ path?: string; reference?: string }>();
  const { rpc, name } = useWorkspace();
  const palette = usePalette();
  const file = path ?? reference ?? '';
  const [ratio, setRatio] = useState(1);
  const { act, busy, problem } = useAct();
  const read = !PICTURE.test(file) && !OTHER.test(file);
  const link = serverUrl(uploadHref(name, file));

  const { resource, reload } = useAsyncResource(useCallback(async () => {
    if (!read) return null;
    const text = await rpc('readExecutorFile', [PLANE, file]);

    if (text.error !== undefined) throw new Error(text.error);

    return text;
  }, [rpc, file, read]));

  const open = () => { act(() => lookAt(link, nameOf(file))); };

  return (
    <Page title={nameOf(file)} about={file} right={<IconButton name="share" label="Open or share this file" size={36} disabled={busy} onPress={open} />}>
      {problem !== null && <Trouble words={problem} />}
      <View style={{ paddingHorizontal: SPACE.edge }}>
        {PICTURE.test(file) && <Image source={{ uri: link }} contentFit="contain" onLoad={({ source }) => { setRatio(source.width / Math.max(1, source.height)); }} style={{ width: '100%', aspectRatio: Math.max(0.4, ratio), borderRadius: 16, backgroundColor: palette.fill }} accessibilityLabel={nameOf(file)} />}
        {OTHER.test(file) && <View style={{ gap: 16 }}><Text kind="body" ink="text2">Your iPhone can show this file.</Text><Button look="primary" size="large" label="Open it" busy={busy} onPress={open} /></View>}
        {read && (
          <Loaded from={resource} retry={reload}>
            {(text) => (text === null ? null : (
              <View style={{ gap: 12 }}>
                {text.truncated === true && <Text kind="quiet" ink="text3">Only the start of this file is shown.</Text>}
                {languageOf(file) === 'markdown' ? <Markdown text={text.content ?? ''} /> : <Code code={text.content ?? ''} language={languageOf(file)} />}
              </View>
            ))}
          </Loaded>
        )}
      </View>
    </Page>
  );
}
