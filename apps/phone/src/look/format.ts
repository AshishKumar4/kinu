const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;

export function bytes(size: number): string {
  let at = 0;
  let left = size;

  for (; left >= 1000 && at < UNITS.length - 1; at++) left /= 1000;

  return `${at === 0 || left >= 100 ? String(Math.round(left)) : left.toFixed(1)} ${UNITS[at] ?? ''}`;
}

export function count(amount: number): string {
  if (amount < 1000) return String(Math.round(amount));

  return amount < 1_000_000 ? `${(amount / 1000).toFixed(amount < 10_000 ? 1 : 0)}k` : `${(amount / 1_000_000).toFixed(amount < 10_000_000 ? 1 : 0)}M`;
}

export function span(ms: number): string {
  const seconds = Math.round(ms / 1000);

  if (seconds < 60) return `${String(seconds)}s`;
  const minutes = Math.floor(seconds / 60);

  return minutes < 60 ? `${String(minutes)}m` : `${String(Math.floor(minutes / 60))}h ${String(minutes % 60)}m`;
}

/** The file's own name, from any path. */
export function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

const LANGUAGES = new Map(Object.entries({ ts: 'ts', tsx: 'tsx', js: 'js', jsx: 'jsx', mjs: 'js', json: 'json', py: 'py', rs: 'rust', go: 'go', sh: 'sh', md: 'markdown', css: 'css', html: 'html', yml: 'yaml', yaml: 'yaml', toml: 'toml', sql: 'sql', c: 'c', h: 'c', cpp: 'cpp', swift: 'swift', java: 'java', rb: 'ruby' }));

export function languageOf(path: string): string {
  return LANGUAGES.get(path.slice(path.lastIndexOf('.') + 1).toLowerCase()) ?? 'text';
}
