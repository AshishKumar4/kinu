import { answerTree, promoteSlateLinks } from 'kinu';

/** What a node of an answer's tree may hold, for a reader that draws each kind and passes over what it does not know. */
export interface AnswerNode {
  readonly type: string;
  readonly value?: string;
  readonly url?: string;
  readonly alt?: string | null;
  readonly depth?: number;
  readonly ordered?: boolean | null;
  readonly start?: number | null;
  readonly checked?: boolean | null;
  readonly lang?: string | null;
  readonly align?: readonly (string | null)[] | null;
  readonly children?: readonly AnswerNode[];
}

/** An answer's words as a tree, with slate links raised as the web raises them. */
export function markdownTree(text: string): AnswerNode {
  const tree = answerTree(text);

  promoteSlateLinks(tree);

  return tree;
}
