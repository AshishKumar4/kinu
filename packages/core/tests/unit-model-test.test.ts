import { describe, expect, test } from 'bun:test';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import { asFetchFunction, testModel, ProviderPacer, type ModelCallReport } from '../src/index';
import { withModelStack } from '../src/providers/wire-model';

const SSE = { 'content-type': 'text/event-stream' };

const SPENT = (): Response => Response.json({ error: { message: 'Monthly usage limit reached.' } }, { status: 429, headers: { 'Retry-After': '729883' } });

const answer = (): Response => new Response([
  `data: ${JSON.stringify({ choices: [{ delta: { content: 'OK' } }] })}\n\n`,
  `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 9, completion_tokens: 1, total_tokens: 10 } })}\n\n`,
  'data: [DONE]\n\n',
].join(''), { headers: SSE });

function modelAnswering(reply: () => Response | Promise<Response>, sent: { count: number }): (spec: string) => LanguageModel {
  const fetchImpl = asFetchFunction(async () => {
    sent.count++;

    return reply();
  });

  return () => withModelStack(createOpenAICompatible({ name: 'probe', baseURL: 'https://probe.test/v1', fetch: fetchImpl }).chatModel('m'), {
    provider: 'probe', lane: 'probe@main', pacer: new ProviderPacer({ sleep: async () => {} }), sleep: async () => {}, warn: () => {},
  });
}

describe('testModel', () => {
  test('an answering model reports time to first token and total time, and files its spend as a test', async () => {
    let clock = 0;
    const sent = { count: 0 };
    const reports: ModelCallReport[] = [];

    const resolve = modelAnswering(() => {
      clock += 120;

      return answer();
    }, sent);

    const result = await testModel({ spec: 'probe/m', resolve, report: (report) => reports.push(report), now: () => clock });

    expect(result).toEqual({ ok: true, firstTokenMs: 120, totalMs: 120 });
    expect(sent.count).toBe(1);
    expect(reports.map((report) => [report.source, report.spec, report.usage.output])).toEqual([['test', 'probe/m', 1]]);
  });

  test('each refusal is named once, in the words the model row shows, never retried', async () => {
    const cases: ReadonlyArray<readonly [string, () => Response]> = [
      ['signed-out', () => Response.json({ error: { message: 'Invalid token' } }, { status: 401 })],
      ['spent', SPENT],
      ['spent', () => Response.json({ error: { message: 'Insufficient credits', code: 402 } }, { status: 402 })],
      ['spent', () => Response.json({ error: { message: 'You exceeded your current quota.', type: 'insufficient_quota', code: 'insufficient_quota' } }, { status: 429 })],
      ['unknown-model', () => Response.json({ error: { message: 'model m does not exist' } }, { status: 404 })],
      // Production, 2026-12-23: read as signed out, it sent a person on a free plan to reconnect a login that worked.
      ['plan', () => Response.json({ errors: [{ code: 5035, message: 'AiError: Model @cf/zai-org/glm-5.3 is not available on the Workers Free plan.' }], success: false }, { status: 403 })],
      ['unreachable', () => Response.json({ error: { message: 'upstream down' } }, { status: 503 })],
    ];

    for (const [failure, reply] of cases) {
      const sent = { count: 0 };
      const result = await testModel({ spec: 'probe/m', resolve: modelAnswering(reply, sent) });

      expect({ failure, got: result.ok ? 'ok' : result.failure, sent: sent.count }).toEqual({ failure, got: failure, sent: 1 });
    }
  });

  test('a spec no provider resolves answers as an unknown model, not a throw', async () => {
    const result = await testModel({ spec: 'nobody/m', resolve: () => { throw new Error('Unknown provider "nobody"'); } });

    expect(result).toMatchObject({ ok: false, failure: 'unknown-model' });
  });

  test('a spent allowance names its reset time', async () => {
    const result = await testModel({ spec: 'probe/m', resolve: modelAnswering(SPENT, { count: 0 }) });

    expect(result).toMatchObject({ ok: false, failure: 'spent' });
    expect(result.ok ? 0 : result.until ?? 0).toBeGreaterThan(Date.now() + 8 * 86_400_000);
  });

  test('a thinking model is timed from its first reasoning delta, even before any answer text', async () => {
    // One clock reading per event: the start, the first token, the end. A reply of thought alone tells the two
    // readings apart: timed on text only, the first token would read as the end.
    const readings = [0, 100, 900];
    const clock = (): number => readings.shift() ?? 900;

    const thought = (): Response => new Response([
      `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: 'thinking' } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 9, completion_tokens: 1, total_tokens: 10 } })}\n\n`,
      'data: [DONE]\n\n',
    ].join(''), { headers: SSE });

    const result = await testModel({ spec: 'probe/m', resolve: modelAnswering(thought, { count: 0 }), now: clock });

    expect(result).toEqual({ ok: true, firstTokenMs: 100, totalMs: 900 });
  });
});
