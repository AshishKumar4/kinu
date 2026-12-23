/** The account's limits (core limits/), as the page reads them and recognises their refusals. */
import { Effect } from 'effect';
import { LimitsReportSchema, refusedFor, type LimitsReport, type RefusedFor } from '@kinu.run/core';
import { renderThrownChain, settle } from '@kinu.run/core/obs';
import { request } from './http';

/** The account's class and each limit read now (`GET /api/user/limits`). */
export function getLimits(): Promise<LimitsReport> {
  return settle(request(LimitsReportSchema, '/api/user/limits'));
}

/** Whoever draws the limits, told of an answer that changed them. */
const listeners = new Set<(report: LimitsReport) => void>();

export function onLimitsChanged(listener: (report: LimitsReport) => void): () => void {
  listeners.add(listener);

  return () => { listeners.delete(listener); };
}

/** The person's yes to Workers AI running on their own Cloudflare account. */
export function allowOwnWorkersAi(): Promise<void> {
  return settle(Effect.map(request(LimitsReportSchema, '/api/user/limits/workers-ai', { method: 'POST' }), (report) => {
    for (const listener of listeners) listener(report);
  }));
}

/** Spends an invite link for the signed-in account; its limits as they stand after. */
export function redeemInvite(token: string): Promise<LimitsReport> {
  return settle(request(LimitsReportSchema, `/api/user/invite/${encodeURIComponent(token)}`, { method: 'POST' }));
}

/** A refusal one of the account's limits made, and its words; null for any other failure. */
export interface LimitRefusal {
  readonly limit: RefusedFor;
  readonly text: string;
}

/** The limit a failure says refused the ask, from its words (core's `refusedFor`): a thrown refusal, or a turn's text. */
export function limitRefusalOf(failed: { readonly cause: unknown }): LimitRefusal | null {
  const text = renderThrownChain(failed);
  const limit = refusedFor(text);

  return limit === null ? null : { limit, text };
}
