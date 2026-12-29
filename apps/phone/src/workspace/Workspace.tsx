import { createContext, useContext, type ReactNode } from 'react';
import { useKinu, useWorkspaceRoster, workspaceDisplayTitle } from 'kinu';

type State = ReturnType<typeof useKinu> & { readonly name: string; readonly title: string; readonly logo: string | null };

const Open = createContext<State | null>(null);

/** One workspace, open: its chat and every part of it read over this one connection, which closes as one leaves. */
export function WorkspaceProvider({ name, children }: { name: string; children: ReactNode }) {
  const state = useKinu(name);
  const entry = useWorkspaceRoster().entries.find((each) => each.name === name);

  return <Open.Provider value={{ ...state, name, title: entry === undefined ? state.actorSnapshot?.displayName ?? 'Workspace' : workspaceDisplayTitle(entry), logo: entry?.logo ?? null }}>{children}</Open.Provider>;
}

export function useWorkspace(): State {
  const state = useContext(Open);

  if (state === null) throw new Error('this screen belongs to a workspace');

  return state;
}
