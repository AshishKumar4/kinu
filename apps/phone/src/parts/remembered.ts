import type { AccountMemoryProposal } from 'kinu';

type Proposal = AccountMemoryProposal['proposal'];

type Value = Extract<Proposal, { kind: 'fact' }>['value'];

export function shownValue(value: Value): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** What the person is asked to have remembered, as they would read it. */
export function proposalText(proposal: Proposal): string {
  if (proposal.kind === 'fact') return `${proposal.key}: ${shownValue(proposal.value)}`;

  return proposal.kind === 'import' ? proposal.facts.map(({ key, value }) => `${key}: ${shownValue(value)}`).join('\n') : proposal.content;
}
