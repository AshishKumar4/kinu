import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { detachPromise, account, CLAUDE_CRED_KEY, CODEX_CRED_KEY, useAsyncResource } from 'kinu';
import { Field, Search } from '~/look/Field';
import { Group, Item, Loaded, Page } from '~/look/Page';
import { Button, useAct } from '~/look/Press';
import { Sheet } from '~/look/Sheet';
import { Text } from '~/look/Text';
import { usePalette } from '~/look/theme';

type Provider = Awaited<ReturnType<typeof account.listProviderCatalog>>[number];

/** A plan one signs in to on its own site, which answers with a word to bring back here. */
interface Plan { readonly begin: () => Promise<string>; readonly finish: (word: string) => Promise<void>; readonly ask: string; readonly hint: string }

const PLANS: ReadonlyMap<string, Plan> = new Map([
  [CLAUDE_CRED_KEY, {
    ask: 'Code', hint: 'Sign in at Claude, then paste the code it shows.',
    begin: async () => (await account.startClaudeSignIn()).url,
    finish: async (word) => { const { connected, error } = await account.finishClaudeSignIn(word);

 if (!connected) throw new Error(error ?? 'Claude did not accept that code.'); },
  }],
  [CODEX_CRED_KEY, {
    ask: 'Address', hint: 'Sign in at ChatGPT. It ends on a page that does not open. Paste that page\u2019s address here.',
    begin: async () => (await account.startChatGptPaste()).authorizeUrl,
    finish: async (word) => { const { outcome } = await account.finishChatGptPaste(word);

 if (outcome !== 'signed_in') throw new Error('ChatGPT did not finish the sign-in.'); },
  }],
]);

function Connect({ provider, onDone }: { provider: Provider; onDone: () => void }) {
  const plan = PLANS.get(provider.credKey);
  const [word, setWord] = useState('');
  const { act, busy, problem } = useAct();

  return (
    <View style={{ paddingHorizontal: 20, paddingBottom: 14, gap: 14 }}>
      <Text kind="body" ink="text2">{plan === undefined ? 'Kinu keeps the key encrypted. Your agents use it and never see it.' : plan.hint}</Text>
      {plan !== undefined && <Button size="large" label={`Open ${provider.name}`} icon="link" busy={busy} onPress={() => { act(async () => { await WebBrowser.openBrowserAsync(await plan.begin()); }); }} />}
      <Field label={plan?.ask ?? 'Key'} value={word} onChangeText={setWord} placeholder={plan?.ask ?? provider.envVar ?? 'Key'} secureTextEntry={plan === undefined} autoCapitalize="none" autoCorrect={false} />
      {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
      <Button look="primary" size="large" label="Connect" busy={busy} disabled={word.trim() === ''} onPress={() => {
        act(async () => {
          if (plan === undefined) await account.setCredential(provider.credKey, { kind: 'bearer', token: word.trim() });
          else await plan.finish(word.trim());
          onDone();
        });
      }} />
      {provider.doc !== undefined && plan === undefined && <Button look="quiet" label="Where do I get a key?" onPress={() => { detachPromise(() => WebBrowser.openBrowserAsync(provider.doc ?? '')); }} />}
      {provider.connected && <Button look="danger" label="Disconnect" disabled={busy} onPress={() => { act(async () => { await account.deleteCredential(provider.credKey, true); onDone(); }); }} />}
    </View>
  );
}

export default function Models() {
  const palette = usePalette();
  const { resource, reload } = useAsyncResource(useCallback(() => account.listProviderCatalog(), []));
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<Provider | null>(null);

  return (
    <Page title="Models" about="Bring your own plans and keys." onRefresh={reload}>
      <Search label="Find a provider" value={find} onChange={setFind} />
      <Loaded from={resource} retry={reload}>
        {(catalog) => {
          const shown = catalog.filter(({ name }) => name.toLowerCase().includes(find.trim().toLowerCase()));
          const mine = shown.filter(({ connected }) => connected);
          // The plans a person already pays for come before the long list of keys.
          const rest = shown.filter(({ connected }) => !connected).toSorted((a, b) => Number(PLANS.has(b.credKey)) - Number(PLANS.has(a.credKey)));

          return (
            <>
              {mine.length > 0 && <Group title="Connected">{mine.map((provider) => <Item key={provider.id} icon="done" iconColor={palette.success} title={provider.name} onPress={() => { setOpen(provider); }} />)}</Group>}
              {rest.length > 0 && <Group title="Connect another">{rest.map((provider) => <Item key={provider.id} icon="plus" title={provider.name} onPress={() => { setOpen(provider); }} />)}</Group>}
            </>
          );
        }}
      </Loaded>
      <Sheet open={open !== null} onClose={() => { setOpen(null); }} title={open?.name}>{open !== null && <Connect key={open.id} provider={open} onDone={() => { setOpen(null); reload(); }} />}</Sheet>
    </Page>
  );
}
