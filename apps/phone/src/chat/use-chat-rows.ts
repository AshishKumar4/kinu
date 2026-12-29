import { useMemo } from 'react';
import { liveTailRow, threadLiveTail, useChatThread, type SignalCard, type SubagentActivityEvent, type UIMessage } from 'kinu';
import { detailSetting, type Detail } from '~/look/settings';
import type { Chat } from './ChatBits';
import { chatRows, type Row } from './rows';

/** What a chat that shows answers alone leaves out. */
const WORK: ReadonlySet<Row['kind']> = new Set(['thought', 'phase', 'earlier', 'call', 'event']);

export interface ChatRead {
  readonly rows: readonly Row[];
  readonly newest: UIMessage | undefined;
  readonly detail: Detail;
  readonly history: ReturnType<typeof useChatThread>['history'];
}

const NONE: readonly never[] = [];

/** A chat's rows: what is kept and what is being written now, as much of the work as its reader asked to see. */
export function useChatRows(chat: Chat, { agent, signals = NONE, subagents = NONE }: { agent: string | undefined; signals: readonly SignalCard[] | undefined; subagents: readonly SubagentActivityEvent[] | undefined }): ChatRead {
  const detail = detailSetting.useValue();

  const { thread, history } = useChatThread({
    rpc: chat.rpc, live: chat.messages, seeded: chat.transcriptSeeded, seedEdge: chat.seedEdge, amended: chat.amended, steerRuns: chat.steerRuns,
    total: chat.actorSnapshot?.messageCount, ...(agent !== undefined && { actor: chat.paneActorId }),
  });

  const newest = thread.entries.at(-1)?.message;
  const tail = threadLiveTail({ last: newest, liveness: chat.liveness });
  const liveRow = liveTailRow({ rows: thread.entries.map(({ message }) => message), liveness: chat.liveness, stored: chat.stored });

  const rows = useMemo(() => {
    const all = chatRows({ thread, live: { row: liveRow, tail }, signals, subagents, trailing: thread.trailing, thinking: tail?.kind === 'thinking', newestId: newest?.id });

    return detail === 'answers' ? all.filter(({ kind }) => !WORK.has(kind)) : all;
  }, [thread, liveRow, tail, signals, subagents, newest?.id, detail]);

  return { rows, newest, detail, history };
}
