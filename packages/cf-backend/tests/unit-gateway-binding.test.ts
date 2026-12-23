// The platform gateway rides the Workers AI binding (src/providers/gateway-binding-fetch.ts).
// No auth header is forwarded (it overrides in-account pre-auth: 401); user-billed providers
// stay on the credential path.
import { describe, expect, test } from 'bun:test';
import { generateText, jsonSchema, Output, streamText } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  asFetchFunction,
  createGatewayBindingFetch,
  parseGatewayTarget,
  type GatewayTarget,
} from '@kinu.run/core';
import { createWorkersAIProvider } from '@kinu.run/core';
import { createMyGatewayProvider } from '@kinu.run/core';
import { createAIGatewayProvider, type ProviderEnv } from '@kinu.run/core';
import { platformGatewayEnv, stubAiBinding, TEST_GATEWAY_URL } from './helpers/platform-gateway';
import { requestUrl } from '@kinu.run/core';
import { present } from '@kinu.run/test-utils';

const providerDeps = (env: ProviderEnv) => ({
  env,
  sessionAffinity: 'kinu-test',
  workspaceAffinity: 'kinu-test',
  getAuth: async () => null,
  hasCredential: async () => false,
});

/** Parsed the way the provider parses it, so a parser change cannot pass unnoticed. */
function testTarget(): GatewayTarget {
  const target = parseGatewayTarget(TEST_GATEWAY_URL);

  if ('reason' in target) throw new Error(`fixture URL should parse: ${target.reason}`);

  return target;
}

const completion = {
  id: 'id-1', object: 'chat.completion', created: 1, model: '@cf/test/model',
  choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'BINDING' } }],
  usage: { prompt_tokens: 9, completion_tokens: 1, total_tokens: 10, neurons: 6.2 },
};

describe('parseGatewayTarget', () => {
  test('splits a gateway URL into the gateway id and the prefix requests sit under', () => {
    expect(parseGatewayTarget(TEST_GATEWAY_URL)).toEqual({
      id: 'test-gateway',
      account: 'testaccount0000000000000000000',
      origin: 'https://gateway.ai.cloudflare.com',
      prefix: '/v1/testaccount0000000000000000000/test-gateway/',
    });
  });

  test('a non-gateway URL reports why rather than reporting absence', () => {
    // A sentinel `undefined` would make "not configured" and "configured wrong" indistinguishable.
    expect(parseGatewayTarget('https://gw')).toMatchObject({ reason: expect.any(String) });
    expect(parseGatewayTarget(undefined)).toMatchObject({ reason: expect.any(String) });
    expect(parseGatewayTarget('not a url')).toMatchObject({ reason: expect.any(String) });
  });

  test('a gateway URL missing its account or gateway segment is rejected', () => {
    for (const url of [
      'https://gateway.ai.cloudflare.com/v1',
      'https://gateway.ai.cloudflare.com/v1/acct',
      'https://gateway.ai.cloudflare.com/v2/acct/gw/workers-ai/v1',
    ]) {
      expect(parseGatewayTarget(url)).toHaveProperty('reason');
    }
  });
});

describe('gateway binding transport', () => {
  test('an AI SDK chat call arrives as the universal request the gateway accepts', async () => {
    const stub = stubAiBinding(() => Response.json(completion));

    const model = createOpenAICompatible({
      name: 'ai-gateway',
      baseURL: TEST_GATEWAY_URL,
      fetch: createGatewayBindingFetch({ binding: stub.binding, target: testTarget() }),
    }).chatModel('@cf/test/model');

    const result = await generateText({ model, prompt: 'hi' });

    expect(result.text).toBe('BINDING');
    expect(stub.runs).toHaveLength(1);
    const run = stub.runs[0];
    expect(run.gateway).toBe('test-gateway');
    expect(run.provider).toBe('workers-ai');
    expect(run.endpoint).toBe('v1/chat/completions');
    expect(run.query).toMatchObject({ model: '@cf/test/model' });
  });

  test('a streamed call arrives as one universal request and the SSE body survives', async () => {
    const sse = [
      'data: {"id":"1","object":"chat.completion.chunk","created":1,"model":"m","choices":[{"index":0,"delta":{"role":"assistant","content":"BIND"}}]}\n\n',
      'data: {"id":"1","object":"chat.completion.chunk","created":1,"model":"m","choices":[{"index":0,"delta":{"content":"ING"},"finish_reason":"stop"}]}\n\n',
      'data: [DONE]\n\n',
    ].join('');

    const stub = stubAiBinding(() => new Response(sse, { headers: { 'content-type': 'text/event-stream' } }));

    const model = createOpenAICompatible({
      name: 'ai-gateway',
      baseURL: TEST_GATEWAY_URL,
      fetch: createGatewayBindingFetch({ binding: stub.binding, target: testTarget() }),
    }).chatModel('@cf/test/model');

    let text = '';

    for await (const delta of (await streamText({ model, prompt: 'hi' })).textStream) text += delta;

    expect(text).toBe('BINDING');
    expect(stub.runs).toHaveLength(1);
    expect(stub.runs[0].query).toMatchObject({ stream: true });
  });

  test('auth headers are never forwarded — a forwarded one would answer 401', async () => {
    const stub = stubAiBinding(() => Response.json(completion));
    const transport = createGatewayBindingFetch({ binding: stub.binding, target: testTarget() });

    await transport(`${TEST_GATEWAY_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer platform-api-token',
        'CF-AIG-Authorization': 'Bearer gateway-token',
        'cf-aig-cache-ttl': '3600',
      },
      body: JSON.stringify({ model: 'm', messages: [] }),
    });

    const headers = stub.runs[0].headers;
    expect(headers).not.toHaveProperty('authorization');
    expect(headers).not.toHaveProperty('cf-aig-authorization');
    // Gateway control headers that are NOT credentials must still get through.
    expect(headers['cf-aig-cache-ttl']).toBe('3600');
    expect(headers['content-type']).toBe('application/json');
    expect(headers).not.toHaveProperty('content-length');
  });

  test('a Request input is read the same way as an init pair', async () => {
    const stub = stubAiBinding(() => Response.json(completion));
    const transport = createGatewayBindingFetch({ binding: stub.binding, target: testTarget() });

    await transport(new Request(`${TEST_GATEWAY_URL}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer nope' },
      body: JSON.stringify({ model: 'm', messages: [{ role: 'user', content: 'hi' }] }),
    }));

    expect(stub.runs[0].endpoint).toBe('v1/chat/completions');
    expect(stub.runs[0].query).toMatchObject({ model: 'm' });
    expect(stub.runs[0].headers).not.toHaveProperty('authorization');
  });

  test('a query string stays on the endpoint, as the wire would have carried it', async () => {
    const stub = stubAiBinding(() => Response.json(completion));
    const transport = createGatewayBindingFetch({ binding: stub.binding, target: testTarget() });

    await transport(`${TEST_GATEWAY_URL}/chat/completions?beta=1`, {
      method: 'POST',
      body: JSON.stringify({ model: 'm' }),
    });

    expect(stub.runs[0].endpoint).toBe('v1/chat/completions?beta=1');
  });

  test('an abort signal reaches the binding so a cancelled turn stops upstream work', async () => {
    const stub = stubAiBinding(() => Response.json(completion));
    const transport = createGatewayBindingFetch({ binding: stub.binding, target: testTarget() });
    const controller = new AbortController();

    await transport(`${TEST_GATEWAY_URL}/chat/completions`, {
      method: 'POST',
      body: JSON.stringify({ model: 'm' }),
      signal: controller.signal,
    });

    expect(stub.runs[0].signal).toBe(controller.signal);
  });

  test('a provider error comes back as the response, not as a thrown transport fault', async () => {
    const stub = stubAiBinding(() => Response.json(
      { name: 'AiGatewayError', internalCode: 2008, message: 'Invalid provider' },
      { status: 400 },
    ));

    const transport = createGatewayBindingFetch({ binding: stub.binding, target: testTarget() });

    const res = await transport(`${TEST_GATEWAY_URL}/chat/completions`, {
      method: 'POST',
      body: JSON.stringify({ model: 'm' }),
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ internalCode: 2008 });
  });

  // Forwarding an out-of-prefix URL would send this gateway's traffic, headers included, to another
  // host.
  test.each([
    ['another gateway in another account', `https://gateway.ai.cloudflare.com/v1/other/other-gw/workers-ai/v1/chat/completions`, 'POST'],
    ['another origin entirely', 'https://evil.example/v1/testaccount0000000000000000000/test-gateway/workers-ai/v1/chat/completions', 'POST'],
    ['a non-POST method', `${TEST_GATEWAY_URL}/chat/completions`, 'GET'],
  ])('refuses %s rather than forwarding it', async (_case, url, method) => {
    const stub = stubAiBinding();
    const transport = createGatewayBindingFetch({ binding: stub.binding, target: testTarget() });

    await expect(transport(url, { method, body: '{}' }))
      .rejects.toThrow();
    expect(stub.runs).toHaveLength(0);
  });

  test('refuses a path with no provider/endpoint split', async () => {
    const stub = stubAiBinding();
    const transport = createGatewayBindingFetch({ binding: stub.binding, target: testTarget() });

    await expect(transport(
      'https://gateway.ai.cloudflare.com/v1/testaccount0000000000000000000/test-gateway/workers-ai',
      { method: 'POST', body: '{}' },
    )).rejects.toThrow();
    expect(stub.runs).toHaveLength(0);
  });

  test('refuses a body the universal request cannot carry', async () => {
    const stub = stubAiBinding();
    const transport = createGatewayBindingFetch({ binding: stub.binding, target: testTarget() });
    const post = `${TEST_GATEWAY_URL}/chat/completions`;

    await expect(transport(post, { method: 'POST' })).rejects.toThrow();
    await expect(transport(post, { method: 'POST', body: 'not json' }))
      .rejects.toThrow();
    expect(stub.runs).toHaveLength(0);
  });
});

describe('platform gateway availability', () => {
  test('a paying deployment, its URL and its binding are each required, and what is missing names itself', async () => {
    const provider = createAIGatewayProvider();
    const binding = stubAiBinding().binding;

    expect(await provider.isAvailable(providerDeps(platformGatewayEnv()))).toBe(true);
    expect(await provider.unavailableReason?.(providerDeps(platformGatewayEnv()))).toBeUndefined();

    expect(await provider.isAvailable(providerDeps({ WORKERS_AI_VIA_BINDING: 'on', AI_GATEWAY_URL: TEST_GATEWAY_URL }))).toBe(false);
    expect(await provider.unavailableReason?.(providerDeps({ WORKERS_AI_VIA_BINDING: 'on', AI_GATEWAY_URL: TEST_GATEWAY_URL })))
      .toEqual(expect.any(String));

    expect(await provider.isAvailable(providerDeps({ WORKERS_AI_VIA_BINDING: 'on', AI: binding }))).toBe(false);
    expect(await provider.unavailableReason?.(providerDeps({ WORKERS_AI_VIA_BINDING: 'on', AI: binding })))
      .toEqual(expect.any(String));

    // Until 2026-12-23 every account could run this on a deployment that charged its people's Workers AI to them.
    const unpaid = providerDeps({ ...platformGatewayEnv(), WORKERS_AI_VIA_BINDING: 'off' });

    expect(await provider.isAvailable(unpaid)).toBe(false);
    expect(await provider.unavailableReason?.(unpaid)).toContain('your own Cloudflare account');
  });

  test('createModel refuses an env isAvailable would have rejected, for the reason it reports', async () => {
    const provider = createAIGatewayProvider();
    const deps = providerDeps({ AI_GATEWAY_URL: TEST_GATEWAY_URL });
    const reason = present(await provider.unavailableReason?.(deps), 'the unavailable reason');

    expect(() => provider.createModel('@cf/test/model', deps)).toThrow(reason);
  });

  // Staging, 2026-10-08: every `ai-gateway/workers-ai/*` row answered 400 "No such model workers-ai/@cf/…" (code 5007).
  test('an available env builds a model whose requests reach the binding under Workers AI\'s own id', async () => {
    const stub = stubAiBinding(() => Response.json(completion));
    const model = createAIGatewayProvider().createModel('workers-ai/@cf/zai-org/glm-5.3', providerDeps(platformGatewayEnv(stub)));

    const result = await generateText({ model, prompt: 'hi' });

    expect(result.text).toBe('BINDING');
    expect(stub.runs).toHaveLength(1);
    expect(stub.runs[0].headers).not.toHaveProperty('authorization');
    expect(stub.runs[0].query).toMatchObject({ model: '@cf/zai-org/glm-5.3' });
  });

  // Staging rc24: a fast model sent no schema answered sleep-time without `rationale`. The binding sends the schema;
  // the gateway and the user's account reach the same models.
  test('a structured call sends Workers AI its schema, on the gateway as on the user\'s account', async () => {
    const answered = { ...completion, choices: [{ ...completion.choices[0], message: { role: 'assistant', content: '{"key":"build.dir"}' } }] };
    const stub = stubAiBinding(() => Response.json(answered));
    const sent: unknown[] = [];

    const userDeps = {
      ...providerDeps(platformGatewayEnv(stub)),
      getAuth: async () => ({ headers: {}, baseURL: 'https://api.cloudflare.com/client/v4/accounts/user-acct/ai/v1' }),
      fetch: asFetchFunction(async (_input: RequestInfo | URL, init?: RequestInit) => {
        sent.push(await new Response(init?.body).json());

        return Response.json(answered);
      }),
    };

    const output = Output.object({ schema: jsonSchema<{ key: string }>({ type: 'object', properties: { key: { type: 'string' } }, required: ['key'] }) });

    for (const model of [
      createAIGatewayProvider().createModel('workers-ai/@cf/zai-org/glm-4.7-flash', providerDeps(platformGatewayEnv(stub))),
      createWorkersAIProvider().createModel('@cf/zai-org/glm-4.7-flash', userDeps),
    ]) {
      expect((await generateText({ model, prompt: 'where does the build go?', output })).output).toEqual({ key: 'build.dir' });
    }

    for (const body of [stub.runs[0].query, ...sent]) {
      expect(body).toMatchObject({ response_format: { type: 'json_schema', json_schema: { schema: { required: ['key'] } } } });
    }
  });
});

// workers-ai and my-gateway carry the user's Cloudflare OAuth credential so usage bills the user;
// routing either over the binding would silently move user spend onto the platform account.
describe('user-billed providers stay off the platform binding', () => {
  const userAuth = {
    headers: { authorization: 'Bearer user-oauth-token' },
    baseURL: 'https://api.cloudflare.com/client/v4/accounts/user-acct/ai/v1',
  };

  test('a bound binding is not enough to make them use it — they demand a credential', async () => {
    const stub = stubAiBinding(() => Response.json(completion));
    const env = platformGatewayEnv(stub);

    for (const provider of [createWorkersAIProvider(), createMyGatewayProvider()]) {
      const model = provider.createModel('@cf/test/model', {
        env, sessionAffinity: 'kinu-test', workspaceAffinity: 'kinu-test', getAuth: async () => null, hasCredential: async () => false,
      });

      // No user credential: the credential path answers 401, never falls back to the platform
      // binding.
      await expect(generateText({ model, prompt: 'hi' })).rejects.toThrow();
      expect(stub.runs).toHaveLength(0);
    }
  });

  test('they bill the user: each request carries the user credential to the user account', async () => {
    const stub = stubAiBinding(() => Response.json(completion));
    const seen: Array<{ url: string; authorization: string | null }> = [];

    const deps = {
      env: platformGatewayEnv(stub),
      sessionAffinity: 'kinu-test',
      workspaceAffinity: 'kinu-test',
      getAuth: async () => userAuth,
      hasCredential: async () => true,
      fetch: asFetchFunction(async (input: RequestInfo | URL, init?: RequestInit) => {
        seen.push({ url: requestUrl(input), authorization: new Headers(init?.headers).get('authorization') });

        return Response.json(completion);
      }),
    };

    for (const provider of [createWorkersAIProvider(), createMyGatewayProvider()]) {
      await generateText({ model: provider.createModel('@cf/test/model', deps), prompt: 'hi' });
    }

    expect(seen).toHaveLength(2);

    for (const call of seen) {
      expect(call.url).toStartWith(userAuth.baseURL);
      expect(call.authorization).toBe('Bearer user-oauth-token');
    }

    expect(stub.runs).toHaveLength(0);
  });
});
