import * as Updates from 'expo-updates';
import { useState } from 'react';
import { View } from 'react-native';
import { Group, Item, Page } from '~/look/Page';
import { Button, useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { SPACE } from '~/look/theme';
import { bringUpdate, useFresh } from '~/session/updates';

export default function AppUpdates() {
  const { ready, looking } = useFresh();
  const { act, busy, problem } = useAct();
  const [newest, setNewest] = useState(false);
  const made = Updates.createdAt;

  return (
    <Page title="Updates" about="They come over the air, from your Kinu.">
      <Group>
        <Item title="This version" value={made === null ? 'as installed' : made.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} />
        <Item title="Mark" value={(Updates.updateId ?? 'none').slice(0, 8)} />
      </Group>
      <View style={{ paddingHorizontal: SPACE.edge - 4, gap: 11 }}>
        {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
        {ready
          ? <Button look="primary" size="large" label="Open the new version" icon="update" busy={busy} onPress={() => { act(() => Updates.reloadAsync()); }} />
          : <Button size="large" label={newest ? 'This is the newest' : 'Look for an update'} icon={newest ? 'check' : 'retry'} busy={busy || looking} onPress={() => { act(async () => { setNewest(!(await bringUpdate())); }); }} />}
      </View>
    </Page>
  );
}
