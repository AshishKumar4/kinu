import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { View } from 'react-native';
import { countOf, useAsyncResource } from 'kinu';
import { Markdown } from '~/chat/Markdown';
import { span } from '~/look/format';
import { Empty, Loaded, Page } from '~/look/Page';
import { Text } from '~/look/Text';
import { SPACE } from '~/look/theme';
import { useWorkspace } from '~/workspace/Workspace';

/** One attempt of a search: what it was asked and what it said. */
export default function Node() {
  const { run, node, title } = useLocalSearchParams<{ run: string; node: string; title: string }>();
  const { rpc } = useWorkspace();
  const { resource, reload } = useAsyncResource(useCallback(() => rpc('getNodeTranscript', [run, node]), [rpc, run, node]));

  return (
    <Page title={title}>
      <Loaded from={resource} retry={reload}>
        {(transcript) => (transcript === null ? <Empty icon="agents" words="This attempt is no longer kept." /> : (
          <View style={{ paddingHorizontal: SPACE.edge, gap: 18 }}>
            <View style={{ gap: 5 }}><Text kind="label" ink="text3">It was asked</Text><Markdown text={transcript.task} /></View>
            {transcript.decisions.map(({ question, choice, rationale }) => <View key={question} style={{ gap: 3 }}><Text kind="label" ink="text3">{question}</Text><Text kind="body">{choice}</Text><Text kind="quiet" ink="text2">{rationale}</Text></View>)}
            {transcript.answer !== null && <View style={{ gap: 5 }}><Text kind="label" ink="text3">It answered</Text><Markdown text={transcript.answer} /></View>}
            {transcript.errorMessage !== null && <Text kind="body" ink="danger" selectable>{transcript.errorMessage}</Text>}
            <Text kind="meta" ink="text3" tabular>{`${countOf(transcript.stepCount, 'step')}  ·  ${countOf(transcript.toolCount, 'tool call')}  ·  ${span(transcript.wallClockMs)}`}</Text>
          </View>
        ))}
      </Loaded>
    </Page>
  );
}
