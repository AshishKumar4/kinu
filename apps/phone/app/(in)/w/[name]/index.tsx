import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo } from 'react';
import { detachPromise, account, lastValue, ownerAsks, useAsyncResource, useReloadWhenMoved, useTurnAnnotations, useWorkspaceRoster, workspaceDisplayTitle } from 'kinu';
import type { AttentionActs } from '~/chat/Attention';
import { ChatScreen } from '~/chat/ChatScreen';
import { Beside } from '~/workspace/Beside';
import { useWorkspace } from '~/workspace/Workspace';

/** A workspace's own chat, over the one socket its every part reads from. */
export default function WorkspaceChat() {
  const router = useRouter();
  const roster = useWorkspaceRoster();
  const state = useWorkspace();
  const { name } = state;
  const live = state.liveness.kind === 'live';
  const { rpc, resolveConsent, refreshPendingActions } = state;
  const report = useCallback(() => {}, []);

  const { feedback, rate } = useTurnAnnotations({ rpc, connected: state.connectionStatus === 'connected', live, settledBranches: 0, report });

  useEffect(() => { detachPromise(() => account.touchWorkspace(name)); }, [name]);

  const asks = useMemo(() => ownerAsks({
    pendingActions: state.pendingActions, pendingConsents: state.pendingConsents, accountProposals: roster.accountProposals, questions: state.ownerQuestions,
  }), [state.pendingActions, state.pendingConsents, roster.accountProposals, state.ownerQuestions]);

  const acts = useMemo<AttentionActs>(() => ({
    rpc, consent: resolveConsent, decided: refreshPendingActions, memory: roster.decideAccountProposal,
    plan: ({ owner, id, revision }) => { router.push({ pathname: '/w/[name]/plan', params: { name, owner, id, revision: String(revision) } }); },
  }), [rpc, resolveConsent, refreshPendingActions, roster.decideAccountProposal, router, name]);

  const asked = useMemo(() => state.ownerQuestions.filter(({ actor }) => actor === null).map((each) => each.asked), [state.ownerQuestions]);
  const workers = (state.workspaceAgents ?? []).filter(({ activity, category }) => activity === 'working' && category !== 'main');
  const names = useMemo(() => [...roster.entries.map(workspaceDisplayTitle), ...(state.workspaceAgents ?? []).map(({ label }) => label)].slice(0, 100), [roster.entries, state.workspaceAgents]);
  const activity = useAsyncResource(useCallback(() => rpc('getActivitySnapshot', [{ steps: 1, logs: 1 }]), [rpc]));

  useReloadWhenMoved(state.contextMeasures, activity.reload);
  const fill = lastValue(activity.resource)?.fill ?? null;
  const parts = () => { router.push({ pathname: '/w/[name]/parts', params: { name } }); };

  return (
    <ChatScreen workspace={name} title={state.title} chat={state} workers={workers} beside={<Beside />} onMore={parts}
      onAgents={() => { router.push({ pathname: '/w/[name]/agents', params: { name } }); }} asks={asks} acts={acts} asked={asked} signals={state.signalCards} subagents={state.subagentEvents} ratings={feedback} rate={rate} names={names} fill={fill === null || fill.window === null ? null : fill.tokens / fill.window} />
  );
}
