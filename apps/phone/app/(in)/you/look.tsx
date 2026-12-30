import { View } from 'react-native';
import { THEME_LABELS, THEME_NAMES } from 'kinu';
import { Markdown } from '~/chat/Markdown';
import { Choices, Page } from '~/look/Page';
import { DETAILS, detailSetting, MODES, modeSetting, paletteSetting, SIZES, sizeSetting } from '~/look/settings';
import { pickTheme } from '~/look/follow-theme';
import { useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { SPACE, usePalette } from '~/look/theme';

const MODE_SAYS = { system: 'As the iPhone', light: 'Light', dark: 'Dark' } as const;

const SIZE_SAYS = { '0.9': 'Smaller', '1': 'Normal', '1.1': 'Larger', '1.22': 'Largest' } as const;

const DETAIL_SAYS = { answers: 'Answers', steps: 'Steps', everything: 'Everything' } as const;

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={{ gap: 9 }}><Text kind="label" ink="text2" style={{ paddingHorizontal: SPACE.edge + 1 }}>{title}</Text>{children}</View>;
}

export default function Look() {
  const palette = usePalette();
  const { act, problem } = useAct();

  return (
    <Page title="Look">
      <View style={{ marginHorizontal: SPACE.edge - 4, padding: 16, gap: 10, borderRadius: 24, borderCurve: 'continuous', backgroundColor: palette.surface }}>
        <View style={{ alignSelf: 'flex-end', maxWidth: '84%', backgroundColor: palette.userBg, borderRadius: 20, borderBottomRightRadius: 7, paddingHorizontal: 15, paddingVertical: 9 }}><Text kind="chat">Which file starts the pool?</Text></View>
        <Markdown text={'It starts **once**, in `pool.ts`. Every file shares it.\n\n```ts\nexport const pool = createPool({ size: 8 }); // shared\n```'} />
      </View>
      <Part title="Light or dark"><Choices value={modeSetting.useValue()} onChange={modeSetting.set} options={MODES.map((value) => ({ value, label: MODE_SAYS[value] }))} /></Part>
      <Part title="Colours"><Choices value={paletteSetting.useValue()} onChange={(theme) => { act(() => pickTheme(theme)); }} options={THEME_NAMES.map((value) => ({ value, label: THEME_LABELS[value] }))} />{problem !== null && <Text kind="quiet" ink="danger" style={{ paddingHorizontal: SPACE.edge + 1 }}>{problem}</Text>}</Part>
      <Part title="Size of words"><Choices value={sizeSetting.useValue()} onChange={sizeSetting.set} options={SIZES.map((value) => ({ value, label: SIZE_SAYS[value] }))} /></Part>
      <Part title="How much of the work a chat shows"><Choices value={detailSetting.useValue()} onChange={detailSetting.set} options={DETAILS.map((value) => ({ value, label: DETAIL_SAYS[value] }))} /></Part>
    </Page>
  );
}
