import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { useActorChat } from 'kinu';
import type { AttentionActs } from '~/chat/Attention';
import { ChatScreen } from '~/chat/ChatScreen';

/** One agent's own chat: written to where it takes words, watched where it does not. */
export default function AgentChat() {
  const { name, path, views } = useLocalSearchParams<{ name: string; path: string[]; views?: string }>();
  const router = useRouter();
  const agent = path.join('/');
  const chat = useActorChat(useMemo(() => ({ workspace: name, subagent: agent }), [name, agent]));
  const { rpc } = chat;

  const acts = useMemo<AttentionActs>(() => ({
    rpc, consent: async () => {}, decided: async () => {}, memory: async () => {},
    plan: ({ owner, id, revision }) => { router.push({ pathname: '/w/[name]/plan', params: { name, owner, id, revision: String(revision) } }); },
  }), [rpc, router, name]);

  return (
    <ChatScreen workspace={name} agent={agent} title={chat.actorSnapshot?.displayName ?? path.at(-1) ?? 'Agent'} chat={chat} workers={[]} onAgents={() => {}} asks={[]} acts={acts} asked={[]} names={[]} views={views === '1'}
      onMore={() => { router.push({ pathname: '/w/[name]/parts', params: { name, agent } }); }} />
  );
}
