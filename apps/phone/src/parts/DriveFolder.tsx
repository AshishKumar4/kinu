import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { drive, useAsyncResource } from 'kinu';
import { pickFiles } from '~/chat/pick';
import { Field } from '~/look/Field';
import { Empty, Loaded, Trouble } from '~/look/Page';
import { Button, useAct } from '~/look/Press';
import { Sheet, SheetRow } from '~/look/Sheet';
import { SPACE } from '~/look/theme';
import { Folder, type Entry } from './Folder';
import { lookAt } from './look-at';

/** One folder of the person's own Drive: what every workspace of theirs can reach. */
export function DriveFolder({ path }: { path: string }) {
  const router = useRouter();
  const { resource, reload } = useAsyncResource(useCallback(() => drive.listDrive(path), [path]));
  const [held, setHeld] = useState<Entry | null>(null);
  const [naming, setNaming] = useState<{ readonly kind: 'folder' | 'rename'; readonly name: string } | null>(null);
  const { act, busy, problem } = useAct();
  const at = (name: string) => `${path === '/' ? '' : path}/${name}`;

  const change = (work: () => Promise<void>) => {
    act(async () => {
      await work();
      setHeld(null);
      setNaming(null);
      reload();
    });
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: SPACE.edge - 4 }}>
        <Button label="Add files" icon="plus" busy={busy} onPress={() => { change(async () => { for (const file of await pickFiles()) await drive.uploadFile(at(file.name), file, { signal: new AbortController().signal, progress: () => {} }); }); }} />
        <Button label="New folder" icon="folder" onPress={() => { setNaming({ kind: 'folder', name: '' }); }} />
      </View>
      {problem !== null && <Trouble words={problem} />}
      <Loaded from={resource} retry={reload}>
        {({ entries }) => (entries.length === 0
          ? <Empty icon="folder" words="Nothing here yet. Files you add reach every workspace of yours." />
          : <Folder entries={entries.map(({ name, kind, size, mtimeMs }) => ({ name, type: kind === 'folder' ? 'dir' : 'file', size, at: mtimeMs }))} onHold={setHeld}
            onOpen={({ name, type }) => { if (type === 'dir') router.push({ pathname: '/drive/[...path]', params: { path: at(name).split('/').filter(Boolean) } }); else act(() => lookAt(drive.inlineUrl(at(name)), name)); }} />)}
      </Loaded>
      <Sheet open={held !== null && naming === null} onClose={() => { setHeld(null); }} title={held?.name}>
        <SheetRow icon="edit" label="Rename" onPress={() => { if (held !== null) setNaming({ kind: 'rename', name: held.name }); }} />
        <SheetRow icon="trash" label="Delete" danger onPress={() => { if (held !== null) change(() => drive.deleteEntry(at(held.name))); }} />
      </Sheet>
      <Sheet open={naming !== null} onClose={() => { setNaming(null); setHeld(null); }} title={naming?.kind === 'rename' ? 'Rename' : 'New folder'}>
        <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 14 }}>
          <Field label="Name" value={naming?.name ?? ''} onChangeText={(name) => { if (naming !== null) setNaming({ ...naming, name }); }} autoFocus autoCorrect={false} />
          <Button look="primary" size="large" label={naming?.kind === 'rename' ? 'Rename' : 'Make it'} busy={busy} disabled={naming === null || naming.name.trim() === ''}
            onPress={() => { if (naming === null) return; change(() => (naming.kind === 'rename' && held !== null ? drive.renameEntry(at(held.name), at(naming.name.trim())) : drive.makeFolder(at(naming.name.trim())))); }} />
        </View>
      </Sheet>
    </View>
  );
}
