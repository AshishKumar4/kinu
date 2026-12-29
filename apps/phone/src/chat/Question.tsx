import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { AskingAgent, OwnerAnswer, OwnerQuestion } from 'kinu';
import { feel } from '~/look/feel';
import { Field } from '~/look/Field';
import { Icon } from '~/look/Icon';
import { Button, Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { usePalette } from '~/look/theme';

interface Draft { readonly selected: readonly string[]; readonly other: string | null }

const NONE: Draft = { selected: [], other: null };

/** What was chosen and not sent yet, by its questions: a card set aside keeps it. */
const kept = new Map<string, ReadonlyMap<string, Draft>>();

function Option({ label, about, preview, chosen, many, recommended, onPress }: { label: string; about?: string; preview?: string; chosen: boolean; many: boolean; recommended: boolean; onPress: () => void }) {
  const palette = usePalette();

  return (
    <Press onPress={() => { feel.pick(); onPress(); }} accessibilityRole={many ? 'checkbox' : 'radio'} accessibilityState={{ checked: chosen }} accessibilityLabel={label}
      style={{ flexDirection: 'row', gap: 12, padding: 13, borderRadius: 15, borderCurve: 'continuous', backgroundColor: chosen ? palette.selected : palette.fill, borderWidth: 1.3, borderColor: chosen ? palette.accent : 'transparent' }}>
      <View style={{ width: 21, height: 21, borderRadius: many ? 6 : 11, marginTop: 0.5, alignItems: 'center', justifyContent: 'center', borderWidth: chosen ? 0 : 1.6, borderColor: palette.text3, backgroundColor: chosen ? palette.accentFill : undefined }}>
        {chosen && <Icon name="check" size={11} color={palette.accentOn} weight="bold" />}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text kind="row">{label}{recommended && <Text kind="meta" ink="accentFg">  Recommended</Text>}</Text>
        {about !== undefined && <Text kind="quiet" ink="text2">{about}</Text>}
        {preview !== undefined && chosen && <ScrollView horizontal style={{ marginTop: 6 }}><Text kind="mono" ink="text2" selectable>{preview}</Text></ScrollView>}
      </View>
    </Press>
  );
}

function answerOf(question: OwnerQuestion, draft: Draft): OwnerAnswer | null {
  const other = draft.other?.trim() ?? '';

  if (question.multi !== true && draft.selected.length === 0 && other === '') return null;

  return { id: question.id, selected: [...draft.selected], ...(other !== '' && { other }) };
}

/** An agent's questions, one at a time: the options, or words of one's own. */
export function Question({ asking, busy, onAnswer, onDismiss }: { asking: AskingAgent; busy: boolean; onAnswer: (answers: readonly OwnerAnswer[]) => void; onDismiss: () => void }) {
  const palette = usePalette();
  const { id, questions } = asking.asked;
  const [drafts, setDrafts] = useState<ReadonlyMap<string, Draft>>(() => kept.get(id) ?? new Map());
  const [at, setAt] = useState(0);
  const question = questions[Math.min(at, questions.length - 1)];

  if (question === undefined) return null;
  const draft = drafts.get(question.id) ?? NONE;
  const many = question.multi === true;
  const last = at >= questions.length - 1;
  const ready = answerOf(question, draft) !== null;

  const put = (next: Draft) => {
    const all = new Map([...drafts, [question.id, next]]);

    kept.set(id, all);
    setDrafts(all);
  };

  const choose = (label: string) => {
    if (!many) put({ selected: [label], other: null });
    else put({ ...draft, selected: draft.selected.includes(label) ? draft.selected.filter((each) => each !== label) : [...draft.selected, label] });
  };

  const on = () => {
    if (!last) {
      setAt(at + 1);

      return;
    }

    kept.delete(id);
    onAnswer(questions.flatMap((each) => answerOf(each, drafts.get(each.id) ?? NONE) ?? []));
  };

  return (
    <View style={{ gap: 11 }}>
      {questions.length > 1 && <Text kind="meta" ink="text3" tabular>Question {at + 1} of {questions.length}</Text>}
      <Text kind="head" selectable>{question.question}</Text>
      <View style={{ gap: 7 }}>
        {question.options.map((option, index) => (
          <Option key={option.label} label={option.label} about={option.description} preview={option.preview} many={many} recommended={question.recommended === index} chosen={draft.selected.includes(option.label)} onPress={() => { choose(option.label); }} />
        ))}
        <Option label="Something else" many={many} recommended={false} chosen={draft.other !== null} onPress={() => { put(draft.other === null ? { selected: many ? draft.selected : [], other: '' } : { ...draft, other: null }); }} />
        {draft.other !== null && (
          <Field label="Your answer" value={draft.other} onChangeText={(other) => { put({ ...draft, other }); }} multiline autoFocus placeholder="Your answer" style={{ minHeight: 74, backgroundColor: palette.field }} />
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button look="quiet" label={at === 0 ? 'Dismiss' : 'Back'} disabled={busy} onPress={at === 0 ? onDismiss : () => { setAt(at - 1); }} />
        <Button look="primary" label={last ? 'Answer' : 'Next'} busy={busy} disabled={!ready} onPress={on} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
