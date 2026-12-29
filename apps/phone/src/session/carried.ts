/** Files picked for a workspace before it was made: its chat takes them up as it opens. */
const waiting = new Map<string, readonly File[]>();

export function carry(workspace: string, files: readonly File[]): void {
  if (files.length > 0) waiting.set(workspace, files);
}

export function takeCarried(workspace: string): readonly File[] {
  const files = waiting.get(workspace) ?? [];

  waiting.delete(workspace);

  return files;
}
