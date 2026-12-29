import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { lastValue, mail, useAsyncResource } from 'kinu';
import { Field } from '~/look/Field';
import { Page, Trouble } from '~/look/Page';
import { Button, useAct } from '~/look/Press';
import { SPACE } from '~/look/theme';

const addresses = (words: string) => words.split(/[\s,;]+/u).filter(Boolean);

export default function Write() {
  const router = useRouter();
  const replying = useLocalSearchParams<{ thread?: string; path?: string; reply?: string; subject?: string; to?: string }>();
  const [to, setTo] = useState(replying.to ?? '');
  const [subject, setSubject] = useState(replying.subject === undefined ? '' : `Re: ${replying.subject.replace(/^re:\s*/iu, '')}`);
  const [text, setText] = useState('');
  const boxes = useAsyncResource(useCallback(() => mail.readMailBoxes(), []));
  const own = lastValue(boxes.resource)?.boxes.find(({ kind }) => kind === 'person')?.path;
  const path = replying.path ?? own;
  const { act, busy, problem } = useAct();

  const finish = (how: typeof mail.sendMail) => {
    act(async () => {
      if (path === undefined) throw new Error('Kinu has not read your address yet. Try again.');
      await how({ path, to: addresses(to), cc: [], subject: subject.trim(), text, inReplyTo: replying.reply ?? null, ...(replying.thread !== undefined && { threadId: replying.thread }) });
      router.back();
    });
  };

  return (
    <Page title={replying.thread === undefined ? 'New mail' : 'Reply'}>
      {problem !== null && <Trouble words={problem} />}
      <View style={{ paddingHorizontal: SPACE.edge - 4, gap: 9 }}>
        <Field label="To" value={to} onChangeText={setTo} placeholder="To" autoFocus={replying.thread === undefined} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
        <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="Subject" />
        <Field label="Your mail" value={text} onChangeText={setText} multiline scrollEnabled={false} autoFocus={replying.thread !== undefined} placeholder="Write" style={{ minHeight: 200, textAlignVertical: 'top' }} />
        <View style={{ flexDirection: 'row', gap: 9 }}>
          <Button look="primary" size="large" label="Send" icon="send" busy={busy} disabled={addresses(to).length === 0 || text.trim() === ''} style={{ flex: 1 }} onPress={() => { finish(mail.sendMail); }} />
          <Button size="large" label="Keep as draft" disabled={busy || text.trim() === ''} onPress={() => { finish(mail.saveMailDraft); }} />
        </View>
      </View>
    </Page>
  );
}
