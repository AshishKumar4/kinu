import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { account, useAsyncResource } from 'kinu';
import { Field, Search } from '~/look/Field';
import { Empty, Group, Item, Loaded, Page } from '~/look/Page';
import { Button, IconButton, useAct } from '~/look/Press';
import { Sheet } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { proposalText, shownValue } from '~/parts/remembered';

interface Editing { readonly key: string; readonly value: string; readonly kept: boolean }


export default function Memory() {
  const { resource, reload } = useAsyncResource(useCallback(() => account.getAccountMemory(), []));
  const [find, setFind] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [note, setNote] = useState<{ readonly id: string; readonly text: string } | null>(null);
  const { act, busy, problem } = useAct();
  const has = (...words: string[]) => words.join(' ').toLowerCase().includes(find.trim().toLowerCase());

  const change = <T,>(work: () => Promise<T>) => { act(async () => { await work(); setEditing(null); setNote(null); reload(); }); };

  return (
    <Page title="Memory" about="What every workspace of yours starts with." onRefresh={reload} right={<IconButton name="plus" label="Add a fact" size={36} onPress={() => { setEditing({ key: '', value: '', kept: false }); }} />}>
      <Search label="Search memory" value={find} onChange={setFind} />
      <Loaded from={resource} retry={reload}>
        {({ facts, notes, pending }) => (
          <>
            {pending.length > 0 && (
              <Group title="Waits for your word">
                {pending.map(({ id, proposal }) => (
                  <View key={id} style={{ padding: 15, gap: 11 }}>
                    <Text kind="body" selectable>{proposalText(proposal)}</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}><Button look="primary" label="Remember" disabled={busy} style={{ flex: 1 }} onPress={() => { change(() => account.decideAccountMemory(id, 'accept')); }} /><Button look="quiet" label="Decline" disabled={busy} onPress={() => { change(() => account.decideAccountMemory(id, 'decline')); }} /></View>
                  </View>
                ))}
              </Group>
            )}
            {facts.some(({ key, value }) => has(key, shownValue(value))) && <Group title="Facts">{facts.filter(({ key, value }) => has(key, shownValue(value))).map(({ key, value }) => <Item key={key} title={key} about={shownValue(value)} aboutLines={4} onPress={() => { setEditing({ key, value: shownValue(value), kept: true }); }} />)}</Group>}
            {notes.some(({ content }) => has(content)) && <Group title="Notes">{notes.filter(({ content }) => has(content)).map(({ id, content }) => <Item key={id} title={content.replace(/^[\s#*-]+/u, '').split('\n')[0] ?? 'Note'} about={content.split('\n').slice(1).join(' ').trim()} onPress={() => { setNote({ id, text: content }); }} />)}</Group>}
            {facts.length + notes.length + pending.length === 0 && <Empty icon="memory" words="Agents ask before they remember something about you. You can add facts yourself." />}
          </>
        )}
      </Loaded>
      <Sheet open={editing !== null} onClose={() => { setEditing(null); }} title={editing?.kept === true ? editing.key : 'Add a fact'}>
        {editing !== null && (
          <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 12 }}>
            {!editing.kept && <Field label="What it is about" value={editing.key} onChangeText={(key) => { setEditing({ ...editing, key }); }} placeholder="What it is about" autoFocus />}
            <Field label="What to remember" value={editing.value} onChangeText={(value) => { setEditing({ ...editing, value }); }} placeholder="What to remember" multiline style={{ minHeight: 90 }} />
            {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
            <Button look="primary" size="large" label="Save" busy={busy} disabled={editing.key.trim() === '' || editing.value.trim() === ''} onPress={() => { change(() => account.putAccountFact(editing.key.trim(), editing.value.trim())); }} />
            {editing.kept && <Button look="danger" label="Forget it" disabled={busy} onPress={() => { change(() => account.forgetAccountFact(editing.key)); }} />}
          </View>
        )}
      </Sheet>
      <Sheet open={note !== null} onClose={() => { setNote(null); }} title="Note">
        {note !== null && <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 14 }}><Text kind="body" selectable>{note.text}</Text><Button look="danger" label="Forget it" disabled={busy} onPress={() => { change(() => account.forgetAccountNote(note.id)); }} /></View>}
      </Sheet>
    </Page>
  );
}
