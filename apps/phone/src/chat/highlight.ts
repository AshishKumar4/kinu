/** Colours code without a grammar per language: what most of them share. The phone shows code to be read, not edited. */
export type Shade = 'plain' | 'keyword' | 'string' | 'number' | 'type' | 'call' | 'comment' | 'mark' | 'added' | 'removed' | 'place';

export interface Token { readonly text: string; readonly shade: Shade }

const WORDS = new Set((
  'abstract and as assert async await break case catch class const continue debugger declare def default defer del delete do done elif else end enum esac except export extends '
  + 'extern false fi final finally fn for foreach from func function go goto if impl implements import in include inline instanceof interface is lambda let loop match mod module move mut '
  + 'namespace new nil none None not null of operator or override package pass private protected pub public raise readonly ref return select self Self static struct super switch template then this '
  + 'throw throws trait True False true try type typeof undefined union unless unsafe until use using var virtual void when where while with yield '
  + 'SELECT FROM WHERE INSERT INTO UPDATE SET DELETE CREATE TABLE ALTER DROP JOIN LEFT RIGHT INNER OUTER ON GROUP BY ORDER LIMIT VALUES AND OR NOT NULL AS DISTINCT'
).split(' '));

/** What begins a comment, where it is not `//`. */
const COMMENT: ReadonlyMap<string, string> = new Map([
  ...['sh', 'bash', 'zsh', 'shell', 'console', 'py', 'python', 'rb', 'ruby', 'yaml', 'yml', 'toml', 'ini', 'dockerfile', 'make', 'makefile', 'perl', 'r', 'elixir', 'nix'].map((language) => [language, '#'] as const),
  ...['sql', 'lua', 'haskell', 'hs', 'elm', 'ada'].map((language) => [language, '--'] as const),
]);

const PIECE = /("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|`(?:\\.|[^`\\])*`?)|(\b(?:0[xXbBoO][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)\b)|([A-Za-z_$][\w$]*)|(\s+)|([^\w\s])/gu;

function commentStart(line: string, language: string): number {
  const mark = COMMENT.get(language) ?? '//';
  let quote = '';

  for (let at = 0; at < line.length; at++) {
    const letter = line[at] ?? '';

    if (quote !== '') {
      if (letter === '\\') at++;
      else if (letter === quote) quote = '';
    } else if (letter === '"' || letter === "'" || letter === '`') quote = letter;
    else if (line.startsWith(mark, at) && (at === 0 || mark !== '#' || /\s/u.test(line[at - 1] ?? ''))) return at;
  }

  return -1;
}

function lineTokens(line: string, language: string): Token[] {
  const comment = commentStart(line, language);
  const code = comment < 0 ? line : line.slice(0, comment);
  const tokens: Token[] = [];

  for (const { 0: text, 1: string, 2: number, 3: word, 4: space, index } of code.matchAll(PIECE)) {
    let shade: Shade = 'mark';

    if (space !== undefined) shade = 'plain';
    else if (string !== undefined) shade = /^\s*:/u.test(code.slice(index + text.length)) && (language === 'json' || language === 'jsonc') ? 'type' : 'string';
    else if (number !== undefined) shade = 'number';
    else if (word !== undefined) {
      if (WORDS.has(word)) shade = 'keyword';
      else if (code[index + text.length] === '(') shade = 'call';
      else shade = /^[A-Z]\w*[a-z]/u.test(word) ? 'type' : 'plain';
    }

    tokens.push({ text, shade });
  }

  if (comment >= 0) tokens.push({ text: line.slice(comment), shade: 'comment' });

  return tokens;
}

function diffTokens(line: string): Token[] {
  if (line.startsWith('@@')) return [{ text: line, shade: 'place' }];

  if (line.startsWith('+')) return [{ text: line, shade: 'added' }];

  return [{ text: line, shade: line.startsWith('-') ? 'removed' : 'plain' }];
}

const PLAIN = new Set(['', 'text', 'txt', 'plain', 'plaintext', 'output', 'log', 'md', 'markdown']);

export function highlight(code: string, language: string): readonly (readonly Token[])[] {
  const named = language.toLowerCase();
  const lines = code.split('\n');

  if (named === 'diff' || named === 'patch') return lines.map(diffTokens);

  if (PLAIN.has(named)) return lines.map((text) => [{ text, shade: 'plain' }]);

  return lines.map((line) => lineTokens(line, named));
}
