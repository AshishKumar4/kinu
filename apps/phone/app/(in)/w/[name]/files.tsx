import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Share } from 'react-native';
import { detachPromise, PLANE, serverUrl, uploadAttachment, uploadHref, useAsyncResource, useReloadWhenMoved } from 'kinu';
import { pickFiles } from '~/chat/pick';
import { nameOf } from '~/look/format';
import { Empty, Loaded, Page, Trouble } from '~/look/Page';
import { IconButton, useAct } from '~/look/Press';
import { Sheet, SheetRow } from '~/look/Sheet';
import { Folder, type Entry } from '~/parts/Folder';
import { useWorkspace } from '~/workspace/Workspace';

export default function Files() {
  const { path = '' } = useLocalSearchParams<{ path?: string }>();
  const router = useRouter();
  const { rpc, name, changesMoved } = useWorkspace();
  const [held, setHeld] = useState<Entry | null>(null);
  const { act, busy, problem } = useAct();

  const { resource, reload } = useAsyncResource(useCallback(async () => {
    const page = await rpc('getExecutorFiles', [PLANE, path, {}]);

    if (page.error !== undefined) throw new Error(page.error);

    return page;
  }, [rpc, path]));

  useReloadWhenMoved(changesMoved, reload);

  const at = (base: string | undefined, entry: Entry) => `${(base ?? path).replace(/\/$/u, '')}/${entry.name}`;

  const upload = () => {
    act(async () => {
      const files = await pickFiles();

      for (const file of files) await uploadAttachment(name, file, { signal: new AbortController().signal, sent: () => {} });

      if (files.length > 0) router.push({ pathname: '/w/[name]/files', params: { name, path: '/uploads' } });
    });
  };

  const base = resource.status === 'ready' ? resource.value.path : undefined;

  return (
    <Page title={path === '' ? 'Files' : nameOf(path)} {...(path !== '' && { about: path })} onRefresh={reload} right={<IconButton name="plus" label="Upload files" size={36} disabled={busy} onPress={upload} />}>
      {problem !== null && <Trouble words={problem} />}
      <Loaded from={resource} retry={reload}>
        {({ entries = [], path: listed }) => (entries.length === 0
          ? <Empty icon="folder" words="This folder is empty." />
          : <Folder entries={entries.map((entry) => ({ name: entry.name, type: entry.type, ...(entry.size !== undefined && { size: entry.size }), ...(entry.mtimeMs !== undefined && { at: entry.mtimeMs }) }))}
            onOpen={(entry) => { router.push({ pathname: entry.type === 'dir' ? '/w/[name]/files' : '/w/[name]/file', params: { name, path: at(listed, entry) } }); }} onHold={setHeld} />)}
      </Loaded>
      <Sheet open={held !== null} onClose={() => { setHeld(null); }} title={held?.name}>
        {held?.type === 'file' && <SheetRow icon="share" label="Share its address" onPress={() => { const link = serverUrl(uploadHref(name, at(base, held))); setHeld(null); detachPromise(() => Share.share({ url: link, message: link })); }} />}
        <SheetRow icon="trash" label="Delete" danger onPress={() => {
          if (held === null) return;
          act(async () => {
            const gone = await rpc('deleteExecutorFile', [PLANE, at(base, held)]);

            if ('error' in gone) throw new Error(gone.error);
            setHeld(null);
            reload();
          });
        }} />
      </Sheet>
    </Page>
  );
}
