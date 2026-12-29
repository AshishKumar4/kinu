import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import { revealMisrepresenting, timeAgo, type OwnerAsk, type PendingAction, type WorkspaceRpc } from 'kinu';
import { feel } from '~/look/feel';
import { Icon, type IconName } from '~/look/Icon';
import { Button, Press, useAct } from '~/look/Press';
import { Text } from '~/look/Text';
import { usePalette } from '~/look/theme';
import { proposalText } from '~/parts/remembered';
import { Question } from './Question';

export interface AttentionActs {
  readonly rpc: WorkspaceRpc;
  readonly consent: (id: string, choice: 'once' | 'always' | 'deny') => Promise<void>;
  readonly decided: () => Promise<void>;
  readonly memory: (id: string, decision: 'accept' | 'decline') => Promise<void>;
  readonly plan: (plan: { readonly owner: string; readonly id: string; readonly revision: number }) => void;
}

interface Choice { readonly label: string; readonly look: 'primary' | 'plain' | 'quiet'; readonly run: () => Promise<void> }

interface Card { readonly icon: IconName; readonly title: string; readonly body?: string; readonly code?: string; readonly note?: string; readonly choices: readonly Choice[] }

function titleOf(action: PendingAction): string {
  if (action.write !== undefined || action.google !== undefined) return action.title;

  return action.effect === undefined ? 'Run this command?' : 'Make this change with your access?';
}

function cardOf(ask: Exclude<OwnerAsk, { kind: 'question' }>, acts: AttentionActs): Card {
  if (ask.kind === 'consent') {
    const { consent } = ask;

    return {
      icon: 'machine', title: `Use ${consent.deviceLabel}?`, code: revealMisrepresenting(consent.command), note: 'Commands follow the sandbox this machine is set to. Take access back under Devices.',
      choices: [{ label: 'Allow', look: 'primary', run: () => acts.consent(consent.consentId, 'always') }, { label: 'Not now', look: 'quiet', run: () => acts.consent(consent.consentId, 'deny') }],
    };
  }

  if (ask.kind === 'memory') {
    const { id, proposal } = ask.memory;
    const body = proposalText(proposal);

    return {
      icon: 'memory', title: 'Remember this for every workspace?', body,
      choices: [{ label: 'Remember', look: 'primary', run: () => acts.memory(id, 'accept') }, { label: 'Decline', look: 'quiet', run: () => acts.memory(id, 'decline') }],
    };
  }

  const { action } = ask;

  const decide = (decision: 'approved' | 'always' | 'denied') => async () => {
    await acts.rpc('decideDeferredApprovals', [[action.id], decision]);
    await acts.decided();
  };

  const { planRef } = action;

  if (planRef !== undefined) return { icon: 'plan', title: action.title, body: action.detail ?? undefined, choices: [{ label: 'Review the plan', look: 'primary', run: async () => { acts.plan(planRef); } }] };

  if (action.mail !== undefined) {
    return {
      icon: 'mail', title: `Send this to ${action.mail.to.join(', ')}?`, body: `${action.mail.subject}\n\n${action.mail.text}`, note: 'Approving sends exactly this, once.',
      choices: [{ label: 'Send', look: 'primary', run: decide('approved') }, { label: 'Deny', look: 'quiet', run: decide('denied') }],
    };
  }

  return {
    icon: 'shield', title: titleOf(action),
    ...(action.detail !== null && { code: revealMisrepresenting(action.detail) }), ...(action.where !== undefined && { note: `Runs ${revealMisrepresenting(action.where)}` }),
    choices: [
      { label: 'Approve', look: 'primary', run: decide('approved') }, ...(action.google === undefined ? [{ label: 'Always', look: 'plain', run: decide('always') } as const] : []), { label: 'Deny', look: 'quiet', run: decide('denied') },
    ],
  };
}

function headOf(front: OwnerAsk): string {
  return front.kind === 'question' && front.question.actor !== null ? `${front.question.agent} asks` : 'Waiting on you';
}

function headline(ask: OwnerAsk): string {
  if (ask.kind === 'question') return ask.question.asked.questions[0]?.question ?? 'A question';

  if (ask.kind === 'consent') return `Use ${ask.consent.deviceLabel}?`;

  return ask.kind === 'memory' ? 'Remember this?' : ask.action.detail ?? ask.action.title;
}

/** What waits on the person, docked on the message box: the newest open, the rest a tap away. */
export function Attention({ asks, acts }: { asks: readonly OwnerAsk[]; acts: AttentionActs }): ReactNode {
  const palette = usePalette();
  const { height } = useWindowDimensions();
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<string | null>(null);
  const [folded, setFolded] = useState(false);
  const { busy, problem, act } = useAct();
  const waiting = asks.filter(({ key }) => !answered.has(key));
  const front = waiting.find(({ key }) => key === chosen) ?? waiting[0];

  const frontKey = front?.key;

  useEffect(() => { if (frontKey !== undefined) feel.asked(); }, [frontKey]);

  if (front === undefined) return null;
  const behind = waiting.filter((ask) => ask !== front);

  const answer = <T,>(run: () => Promise<T>, leaves = true) => {
    act(async () => {
      await run();

      if (leaves) setAnswered((was) => new Set([...was, front.key]));
      setChosen(null);
    });
  };

  const card = front.kind === 'question' ? null : cardOf(front, acts);

  return (
    <View style={{ borderRadius: 24, borderCurve: 'continuous', backgroundColor: palette.overlay, borderWidth: 1, borderColor: palette.border, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 20, shadowOffset: { width: 0, height: 8 } }} testID="attention">
      <Press onPress={() => { setFolded(!folded); }} accessibilityLabel={folded ? 'Show what waits on you' : 'Fold what waits on you'} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 16, height: 40 }}>
        <Icon name={card?.icon ?? 'question'} size={14} color={palette.warning} />
        <Text kind="label" ink="text2" numberOfLines={1} style={{ flex: 1 }}>{folded ? headline(front) : headOf(front)}{!folded && <Text kind="meta" ink="text3">{`  ${timeAgo(front.at)}`}</Text>}</Text>
        {waiting.length > 1 && <Text kind="meta" ink="text3" tabular>{waiting.length}</Text>}
        <Icon name={folded ? 'next' : 'down'} size={10} color={palette.text3} weight="bold" />
      </Press>
      {!folded && (
        <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: height * 0.52 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 15, gap: 11 }}>
          {front.kind === 'question'
            ? <Question key={front.key} asking={front.question} busy={busy}
              onAnswer={(answers) => { answer(() => acts.rpc('answerOwnerQuestions', [front.question.asked.id, [...answers], front.question.actor])); }}
              onDismiss={() => { answer(() => acts.rpc('dismissOwnerQuestions', [front.question.asked.id, front.question.actor])); }} />
            : card !== null && (
              <>
                <Text kind="head">{card.title}</Text>
                {card.code !== undefined && <View style={{ borderRadius: 13, backgroundColor: palette.sunken, padding: 12 }}><Text kind="mono" selectable>{card.code}</Text></View>}
                {card.body !== undefined && <Text kind="body" ink="text2" selectable>{card.body}</Text>}
                {card.note !== undefined && <Text kind="meta" ink="text3">{card.note}</Text>}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {card.choices.map((choice) => <Button key={choice.label} look={choice.look} label={choice.label} disabled={busy} onPress={() => { answer(choice.run, front.kind !== 'action' || front.action.planRef === undefined); }} style={choice.look === 'primary' && { flex: 1 }} />)}
                </View>
              </>
            )}
          {problem !== null && <Text kind="quiet" ink="danger">{problem}</Text>}
          {behind.length > 0 && (
            <View style={{ borderTopWidth: 0.67, borderColor: palette.dash, paddingTop: 4 }}>
              {behind.slice(0, 4).map((ask) => <Press key={ask.key} onPress={() => { setChosen(ask.key); }} style={{ height: 36, justifyContent: 'center' }}><Text kind="quiet" ink="text2" numberOfLines={1}>{headline(ask)}</Text></Press>)}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}
