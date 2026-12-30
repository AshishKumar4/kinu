/**
 * THE PRODUCT'S OWN FLOWS, IN A BROWSER, AS A USER SEES THEM.
 *
 * Every row here drives real Chrome against a real product origin and asserts
 * only what the page shows: a tab, a link, an answer, a preview. The rows run
 * once per deploy, after the publish, against the deployment
 * (`scripts/product-flows-tier.sh`) on the tiers' scripted model (`tierModel`,
 * scripts/tier-model.ts), so they test the product and not a model's
 * compliance. Only a real Worker deployment runs the whole product: under
 * `vite dev` no agent facet loads. The origin arrives as `KINU_ORIGIN`, the
 * model is the account's default, and the identity is resolved from that origin
 * by the eval plane's own resolver, so a row never asks where it runs.
 *
 * WHY THIS EXISTS. The first-run tier reads the deployment over its API and its
 * socket, the eval suite drives the model through the socket, and the
 * `*-ux` browser tests run on the gallery's fixtures. None of them loads the
 * page a person loads, so a workspace whose agents were all present over the
 * API showed none of them after a reload (#13), and every gate stayed green.
 *
 * Waits are conditions, never clocks: the page's own socket frames (read over
 * CDP) and its own controls say when it has settled.
 */
import type { Frame, Page } from 'puppeteer';
import * as v from 'valibot';
import { AccountMemoryProposalSchema, APP_ROUTES, CHANGES_MOVED_EVENT, desktopColours, DRIVE_SKILLS_DIR, executorLabel, LIVE_SHARE_CHAT_PATH, LIVE_SHARE_CHATS_PATH, LIVE_SHARE_MODE_PATH, LIVE_SHARE_OPEN_PATH, MODE_KEY, VIEWER_EXCHANGE_PATH, PERSONAL_ASSISTANT_ID, ShareChatsSchema, SLATES_ROOT, WornThemeSchema, type AccountMemoryProposal, type ThemeName } from '@kinu.run/core';
import { SLATE_RESTARTED_REASON } from '@kinu.run/core/slates';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { evalWorkspaceName, scratchDir } from '@kinu.run/test-utils';
import { signedInPage } from '../evals/src/browser';
import { listWorkspaces, webHeaders } from '../evals/src/workspace-roster';
import { DESKTOP_SIZE } from '../packages/devbox/src/desktop';
import { DESKTOP_PANEL_HEIGHT } from '../packages/devbox/src/desktop-wallpaper';
import {
  AGENT_PLAN_ASK, FLOW_MEMORY_NOTE, FLOW_SHELL_PROBE, FLOW_SLATE, MEMORY_ASK, SLATE_ASK, STORM_ASK, STORM_DIR, STORM_FILES, STORM_SEED_ASK, WRITE_FILE_ASK,
  JOB_ASK, JOB_NOT_STARTED, JOB_STARTED,
  APPROVALS_ASK, DECISION_HEARD, HIRE_APPROVAL_ASK, HIRE_RAN, AGENT_WORKSPACE_REPLY, AGENT_WORKSPACE_ASK, ACCOUNT_FACT, ACCOUNT_FACT_ASK,
  ACCOUNT_RECALL_ASK, ACCOUNT_RECALL_REPLY, STACK_FACT, STACK_FACT_ASK, STACK_RECALL_ASK, STACK_RECALL_REPLY,
  SPLICE_HEARD, SPLICE_PAGE_ASK, SPLICE_SENT, SPLICE_STEPS, SPLICE_WORK_ASK,
  ATTACHMENT_ASK, ATTACHMENT_FILE, ATTACHMENT_REPLY, ATTACHMENT_UNREAD, ATTACHMENT_WORD, LARGE_ATTACHMENT_ASK, LARGE_ATTACHMENT_FILE,
  LARGE_ATTACHMENT_MARKER, LARGE_ATTACHMENT_REPLY, LARGE_ATTACHMENT_UNREAD, ACTIVITY_ASK, ACTIVITY_WORKSPACE, MODE_SLATE, MODE_SLATE_ASK,
  APP_AGENT_ASK, APP_AGENT_FILES, APP_AGENT_SLATE, LENT_OWNER_FACT,
} from './flows-script';
import { FALLBACK_ANSWER } from './scripted-protocol';
import { ACTIVE_TAB_INDEX, AGENT_TAB, AGENTS_COUNTER, agentTab, ATTENTION_BEHIND, ATTENTION_CARD, attentionBehind, attentionCard, CHAT_COMPOSER_LIVE, CHAT_IDLE, CHATS, CHECKBOX, countRpc, createFlowWorkspace, DESKTOP_RETURN, DRIVE_DIALOG_COMMIT, DRIVE_NEW, DRIVE_PLACE, drivePlace, FILES_FAILURE, frameLedger, INSPECTOR_WIDTH, MARK_REVIEWED, named, NEW_SESSION, openInspector, openInspectorPage, openSlateShareDialog, openWaits, openWorkspacePage, PAGE_TABS, pagesTraffic, painted, PARKED_COMMAND, parkedCommand, pressMenu, pressRowMenu, recordRenderTasks, removeFlowWorkspace, RENAME_BUTTON, rendered, sendAndSettle, sendInChat, sessionLine, settled, settledAfter, startNewChat, submitPublicSlateShare, typeIntoComposer, until, waitOn, type FlowTarget, type FrameLedger, type RpcCounts, type SendSite } from './browser-page';


/** The waits open now, `; `-joined: what a row stopped for being silent was waiting on (`endedNearSilence`). */
export function openWaitsNamed(): string {
  const traffic = pagesTraffic();

  return [...openWaits].map((pending) => pending.what).join('; ') + (traffic === '' ? '' : `\n${traffic}`);
}

/** The composer of `agent`'s own pane, live: the pane that sends to that agent's chat. */
function agentComposer(workspace: string, agent: string): string {
  return `document.querySelector(${JSON.stringify(`[data-agent-pane="${workspace}/agents/${agent}"] textarea:not([disabled])`)}) !== null`;
}

/** What the reader sees of one agent: its tab by URL name and its drilled
 *  sidebar row by actor id, each with the title shown. */
export interface AgentPresence {
  readonly tab: string | null;
  readonly sidebar: string | null;
}

/** The sidebar's workspace list has its answer: it stops reading busy. */
const SIDEBAR_LISTED = `document.querySelector('aside ul[aria-busy="false"]') !== null`;

const AgentPresenceSchema = v.object({ tab: v.nullable(v.string()), sidebar: v.nullable(v.string()) });

async function agentPresence(page: Page, workspace: string, agent: string, actorId: string): Promise<AgentPresence> {
  return v.parse(AgentPresenceSchema, await page.evaluate((input) => {
    const shown = (element: Element | null): string | null =>
      element !== null && element.getClientRects().length > 0 ? (element.textContent ?? '').trim() : null;

    return {
      tab: shown(document.querySelector(`nav[aria-label="Chats"] [data-agent-tab="${input.agent}"]`)),
      sidebar: shown(document.querySelector(`[data-sidebar-agents="${input.workspace}"] [data-agent-row="${input.actorId}"]`)),
    };
  }, { workspace, agent, actorId }));
}

/** The agent-plan row: the pane the owner reviewed in, the review it saw there and the decision it took. */
export interface AgentPlanVerdict {
  readonly pane: string;
  readonly planReviewShown: boolean;
  readonly approveControl: string;
  readonly planStatus: string;
}

const PLAN_STATUS = `(document.querySelector('#inspector [data-plan-status]')?.textContent ?? '').trim()`;

const PLAN_DECISION_LIVE = `[...document.querySelectorAll('#inspector [data-plan-decisions] button:not([disabled])')]
  .some((button) => button.getClientRects().length > 0)`;

/**
 * An agent made with '+', asked in Plan mode in its own pane: the plan its turn submits comes back for review in the
 * inspector beside that pane and is approved through that agent's window (D9), as the workspace's own plan is through
 * the workspace's. Hosted turns need a deployed Worker, so this is a deployed tier's row, not the live app's.
 */
export async function agentPlanIsReviewedInItsPane(target: FlowTarget): Promise<AgentPlanVerdict> {
  const workspace = await createFlowWorkspace(target, 'agent-plan');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    await startNewChat(page);
    const pane = v.parse(v.string(), await page.evaluate('location.pathname'));
    const planMode = `[...document.querySelectorAll('#chat [aria-label="Turn mode"] button')].find((button) => /^plan$/iu.test(button.textContent?.trim() ?? ''))`;

    await page.evaluate(`${planMode}?.click()`);
    await until(page, "the agent pane's composer in Plan", `${planMode}?.getAttribute('aria-pressed') === 'true'`);
    await sendAndSettle(page, AGENT_PLAN_ASK);
    // What the turn left in the pane, said before the wait: a turn that ended without a plan says why here.
    const said = v.parse(v.string(), await page.evaluate(`(document.querySelector('#chat')?.innerText ?? '').slice(-1200)`));
    process.stderr.write(`  the agent's pane after its turn: ${said.replace(/\s+/gu, ' ')}\n`);
    await until(page, "the agent's plan, decidable beside its pane", PLAN_DECISION_LIVE);
    const planReviewShown = await page.evaluate(`document.querySelector('#inspector [data-plan-body]') !== null`) === true;

    const approveControl = v.parse(v.string(), await page.evaluate(`(() => {
      const approve = [...document.querySelectorAll('#inspector [data-plan-decisions] button:not([disabled])')]
        .find((button) => /approve/iu.test(button.getAttribute('aria-label') ?? button.textContent ?? ''));
      approve?.click();
      return approve === undefined ? '' : (approve.getAttribute('aria-label') ?? approve.textContent ?? '').trim();
    })()`));

    await until(page, 'the approval, recorded on the plan', `${PLAN_STATUS} === 'Approved'`);

    return { pane, planReviewShown, approveControl, planStatus: v.parse(v.string(), await page.evaluate(PLAN_STATUS)) };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

/** One ping's card as the chat draws it: its delivery mark and the colour it wears, and whether it is drawn inside the
 *  answer rather than as a loose card. */
export interface SpliceCard {
  readonly ping: number;
  readonly state: string | null;
  readonly tone: string | null;
  readonly spliced: boolean;
}

/** The chat as one reading of the page sees the work turn. */
export interface SpliceReading {
  /** Each ping's card drawn, in the chat's reading order. */
  readonly cards: readonly SpliceCard[];
  /** The reading order of each step's words, each ping's card after it, the answer (-1: not found), and the later
   *  answer once there is one. */
  readonly order: readonly number[];
  /** Whether the turn was still working. */
  readonly working: boolean;
}

export interface SpliceVerdict {
  /** Once each ping's card is drawn: what the chat showed then. */
  readonly arrivals: readonly SpliceReading[];
  /** Once the turn ended, once a later turn in the same page answered, and after a reload. */
  readonly answered: SpliceReading;
  readonly followed: SpliceReading;
  readonly reloaded: SpliceReading;
  /** The answer's words: the pings the agent heard, in the order they reached it. */
  readonly heard: string;
}

/** The chat as it draws the work turn, read in the page: each ping's card by the numbered word it carries. */
const SPLICE_READING = `(() => {
  const all = [...document.querySelectorAll('#chat *')];
  const holds = (needle) => (el) => (el.textContent ?? '').includes(needle)
    && ![...el.children].some((child) => (child.textContent ?? '').includes(needle));
  const at = (needle) => all.findIndex(holds(needle));
  const last = (needle) => all.findLastIndex(holds(needle));
  const ping = (el) => Number(new RegExp(${JSON.stringify(`${SPLICE_SENT}-(\\d+)`)}).exec(el.textContent ?? '')?.[1] ?? 0);
  const cards = [...document.querySelectorAll('#chat [data-signal-card]')].filter((el) => ping(el) > 0).map((card) => {
    const mark = card.querySelector('[data-delivery]');

    return {
      ping: ping(card),
      state: mark?.getAttribute('data-delivery') ?? null,
      tone: ['p-warning', 'p-success'].find((name) => mark?.classList.contains(name)) ?? null,
      spliced: card.closest('[data-spliced-signal]') != null,
    };
  });
  const steps = ${JSON.stringify(SPLICE_STEPS)};

  return {
    cards,
    order: [
      ...steps.flatMap((step, i) => [at(step), at(${JSON.stringify(SPLICE_SENT)} + '-' + String(i + 1))]),
      at(${JSON.stringify(SPLICE_HEARD)}),
      ...(last(${JSON.stringify(FALLBACK_ANSWER)}) < 0 ? [] : [last(${JSON.stringify(FALLBACK_ANSWER)})]),
    ],
    working: !(${CHAT_IDLE}),
  };
})()`;

const SpliceReadingSchema = v.object({
  cards: v.array(v.object({ ping: v.number(), state: v.nullable(v.string()), tone: v.nullable(v.string()), spliced: v.boolean() })),
  order: v.array(v.number()),
  working: v.boolean(),
});

/**
 * Row: a page in the chat sends the agent a word at each step of its work. Each card is drawn as it arrives, while the
 * agent still works, after the words of the step it arrived in; once read, each sits there green, every one of them,
 * and a reload draws them there still (1008-r, 1008-x).
 */
export async function spliceSitsWhereItWasRead(target: FlowTarget): Promise<SpliceVerdict> {
  const workspace = await createFlowWorkspace(target, 'splice');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);
    const reading = async (): Promise<SpliceReading> => v.parse(SpliceReadingSchema, await page.evaluate(SPLICE_READING));
    const chatHas = (words: string): string => `(document.querySelector('#chat')?.textContent ?? '').includes(${JSON.stringify(words)})`;

    await sendAndSettle(page, SPLICE_PAGE_ASK);
    // The chat draws the Ping page itself, and carries its kinu:slate session to the agent (1023-ac).
    const drawn = '[data-slate-ui="ping"] iframe[data-slate-drawn="page"]';

    await until(page, 'the Ping page drawn', `document.querySelector(${JSON.stringify(drawn)}) !== null`);
    const frame = await (await page.$(drawn))?.contentFrame();

    if (frame === undefined || frame === null) throw new Error('the Ping page has no frame');

    await frame.waitForSelector('#ping');

    // The work turn: sent, and clicked into once at each step while it waits.
    const composer = await typeIntoComposer(page, SPLICE_WORK_ASK);
    await composer.press('Enter');
    const arrivals: SpliceReading[] = [];

    for (const [index, step] of SPLICE_STEPS.entries()) {
      const sent = `${SPLICE_SENT}-${String(index + 1)}`;

      await until(page, `step ${String(index + 1)} waiting on its build`, chatHas(step));
      await frame.click('#ping');
      await until(page, `ping ${String(index + 1)}'s card`, `[...document.querySelectorAll('#chat [data-signal-card]')].some((el) => (el.textContent ?? '').includes(${JSON.stringify(sent)}))`);
      arrivals.push(await reading());
    }

    await until(page, 'the answer that read the pings', `${chatHas(SPLICE_HEARD)} && ${CHAT_IDLE}`);
    const answered = await reading();
    const heard = v.parse(v.string(), await page.evaluate(`(document.querySelector('#chat')?.innerText ?? '').split('\\n').find((line) => line.includes(${JSON.stringify(SPLICE_HEARD)}))?.trim() ?? ''`));

    // The page keeps the pings' cards while it is open; a later answer, the model's plain one, must not take them
    // (quiet-cairn-da44d09f).
    await sendAndSettle(page, 'Flow splice: thanks, that is all.');
    await until(page, 'the later answer', chatHas(FALLBACK_ANSWER));
    const followed = await reading();

    await page.reload({ waitUntil: 'load' });
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    await until(page, 'the answer drawn again', chatHas(SPLICE_HEARD));
    const again = await reading();

    return { arrivals, answered, followed, reloaded: again, heard };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface ApprovalStackVerdict {
  /** The asks once both commands parked, newest first, as the parked card lists them. */
  readonly stacked: readonly string[];
  /** What the parked card showed before any answer. */
  readonly openWords: string;
  /** The flow's asks once the newer was approved alone. */
  readonly afterFirst: readonly string[];
  /** What the chat showed once both answers reached the agent: each as its event, and the agent's reply to each. */
  readonly heard: { readonly approvedEvent: boolean; readonly deniedEvent: boolean; readonly approvedReply: boolean; readonly deniedReply: boolean };
}

/** The stack's cards, the open one first, then those behind it, nearest first. */
const STACK_KEYS = `(() => {
  const cards = [...document.querySelectorAll('${ATTENTION_CARD}, ${ATTENTION_BEHIND}')];
  const open = cards.filter((card) => card.hasAttribute('data-attention-card')).map((card) => card.getAttribute('data-attention-card'));
  const behind = cards.filter((card) => card.hasAttribute('data-attention-behind')).map((card) => card.getAttribute('data-attention-behind')).reverse();

  return [...open, ...behind];
})()`;

/**
 * The flow's own card, opened first if another holds the front, as a page expression: the account's other runs raise
 * cards too (account memory reaches every workspace), and one created meanwhile takes the front of a stack no pointer
 * is on, so a card opened in one step can be behind by the next. Each step that touches the card opens it in the
 * same page task.
 */
function ownCard(key: string): string {
  return `(() => {
    const open = () => document.querySelector(${JSON.stringify(attentionCard(key))});

    if (open() === null) document.querySelector(${JSON.stringify(attentionBehind(key))})?.click();

    return open();
  })()`;
}

/** Presses `words` on the flow's own card, opening it first if another took the front, until the press lands. */
export async function answerStackCard(page: Page, key: string, words: string): Promise<void> {
  await until(page, `the flow's own card answered ${words}`, `(() => {
    const button = [...(${ownCard(key)}?.querySelectorAll('button') ?? [])].find((each) => each.textContent?.trim() === ${JSON.stringify(words)});

    button?.click();

    return button !== undefined;
  })()`);
}

/**
 * Unticks the parked command `row` on the flow's own batch card `key`, opening it first, until its box stands
 * unticked. On 2026-10-17 a card another run raised took the front between finding the box and pressing it, and the
 * press met a box no longer in the page ("Node is detached from document"). The box is the design system's checkbox,
 * a `role="checkbox"` button that says its state in `aria-checked` (ui/Check.tsx): a flow that looked for an `input`
 * waited on staging until its runner's bound (324bd728d, 2026-10-21).
 */
export async function untickOwnRow(page: Page, key: string, row: string): Promise<void> {
  await until(page, `the flow's command ${row} unticked on its own card`, `(() => {
    const box = ${ownCard(key)}?.querySelector(${JSON.stringify(`${parkedCommand(row)} ${CHECKBOX}`)});

    if (!(box instanceof HTMLElement)) return false;
    if (box.getAttribute('aria-checked') === 'true') box.click();

    return box.getAttribute('aria-checked') === 'false';
  })()`);
}

const CHAT_TEXT = `(document.querySelector('#chat')?.textContent ?? '')`;

/** The parked commands the flow's batch card lists, newest first, as their asks' keys. */
const PARKED_ROWS = `[...document.querySelectorAll('${ATTENTION_CARD} ${PARKED_COMMAND}')].map((row) => 'action:' + row.getAttribute('data-parked-command'))`;

/**
 * Row: one turn parks two commands for its owner. They wait together on one card docked to the composer, the newer
 * first; the newer approved alone, the other is its own card, and denying it clears the stack. Each answer reaches the
 * agent: its wake shows in the chat as the event it is, and the agent answers each.
 */
export async function approvalsStackAtTheComposer(target: FlowTarget): Promise<ApprovalStackVerdict> {
  const workspace = await createFlowWorkspace(target, 'approvals');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    await sendAndSettle(page, APPROVALS_ASK);
    // Actions belong to this fresh workspace; account-memory cards belong to every workspace of the account. The
    // flow's card is opened first if another took the front. Its rows and words are read in the look that found both
    // rows: on staging 2026-10-23 (8769744f6) a card took the front between that look and a second one, which found
    // none ("Expected string but received undefined").
    await until(page, "both of the flow's parked commands on one card", `(() => {
      const rows = ${PARKED_ROWS};

      if (rows.length === 2) {
        const card = document.querySelector('${ATTENTION_CARD}');

        window.flowStack = { rows, card: card?.getAttribute('data-attention-card') ?? '', words: card?.textContent ?? '' };

        return true;
      }

      ${STACK_KEYS}.filter((key) => key.startsWith('action:')).forEach((key) => document.querySelector('[data-attention-behind="' + key + '"]')?.click());

      return false;
    })()`);

    const { rows: stacked, card, words: openWords } = v.parse(
      v.object({ rows: v.tuple([v.string(), v.string()]), card: v.string(), words: v.string() }), await page.evaluate('window.flowStack'),
    );

    const remaining = `${STACK_KEYS}.filter((key) => ${JSON.stringify(stacked)}.includes(key))`;

    // The older unticked, the newer approved alone. The batch card goes by the key of whichever of its rows opened it
    // (the newest, or the one a click behind chose), so it is found by the key it had, never by its first row's: on
    // production 2026-11-05 (80d8a9cbe) a card behind was chosen by its older row, and a wait for the newer's waited out.
    await untickOwnRow(page, card, stacked[1].slice('action:'.length));
    await answerStackCard(page, card, 'Approve 1');
    // The batch card stands for both under one key until the answer lands, so the other is only alone once it ends.
    await until(page, "the flow's other card remains", `${PARKED_ROWS}.length < 2 && ${remaining}.length === 1`);
    const afterFirst = v.parse(v.array(v.string()), await page.evaluate(remaining));

    await answerStackCard(page, stacked[1], 'Deny');
    await until(page, "the flow's own stack cleared", `${remaining}.length === 0`);
    await until(page, 'both answers in the chat and heard by the agent', `${CHAT_TEXT}.includes('You approved') && ${CHAT_TEXT}.includes('You denied')`
      + ` && /${DECISION_HEARD}[^]*approved/u.test(${CHAT_TEXT}) && /${DECISION_HEARD}[^]*denied/u.test(${CHAT_TEXT})`);
    const said = v.parse(v.string(), await page.evaluate(CHAT_TEXT));

    return {
      stacked, openWords, afterFirst,
      heard: {
        approvedEvent: said.includes('You approved'), deniedEvent: said.includes('You denied'),
        approvedReply: new RegExp(`${DECISION_HEARD}[^]*approved`, 'u').test(said), deniedReply: new RegExp(`${DECISION_HEARD}[^]*denied`, 'u').test(said),
      },
    };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface HireApprovalVerdict {
  /** The asks the hire's own pane stacked once its command parked, and the open card's words. */
  readonly paneStacked: readonly string[];
  readonly openWords: string;
  /** Whether the hire, woken by the approval, said its re-issue ran. */
  readonly ran: boolean;
}

/**
 * Row: a chat agent the owner made runs a command its workspace gates (strict, nobody granted it). It parks as the
 * hire's own ask, stacked on the hire's composer; approved there, the hire is woken on its own queue and its re-issue
 * runs. Before, a hire was refused outright: "needs owner approval, nobody to ask".
 */
export async function hireParksAndRunsOnApproval(target: FlowTarget): Promise<HireApprovalVerdict> {
  const workspace = await createFlowWorkspace(target, 'hire-approval');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    await startNewChat(page);
    const agentPath = `/workspace/${encodeURIComponent(workspace)}/agents/`;
    const agent = v.parse(v.string(), await page.evaluate(`decodeURIComponent(location.pathname.slice(${String(agentPath.length)}))`));
    const pane = `[data-agent-pane="${workspace}/agents/${agent}"]`;

    await until(page, "the new agent's own composer", agentComposer(workspace, agent));
    await sendAndSettle(page, HIRE_APPROVAL_ASK);
    await until(page, "the hire's ask stacked on its composer", `document.querySelector(${JSON.stringify(`${pane} [data-attention-stack]`)}) !== null`);
    const paneStacked = v.parse(v.array(v.string()), await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${pane} ${ATTENTION_CARD}`)})].map((card) => card.getAttribute('data-attention-card'))`));
    const openWords = v.parse(v.string(), await page.evaluate(`document.querySelector(${JSON.stringify(`${pane} ${ATTENTION_CARD}`)})?.textContent ?? ''`));

    await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${pane} ${ATTENTION_CARD} button`)})].find((button) => button.textContent?.trim() === 'Approve')?.click()`);
    await until(page, "the hire's stack cleared", `document.querySelector(${JSON.stringify(`${pane} [data-attention-stack]`)}) === null`);
    await until(page, 'the hire, woken, saying its re-issue ran or did not', `/HIRE (RAN|STILL BLOCKED)/u.test(document.querySelector(${JSON.stringify(pane)})?.textContent ?? '')`);
    const ran = v.parse(v.boolean(), await page.evaluate(`(document.querySelector(${JSON.stringify(pane)})?.textContent ?? '').includes(${JSON.stringify(HIRE_RAN)})`));

    return { paneStacked, openWords, ran };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface AgentWorkspaceVerdict {
  /** Whether the account already listed a workspace of that name before the agent's turn. */
  readonly existedBefore: boolean;
  /** The link the agent repeated from `agent.createWorkspace`'s answer, and the workspace it names. */
  readonly link: string;
  readonly created: { readonly name: string; readonly displayName: string } | null;
  /** The Agent tab's Changelog entry for it: its words, and the workspace it opens. */
  readonly changelog: { readonly summary: string; readonly opens: string } | null;
  /** The receipt lines under the turn's calls (WEB-3), and the operations the opened calls list: what the host recorded
   *  the program did. */
  readonly receipts: readonly string[];
  readonly operations: readonly string[];
}

/** Every fold of the chat's settled work and every call opened, so each call's receipt is drawn whole. */
const OPEN_FOLDS = `(() => {
  for (const fold of document.querySelectorAll('#chat :is([data-tool-run], [data-turn-rollup], [data-tool-state])[aria-expanded="false"], #chat :is([data-tool-run], [data-turn-rollup]) button[aria-expanded="false"]')) fold.click();
})()`;

/**
 * Row: the workspace's main agent creates a workspace in its owner's account, at once, nothing asked (the owner,
 * 2026-10-19): once its turn is over the workspace exists under the name the agent gave it, so no approval held it; the
 * agent's reply carries its link, and the Agent tab's Changelog records it with a way to open it. The row never opens
 * Work: with nothing waiting there, Work is not in the strip at all.
 */
export async function agentCreatesAWorkspace(target: FlowTarget): Promise<AgentWorkspaceVerdict> {
  const workspace = await createFlowWorkspace(target, 'agent-ws');
  let created: string | null = null;

  try {
    const before = new Set((await listWorkspaces(target.origin, target.identity)).map((row) => row.name));
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    await sendAndSettle(page, AGENT_WORKSPACE_ASK);
    await until(page, "the agent's reply with the new workspace's link",
      `(document.querySelector('#chat')?.textContent ?? '').includes(${JSON.stringify(AGENT_WORKSPACE_REPLY)})`);
    // The reply's link as the chat drew it, never read out of the chat's joined text: a message's clock time follows its
    // last word with no space between, so a link that ends the reply read as `…/workspace/name06:40` (2026-10-25).
    const link = v.parse(v.string(), await page.evaluate(`[...document.querySelectorAll('#chat a[href*="/workspace/"]')].at(-1)?.href ?? ''`));

    await page.evaluate(OPEN_FOLDS);
    await page.evaluate(OPEN_FOLDS);
    await painted(page);
    const receipts = v.parse(v.array(v.string()), await page.evaluate(`[...document.querySelectorAll('#chat [data-tool-receipt]')].map((line) => line.textContent ?? '')`));
    const operations = v.parse(v.array(v.string()), await page.evaluate(`[...document.querySelectorAll('#chat [data-receipt-operation]')].map((row) => row.getAttribute('data-receipt-operation') ?? '')`));

    created = /\/workspace\/([a-z0-9-]+)$/u.exec(link)?.[1] ?? null;
    const row = (await listWorkspaces(target.origin, target.identity)).find((entry) => entry.name === created);

    await openInspector(page);
    await until(page, 'Agent in the inspector strip', `document.querySelector('#inspector button[aria-label="Agent"]') !== null`);
    await page.evaluate(stripTab('Agent'));
    const entry = `#inspector [data-changelog-workspace=${JSON.stringify(created ?? '(none)')}]`;

    await until(page, "the Changelog's entry for the new workspace", `document.querySelector(${JSON.stringify(entry)}) !== null`);

    const changelog = v.parse(v.nullable(v.object({ summary: v.string(), opens: v.string() })), await page.evaluate(`(() => {
      const link = document.querySelector(${JSON.stringify(entry)});
      // The entry's details region is labelled by its summary.
      const details = link?.closest('[role="region"]');
      return link === null ? null : { summary: details?.getAttribute('aria-label') ?? '', opens: link.getAttribute('href') ?? '' };
    })()`));

    return {
      link, changelog, receipts, operations, existedBefore: created !== null && before.has(created),
      created: row === undefined ? null : { name: row.name, displayName: row.displayName ?? '' },
    };
  } finally {
    await removeFlowWorkspace(target, workspace);

    if (created !== null) await removeFlowWorkspace(target, created);
  }
}

export interface AccountMemoryVerdict {
  /** The proposal Settings → Memory offered the owner, before anything was kept. */
  readonly offered: string;
  /** What another workspace's agent answered before the owner accepted, and after. */
  readonly before: string;
  readonly after: string;
  /** What a share's viewer of the account's memory got: its status. */
  readonly viewerStatus: number;
}

/** The chat's last `marker <answer>`, for the answers the script can give; '' when there is none. */
async function lastReply(page: Page, marker: string, answers: readonly string[]): Promise<string> {
  const said = v.parse(v.string(), await page.evaluate(`document.querySelector('#chat')?.textContent ?? ''`));
  const replies = answers.map((answer) => `${marker} ${answer}`);
  const at = Math.max(...replies.map((reply) => said.lastIndexOf(reply)));

  return replies.find((reply) => said.startsWith(reply, at)) ?? '';
}

const RECALL_ANSWERS = [ACCOUNT_FACT.value, 'nowhere I know of'];

export interface AttachmentVerdict {
  /** The tray's chips once the file was dropped on the chat, by the names they show. */
  readonly tray: readonly string[];
  /** What the agent answered: `THE FILE SAYS <word>`, the word only the file held, or `nothing attached`. */
  readonly reply: string;
  /** Whether the sent message showed the file with its words, before a reload and after: the transcript keeps it. */
  readonly sent: boolean;
  readonly sentAfterReload: boolean;
}

/** The person's sent message holding the ask: its text, the attachment's chip with it. */
const SENT_ASK = `[...document.querySelectorAll('#chat [data-revert-turn]')]
  .map((control) => control.parentElement?.textContent ?? '')
  .some((text) => text.includes(${JSON.stringify(ATTACHMENT_ASK)}) && text.includes(${JSON.stringify(ATTACHMENT_FILE)}))`;

/**
 * Row: a person drops a text file on the chat, asks about it and sends (MA-019). The tray shows the file before Send;
 * the agent's reply repeats the one word only the file held, so the turn read it; the sent message shows the file, and
 * still does after a reload, from the stored transcript.
 */
export async function attachmentIsReadAndShown(target: FlowTarget): Promise<AttachmentVerdict> {
  const workspace = await createFlowWorkspace(target, 'attachment');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    // A drag from the desktop arrives as a drop whose DataTransfer carries the file: the same event a person's makes.
    await page.evaluate(`(() => {
      const pane = document.querySelector('#chat [data-agent-pane]');
      if (pane === null) throw new Error('the chat column has no pane to drop on');
      const files = new DataTransfer();
      files.items.add(new File([${JSON.stringify(`The word is ${ATTACHMENT_WORD}.
`)}], ${JSON.stringify(ATTACHMENT_FILE)}, { type: 'text/plain' }));
      for (const type of ['dragenter', 'dragover', 'drop']) pane.dispatchEvent(new DragEvent(type, { dataTransfer: files, bubbles: true, cancelable: true }));
    })()`);
    await until(page, "the dropped file in the composer's tray", `document.querySelector('#chat [data-attachments]') !== null`);

    const tray = v.parse(v.array(v.string()), await page.evaluate(`[...document.querySelectorAll('#chat [data-attachments] .t-mono')].map((name) => name.textContent ?? '')`));

    await sendAndSettle(page, ATTACHMENT_ASK);
    const reply = await lastReply(page, ATTACHMENT_REPLY, [ATTACHMENT_WORD, ATTACHMENT_UNREAD]);
    const sent = v.parse(v.boolean(), await page.evaluate(SENT_ASK));

    await page.reload({ waitUntil: 'load' });
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    await until(page, 'the sent ask in the stored transcript', `(document.querySelector('#chat')?.textContent ?? '').includes(${JSON.stringify(ATTACHMENT_ASK)})`);
    const sentAfterReload = v.parse(v.boolean(), await page.evaluate(SENT_ASK));

    await page.close();

    return { tray, reply, sent, sentAfterReload };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface LargeAttachmentVerdict {
  /** Each step of the upload's progress the chip showed, in percent, and where it stood when the message was sent. */
  readonly progress: readonly number[];
  readonly uploaded: boolean;
  /** What the agent answered: `THE PDF HOLDS <marker>`, the marker only the PDF held, or `no marker found`. */
  readonly reply: string;
}

/** A 20 MB PDF, built in the page: its marker first, where the file tool's search reads, then padding to its size. */
const LARGE_PDF = `(() => {
  const head = '%PDF-1.4\\n% ${LARGE_ATTACHMENT_MARKER}\\n';
  const pad = new Uint8Array(20 * 1024 * 1024 - head.length).fill(0x20);
  return new File([head, pad], ${JSON.stringify(LARGE_ATTACHMENT_FILE)}, { type: 'application/pdf' });
})()`;

/** A 20 MB PDF dropped on the chat uploads before the message is sent, the message names it, and the agent reads it. */
export async function largeAttachmentIsRead(target: FlowTarget): Promise<LargeAttachmentVerdict> {
  const workspace = await createFlowWorkspace(target, 'attachment-large');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    await page.evaluate(`(() => {
      window.__kinuFlowProgress = [];
      new MutationObserver(() => {
        const shown = document.querySelector('#chat [data-attachment-progress]')?.textContent;
        if (shown) window.__kinuFlowProgress.push(Number.parseInt(shown, 10));
      }).observe(document.body, { subtree: true, childList: true, characterData: true });
      const pane = document.querySelector('#chat [data-agent-pane]');
      if (pane === null) throw new Error('the chat column has no pane to drop on');
      const files = new DataTransfer();
      files.items.add(${LARGE_PDF});
      for (const type of ['dragenter', 'dragover', 'drop']) pane.dispatchEvent(new DragEvent(type, { dataTransfer: files, bubbles: true, cancelable: true }));
    })()`);
    // Uploaded, or refused with a notice in the composer: either way the composer has answered the drop.
    await until(page, 'the PDF uploaded from the tray, or refused', `document.querySelector('#chat [data-attachments] [data-attachment="uploaded"]') !== null
      || document.querySelector('#chat [data-composer-root] [aria-label="Notices"]') !== null`);
    const progress = v.parse(v.array(v.number()), await page.evaluate('window.__kinuFlowProgress'));
    const uploaded = v.parse(v.boolean(), await page.evaluate(`document.querySelector('#chat [data-attachments] [data-attachment="uploaded"]') !== null`));

    if (!uploaded) {
      await page.close();

      return { progress, uploaded, reply: '' };
    }

    await sendAndSettle(page, LARGE_ATTACHMENT_ASK);
    const reply = await lastReply(page, LARGE_ATTACHMENT_REPLY, [LARGE_ATTACHMENT_MARKER, LARGE_ATTACHMENT_UNREAD]);

    await page.close();

    return { progress, uploaded, reply };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface RewindVerdict {
  /** The asks the chat offers to walk back to once the rewind answered: the first, and not the one walked back past. */
  readonly sentAfter: readonly string[];
  /** What the composer holds once the rewind answered: the ask walked back past, to send again or change. */
  readonly composer: string;
  /** The harness's rows the chat shows once the rewind answered, and after a reload: the agent's notice is not one. */
  readonly systemRows: number;
  readonly systemRowsAfterReload: number;
}

const REWIND_KEPT = 'Flow rewind: the ask that stays.';

const REWIND_CUT = 'Flow rewind: the ask walked back past.';

/** The rows the harness wrote that the chat shows: none in this flow's chat but a rewind's notice could be one. */
const SYSTEM_ROWS = `[...document.querySelectorAll('#chat [data-system-event]')].filter((row) => row instanceof HTMLElement && row.offsetParent !== null).length`;

const COMPOSER_TEXT = `(() => { const area = [...document.querySelectorAll('#chat textarea')].find((each) => !each.disabled); return area instanceof HTMLTextAreaElement ? area.value : ''; })()`;

/**
 * Row: a person walks the chat back to before a message, the conversation alone (REWIND-0924). The chat ends before
 * it, and the row that tells the agent what its rewound turn left shows where the walk-back cut, live and after a
 * reload.
 */
export async function chatOnlyRewindReturnsTheAsk(target: FlowTarget): Promise<RewindVerdict> {
  const workspace = await createFlowWorkspace(target, 'rewind');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    await sendAndSettle(page, REWIND_KEPT);
    await sendAndSettle(page, REWIND_CUT);
    await page.evaluate(`(() => {
      const control = [...document.querySelectorAll('#chat [data-revert-turn]')]
        .find((each) => (each.parentElement?.textContent ?? '').includes(${JSON.stringify(REWIND_CUT)}));
      if (!(control instanceof HTMLElement)) throw new Error('no walk-back control on the ask to walk back past');
      control.click();
    })()`);
    // Its choices sit in the dialog's footer, beside the body that says it has read the turn's files.
    await until(page, 'the walk-back dialog, read', `document.querySelector('[data-revert-dialog="ready"]') !== null
      && document.querySelector('[data-revert-action="conversation"]') !== null`);

    const ledger = await frameLedger(page);

    try {
      ledger.restart();
      await page.click('[data-revert-action="conversation"]');
      // The rewind's transcript reaches every tab before its answer does (chat-transport's `history-reverted`).
      await waitOn(page, 'the walk-back answered', settledAfter(page, ledger, 'revertConversation'));
    } finally {
      await ledger.stop();
    }

    const sentAfter = v.parse(v.array(v.string()), await page.evaluate(SENT_MESSAGES));
    const composer = v.parse(v.string(), await page.evaluate(COMPOSER_TEXT));
    const systemRows = v.parse(v.number(), await page.evaluate(SYSTEM_ROWS));

    await page.reload({ waitUntil: 'load' });
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    await until(page, 'the kept ask in the stored transcript', `(document.querySelector('#chat')?.textContent ?? '').includes(${JSON.stringify(REWIND_KEPT)})`);
    await painted(page);
    const systemRowsAfterReload = v.parse(v.number(), await page.evaluate(SYSTEM_ROWS));

    await page.close();

    return { sentAfter, composer, systemRows, systemRowsAfterReload };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface ActivityVerdict {
  /** Whether Home already had the assistant, or the row installed it from Explore as a person would. */
  readonly installed: boolean;
  /** Activity's newest turn as it drew it: what set it off, what it changed, and why it stopped. */
  readonly newest: { readonly cause: string; readonly changed: readonly string[]; readonly stopped: string } | null;
}

/** Home is the assistant's chat: its bar in `focus` names it, and pressing it opens its Activity. */
const ASSISTANT_HOME = `document.querySelector('[data-workspace-bar][data-layout="focus"] [data-focus-identity]') !== null`;

/**
 * The account's Personal assistant, installed from Explore as a person installs it after setup when Home has none:
 * its blueprint's Install, kept as Home. Answers whether it had to.
 */
async function assistantOnHome(target: FlowTarget): Promise<boolean> {
  const page = await signedInPage(target.browser, target);

  try {
    await page.goto(`${target.origin}/`, { waitUntil: 'load' });
    await until(page, 'the home page', HOME_DRAWN);

    if (v.parse(v.boolean(), await page.evaluate(ASSISTANT_HOME))) return false;

    await page.goto(`${target.origin}/explore/workspaces/${PERSONAL_ASSISTANT_ID}`, { waitUntil: 'load' });
    await until(page, "the assistant's Install", `document.querySelector('[data-blueprint-install]') !== null`);
    await page.click('[data-blueprint-install]');
    await until(page, 'the install dialog', `document.querySelector('[data-install-confirm]') !== null`);
    await page.click('[data-install-confirm]');
    await until(page, "Home as the assistant's chat", `location.pathname === '/' && ${ASSISTANT_HOME}`);

    return true;
  } finally {
    await page.close();
  }
}

/**
 * Row: the assistant's Activity (1018-xao, Muse's activity log). An ask on Home runs a program that creates a
 * workspace, then the provider refuses the rest; pressing the assistant in Home's bar opens its Activity, whose newest
 * turn says the person set it off, what the program changed and why it stopped.
 */
export async function activityIsShown(target: FlowTarget): Promise<ActivityVerdict> {
  const installed = await assistantOnHome(target);
  const before = new Set((await listWorkspaces(target.origin, target.identity)).map((row) => row.name));
  const page = await openWorkspacePage(target, '/');

  try {
    // A deployment's assistant keeps its chat between runs, so an earlier run's refusal may already be drawn: this run
    // waits for one more than it found (staging, 2026-10-23: the wait ended at once, before this turn had run).
    const refusals = await page.$$eval('#chat [data-turn-failure]', (drawn) => drawn.length);

    await sendInChat(page, ACTIVITY_ASK);
    // The refusal is this row's outcome, not a dead end: `until` would end the row on it, and the chat beside Activity
    // keeps saying it, so these waits are bare and the row's deadline ends them.
    await named('the turn to stop on the refusal', () => page.waitForFunction(
      (found: number) => document.querySelectorAll('#chat [data-turn-failure]').length > found, { polling: 100 }, refusals));
    await page.click('[data-focus-identity]');
    await named("Activity's turns", () => page.waitForFunction(`document.querySelector('[data-activity-entry]') !== null`, { polling: 100 }));

    const newest = v.parse(v.nullable(v.object({ cause: v.string(), changed: v.array(v.string()), stopped: v.string() })), await page.evaluate(`(() => {
      const entry = document.querySelector('[data-activity-entry]');
      return entry === null ? null : {
        cause: entry.getAttribute('data-cause') ?? '',
        changed: [...entry.querySelectorAll('[data-activity-changed] li')].map((change) => change.textContent ?? ''),
        stopped: entry.querySelector('[data-activity-failed]')?.textContent ?? '',
      };
    })()`));

    return { installed, newest };
  } finally {
    await page.close();

    for (const row of await listWorkspaces(target.origin, target.identity)) {
      if (!before.has(row.name) && row.displayName === ACTIVITY_WORKSPACE) await removeFlowWorkspace(target, row.name);
    }
  }
}

async function flowMemoryProposals(target: FlowTarget, workspace: string, key: string): Promise<readonly AccountMemoryProposal[]> {
  const response = await fetch(`${target.origin}/api/user/memory`, { headers: webHeaders(target.identity) });

  if (!response.ok) throw new Error(`reading the flow's account-memory proposals answered ${String(response.status)}`);
  const view = v.parse(v.object({ pending: v.array(AccountMemoryProposalSchema) }), await response.json());

  return view.pending.filter((row) => row.origin.workspace === workspace && row.proposal.kind === 'fact' && row.proposal.key === key);
}

/** End only this workspace's fixture proposals; the shared account's other proposals stay pending. */
async function clearFlowMemory(target: FlowTarget, workspace: string, key: string): Promise<void> {
  const headers = webHeaders(target.identity);

  for (const proposal of await flowMemoryProposals(target, workspace, key)) {
    const declined = await fetch(`${target.origin}/api/user/memory/proposals/${encodeURIComponent(proposal.id)}`, {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ decision: 'decline' }),
    });

    if (!declined.ok && declined.status !== 404) throw new Error(`declining the flow's proposal answered ${String(declined.status)}`);
  }

  const forgotten = await fetch(`${target.origin}/api/user/memory/facts/${encodeURIComponent(key)}`, { method: 'DELETE', headers });

  if (!forgotten.ok) throw new Error(`forgetting the flow's fixture fact answered ${String(forgotten.status)}`);
}

/**
 * Row: the owner says a fact about themselves in one workspace; its agent proposes it for the account; nothing another
 * workspace reads holds it until the owner accepts it in Settings → Memory; then another workspace's agent recalls it.
 * A request without the owner's session reads nothing of it.
 */
export async function accountMemoryCrossesWorkspaces(target: FlowTarget): Promise<AccountMemoryVerdict> {
  const said = await createFlowWorkspace(target, 'memory-a');
  const asked = await createFlowWorkspace(target, 'memory-b');

  try {
    const first = await openWorkspacePage(target, `/workspace/${encodeURIComponent(said)}`);

    await sendAndSettle(first, ACCOUNT_FACT_ASK);
    const second = await openWorkspacePage(target, `/workspace/${encodeURIComponent(asked)}`);

    await sendAndSettle(second, ACCOUNT_RECALL_ASK);
    const before = await lastReply(second, ACCOUNT_RECALL_REPLY, RECALL_ANSWERS);
    const settings = await signedInPage(target.browser, target);

    await settings.goto(`${target.origin}/user/settings#memory`, { waitUntil: 'load' });
    await until(settings, 'Settings → Memory loaded', `document.querySelector('[data-account-memory]') !== null`);

    const filed = (await flowMemoryProposals(target, said, ACCOUNT_FACT.key))[0];

    if (filed === undefined) throw new Error('the flow\'s workspace filed no account-memory proposal');
    const proposal = `[data-account-memory-proposal=${JSON.stringify(filed.id)}]`;

    await until(settings, 'the flow\'s proposal in Settings → Memory', `document.querySelector(${JSON.stringify(proposal)}) !== null`);
    const offered = v.parse(v.string(), await settings.evaluate(`document.querySelector(${JSON.stringify(proposal)})?.textContent ?? ''`));

    await settings.evaluate(`document.querySelector(${JSON.stringify(proposal)})?.querySelector('button')?.click()`);
    await until(settings, 'the fact kept', `document.querySelector('[data-account-memory-fact=${JSON.stringify(ACCOUNT_FACT.key)}]') !== null`);
    await sendAndSettle(second, ACCOUNT_RECALL_ASK);
    const after = await lastReply(second, ACCOUNT_RECALL_REPLY, RECALL_ANSWERS);
    const viewer = await fetch(`${target.origin}/api/user/memory`);

    return { offered, before, after, viewerStatus: viewer.status };
  } finally {
    await clearFlowMemory(target, said, ACCOUNT_FACT.key);
    await removeFlowWorkspace(target, said);
    await removeFlowWorkspace(target, asked);
  }
}

export interface StackMemoryVerdict {
  /** The memory card's words in the stack once the agent proposed the fact. */
  readonly offered: string;
  /** The agent's recall, before the owner kept it and after. */
  readonly before: string;
  readonly after: string;
}

/**
 * Row: an agent proposes an account fact; the proposal waits in the chat's attention stack, pushed by the owner's user
 * object on the socket the page already holds; kept there, the agent's recall returns it.
 */
export async function accountMemoryInTheStack(target: FlowTarget): Promise<StackMemoryVerdict> {
  const workspace = await createFlowWorkspace(target, 'stack-memory');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);
    const answers = [STACK_FACT.value, 'nowhere I know of'];

    await sendAndSettle(page, STACK_FACT_ASK);
    await sendAndSettle(page, STACK_RECALL_ASK);
    const before = await lastReply(page, STACK_RECALL_REPLY, answers);

    const filed = (await flowMemoryProposals(target, workspace, STACK_FACT.key))[0];

    if (filed === undefined) throw new Error('the flow\'s workspace filed no stack-memory proposal');
    const key = `memory:${filed.id}`;
    const card = attentionCard(key);
    const behind = attentionBehind(key);

    await until(page, 'the flow\'s proposal in the attention stack', `document.querySelector(${JSON.stringify(`${card}, ${behind}`)}) !== null`);
    // Brought to the front if anything newer waits.
    await page.evaluate(`document.querySelector(${JSON.stringify(behind)})?.click()`);
    await until(page, 'the proposal open', `document.querySelector(${JSON.stringify(card)}) !== null`);
    const offered = v.parse(v.string(), await page.evaluate(`document.querySelector(${JSON.stringify(card)})?.textContent ?? ''`));

    await page.evaluate(`[...document.querySelectorAll(${JSON.stringify(`${card} button`)})].find((button) => button.textContent?.trim() === 'Keep for every workspace')?.click()`);
    await until(page, 'the flow\'s proposal gone from the stack', `document.querySelector(${JSON.stringify(`${card}, ${behind}`)}) === null`);
    await sendAndSettle(page, STACK_RECALL_ASK);
    const after = await lastReply(page, STACK_RECALL_REPLY, answers);

    return { offered, before, after };
  } finally {
    await clearFlowMemory(target, workspace, STACK_FACT.key);
    await removeFlowWorkspace(target, workspace);
  }
}

export interface AgentReturnVerdict {
  readonly workspace: string;
  readonly agent: string;
  /** The name the row gave the agent through its tab's own rename. */
  readonly renamed: string;
  /** The words the row sent the agent. */
  readonly said: string;
  /** The agent as the page showed it once renamed, before the reader left. */
  readonly before: AgentPresence;
  /** The same agent in a new page opened on it after visiting another
   *  workspace, once that page had an answer to everything it asked. */
  readonly after: AgentPresence;
  /** The chat column's text in that new page. */
  readonly conversation: string;
}

/**
 * Row: an agent a person made, messaged and named is all still there when
 * they come back to it.
 *
 * Make an agent with the strip's '+', message it and let the turn end (its
 * title lands), rename it through its tab and open the Agents sidebar. Go to
 * another workspace, then return in a new page and open Agents again: its tab,
 * its sidebar row and its conversation must all be there. #13, the owner's
 * report of 2026-09-23: every agent was present over the API and a reloaded page
 * showed none of them.
 */
/**
 * The chat column's conversation, whole: its pane shows the conversation's beginning once nothing older is left to read,
 * by a page it read or by the window its room seeded it with, whose frame says it reaches the start (c1c9c18e9). A wait
 * for the page read alone waited out the runner's bound on rc22 (2620e7c05): a short chat seeded whole reads none. An
 * empty chat shows no edge, so this is for a chat that has rows.
 */
const CHAT_FROM_ITS_BEGINNING = `[...document.querySelectorAll('#chat [data-scroll-edge]')]
  .some((edge) => edge.textContent?.includes('Beginning of the conversation') === true)`;

/** An empty chat drawn as empty: its connect frame said so, and no page is read for it. */
const CHAT_DRAWN_EMPTY = `document.querySelector('#chat')?.textContent?.includes('Send the first message to start.') === true
  && document.querySelector('#chat [data-testid="conversation-skeleton"]') === null`;

export async function agentIsThereOnReturn(target: FlowTarget): Promise<AgentReturnVerdict> {
  const workspace = await createFlowWorkspace(target, 'agent-return');
  const elsewhere = await createFlowWorkspace(target, 'agent-elsewhere');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    await startNewChat(page);

    const agentPath = `/workspace/${encodeURIComponent(workspace)}/agents/`;

    await until(page, "the new agent's page", `location.pathname.startsWith(${JSON.stringify(agentPath)})`);

    const agent = v.parse(v.string(), await page.evaluate(`decodeURIComponent(location.pathname.slice(${String(agentPath.length)}))`));

    // The address changes a render before the pane does, and the Main pane's composer is live until then: words
    // typed into it went to the Main chat, and this row read the agent's empty one (2026-09-25).
    await until(page, "the new agent's own composer", agentComposer(workspace, agent));
    const said = `Reply with one word: ${agent}.`;
    const renamed = `Flow ${agent.slice(-6)}`;

    await sendAndSettle(page, said);
    const renameLedger = await frameLedger(page);

    // Rename through the tab: its pencil opens the name field with the current
    // name selected, so typing replaces it.
    await page.hover(`${CHATS} ${agentTab(agent)} a`);
    await page.click(`${CHATS} ${agentTab(agent)} ${RENAME_BUTTON}`);
    await until(page, "the chat's name field", `document.querySelector('input[aria-label="Chat name"]') !== null`);
    await page.keyboard.type(renamed);
    renameLedger.restart();
    await page.keyboard.press('Enter');
    await until(page, 'the name field to close', `document.querySelector('input[aria-label="Chat name"]') === null`);
    // The rename reply can close the editor before the deferred reads_changed notice refreshes the sidebar.
    await settledAfter(page, renameLedger, 'renameSubagentAgent', 'listWorkspaceAgents');
    await renameLedger.stop();
    // The counter is the sidebar's, drawn once its workspaces have arrived, as the return below waits for them too.
    await until(page, "the sidebar's workspace list", SIDEBAR_LISTED);
    await page.click(AGENTS_COUNTER);
    await painted(page);

    // The current row belongs to the agent whose chat is open; its key is an actor id, not the URL name.
    const actorId = v.parse(v.string(), await page.$eval(
      `[data-sidebar-agents="${workspace}"] [data-agent-row][aria-current="page"]`,
      (row) => row.getAttribute('data-agent-row'),
    ));

    const before = await agentPresence(page, workspace, agent, actorId);

    await page.goto(`${target.origin}/workspace/${encodeURIComponent(elsewhere)}`, { waitUntil: 'load' });
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    await page.close();

    const back = await signedInPage(target.browser, target);
    const ledger = await frameLedger(back);

    // Back to the workspace, the way a person returns: its own page, not the agent's.
    await back.goto(`${target.origin}/workspace/${encodeURIComponent(workspace)}`, { waitUntil: 'load' });
    // The agents list arrives on the opening read (`getWorkspaceOpening`), not on its own; the workspace's own chat is
    // empty here, which its connect frame says, so it is drawn empty with no page read.
    await settledAfter(back, ledger, 'getWorkspaceOpening');
    await until(back, "the workspace's own chat, drawn empty", CHAT_DRAWN_EMPTY);
    // The sidebar's workspaces arrive over HTTP once the roster socket opens, which the ledger does not see.
    await until(back, "the sidebar's workspace list", SIDEBAR_LISTED);
    await back.click(AGENTS_COUNTER);
    await painted(back);

    const after = await agentPresence(back, workspace, agent, actorId);

    // Its conversation, through its tab, when the tab is there to press.
    let conversation = '';

    if (after.tab !== null) {
      ledger.restart();
      await back.click(`${CHATS} ${agentTab(agent)} a`);
      await until(back, "the agent's page", `location.pathname === ${JSON.stringify(`${agentPath}${encodeURIComponent(agent)}`)}`);
      await until(back, "the agent's own composer", agentComposer(workspace, agent));
      await until(back, "the agent's conversation from its beginning", CHAT_FROM_ITS_BEGINNING);
      await settledAfter(back, ledger);
      conversation = v.parse(v.string(), await back.evaluate(`document.querySelector('#chat')?.textContent ?? ''`));
    }

    await ledger.stop();
    await back.close();

    return { workspace, agent, renamed, said, before, after, conversation };
  } finally {
    await removeFlowWorkspace(target, workspace);
    await removeFlowWorkspace(target, elsewhere);
  }
}

/** Click the control; an absent control throws, and that is the finding. */
const ClickScripts = {
  lastAgentTab: `(() => {
    const target = [...document.querySelectorAll('${CHATS} ${AGENT_TAB} a')].pop();
    if (target === undefined) throw new Error('no chat tab to open');
    target.click();
  })()`,
  mainTab: `(() => {
    const main = document.querySelector('${CHATS} ${agentTab('main')} a');
    if (main === null) throw new Error('no Main tab to return to');
    main.click();
  })()`,
  filesTab: `(() => {
    const files = document.querySelector('nav[aria-label="Workspace"] button[aria-label="Files"]');
    if (!(files instanceof HTMLElement)) throw new Error('no Files tab');
    files.click();
  })()`,
} as const;

/** Workspace-scoped reads the right panel owns; Agent and Activity are per
 *  agent. `getEvolutionChangelog` belongs here by ownership even though
 *  `rpc-gate` classifies it `interactive` rather than `workspace.read` — that
 *  axis is authorization, and the Journal it feeds is the workspace's. */
const WORKSPACE_READS = [
  'getWorkspaceOpening', 'getWorkspaceSnapshot', 'getExposedPorts', 'listPendingActions', 'getMemoryContent',
  'getToolDescriptions', 'getExecutors', 'listBackgroundJobs', 'listSlates',
  'listPendingConsents', 'getActivePlanReview', 'getEvolutionChangelog',
] as const;

/** One of the reads above, as a type: the delta table below is keyed by the
 *  same closed set the gate measures, not by an open dictionary. */
type WorkspaceRead = (typeof WORKSPACE_READS)[number];

/** The workspace-scoped reads re-sent between two counts, by method. The total
 *  is the row's verdict; the names are what a fix has to act on. */
function readsBetween(
  before: Readonly<Record<string, number>>, after: Readonly<Record<string, number>>,
): Partial<Record<WorkspaceRead, number>> {
  const delta: Partial<Record<WorkspaceRead, number>> = {};

  for (const method of WORKSPACE_READS) {
    const count = (after[method] ?? 0) - (before[method] ?? 0);

    if (count > 0) delta[method] = count;
  }

  return delta;
}

export interface PanelVerdict {
  readonly scrollSurvives: boolean;
  readonly scrollMarked: number;
  readonly scrollValue: number;
  /** Which workspace-scoped reads were re-sent, and how often, per direction. */
  readonly readsOnSwitch: Readonly<Partial<Record<WorkspaceRead, number>>>;
  readonly readsOnBack: Readonly<Partial<Record<WorkspaceRead, number>>>;
  readonly workspaceReadsOnSwitch: number;
  readonly workspaceReadsOnBack: number;
  /** Frames the '+' tab's own `actor/<name>` socket answered with. */
  readonly agentSocketFrames: number;
}

/**
 * Row (B6): the right panel keeps its Work, Files and Env state across a switch
 * to a new agent's tab and back: the same DOM node, the same scroll offset, and
 * no workspace-scoped read re-sent in either direction. The new agent's pane is
 * live only once its own actor socket answers, which needs its agent facet, so
 * this row runs on a deployment: under `vite dev` no facet loads (2026-09-30).
 */
export async function rightPanelKeepsItsState(target: FlowTarget): Promise<PanelVerdict> {
  const workspace = await createFlowWorkspace(target, 'panel');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    await startNewChat(page);
    await until(page, 'an agent tab after Main, current', `${ACTIVE_TAB_INDEX} > 0`);
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    await page.evaluate(ClickScripts.mainTab);
    await until(page, "Main's tab, current", `${ACTIVE_TAB_INDEX} === 0`);
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);

    await openInspector(page);

    const counter = await countRpc(page);

    await page.evaluate(ClickScripts.filesTab);
    await until(page, 'the Files tab, active',
      `document.querySelector('nav[aria-label="Workspace"] button[aria-label="Files"][aria-current="true"]') !== null`);

    const marked = v.parse(
      v.object({ ok: v.literal(true), scrollTop: v.number() }),
      await page.evaluate(() => {
        const strip = document.querySelector('#inspector nav[aria-label="Workspace"]');
        const content = strip?.parentElement?.parentElement?.children[1];

        if (!content) return { ok: false as const, scrollTop: -1 };

        content.setAttribute('data-live-probe', 'work-surface');
        content.scrollTop = 53;

        return { ok: true as const, scrollTop: content.scrollTop };
      }),
    );

    const beforeSwitch = counter.counts();

    await page.evaluate(ClickScripts.lastAgentTab);
    await until(page, 'an agent tab after Main, current', `${ACTIVE_TAB_INDEX} > 0`);

    // The '+' flow: the subagent column mounts a composer its own socket has
    // enabled. The hosted-actor socket defect left that pane connecting forever,
    // so this row's number is the frames that socket answered with. The composer
    // turns live on the socket's open, before its first frame, so the row waits
    // for that frame before it counts.
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    await waitOn(page, "the agent tab's actor socket to answer", counter.actorAnswered());

    const afterSwitch = counter.counts();

    await page.evaluate(ClickScripts.mainTab);
    await until(page, "Main's tab, current", `${ACTIVE_TAB_INDEX} === 0`);
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    // Let the switch back land before the node is read: a remount replaces the
    // marked element, and the count of marked nodes settles at 0 when it does.
    await settled(page, `document.querySelectorAll('[data-live-probe="work-surface"]').length`);

    const afterBack = counter.counts();

    const survives = v.parse(
      v.object({ scrollTop: v.number() }),
      await page.evaluate(() => ({ scrollTop: document.querySelector('[data-live-probe="work-surface"]')?.scrollTop ?? -1 })),
    );

    await counter.stop();
    await page.close();

    const onSwitch = readsBetween(beforeSwitch.sent, afterSwitch.sent);
    const onBack = readsBetween(afterSwitch.sent, afterBack.sent);

    return {
      scrollSurvives: survives.scrollTop === marked.scrollTop,
      scrollMarked: marked.scrollTop,
      scrollValue: survives.scrollTop,
      readsOnSwitch: onSwitch,
      readsOnBack: onBack,
      workspaceReadsOnSwitch: Object.values(onSwitch).reduce((sum, count) => sum + count, 0),
      workspaceReadsOnBack: Object.values(onBack).reduce((sum, count) => sum + count, 0),
      agentSocketFrames: afterSwitch.actorFrames - beforeSwitch.actorFrames,
    };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

/** What a pane shows of a given phrase and of its cards, in one read: the
 *  leafmost visible carriers of the phrase (an element whose text holds it
 *  while no child does — one per rendered entry) and the kinds of the cards
 *  that carry a kind attribute at all. */
async function paneHolds(page: Page, phrase: string): Promise<{ carriers: number; cards: string[] }> {
  return v.parse(
    v.object({ carriers: v.number(), cards: v.array(v.string()) }),
    await page.evaluate((needle: string) => {
      const visible = (el: Element): boolean => el.getClientRects().length > 0;

      const carriers = [...document.querySelectorAll('#chat [data-agent-pane] *')]
        .filter(visible)
        .filter((el) => (el.textContent ?? '').includes(needle))
        .filter((el) => ![...el.children].some((child) => (child.textContent ?? '').includes(needle)));

      const cards = [...document.querySelectorAll('#chat [data-agent-pane] [data-system-event], #chat [data-agent-pane] [data-advisor-severity]')]
        .filter(visible)
        .map((el) => el.getAttribute('data-system-event') ?? el.getAttribute('data-advisor-severity') ?? '?');

      return { carriers: carriers.length, cards };
    }, phrase),
  );
}

/** Each pane renders its own transcript and no other actor's. Measured with a
 *  marker per side — words this run sent into the root and words it sent into
 *  the actor — rather than by card markup: a `signal_card` frame carries no
 *  actor id at all (`SignalCardEvent`), which is the defect's own mechanism,
 *  and the workspace-created card carries no attribute either
 *  (`WorkspaceCreatedCard` is a styled pill), so the card kinds below are
 *  evidence beside the two counts, never the verdict. */
export interface StampedCardVerdict {
  /** Carriers of the ROOT's own message inside the ACTOR's pane. */
  readonly rootMarkerInActorPane: number;
  /** Carriers of the ACTOR's message inside the ROOT's pane. */
  readonly actorMarkerInRootPane: number;
  /** Card kinds each pane showed, by the attributes the cards that have one
   *  carry — `data-system-event`, `data-advisor-severity`. */
  readonly actorCards: readonly string[];
  readonly rootCards: readonly string[];
  /** `signal_card` frames the page's sockets carried, and how many of all
   *  received frames arrived on the actor's own socket. */
  readonly signalCardFrames: number;
  readonly actorSocketFrames: number;
  /** Where the actor-pane send landed. */
  readonly sentOn: SendSite;
}

/**
 * Row (B3's symptom): each pane renders its own transcript and no other
 * actor's. Driven through the real flow — a turn on Main, the '+' tab, a turn
 * on the new agent — and measured in both directions with one marker per side.
 * The new agent's turn runs in its agent facet, so this row runs on a
 * deployment: under `vite dev` no facet loads (2026-09-30).
 */
export async function eachPaneKeepsItsTranscript(target: FlowTarget): Promise<StampedCardVerdict> {
  const workspace = await createFlowWorkspace(target, 'stamped');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);
    const counter = await countRpc(page);

    // The root gets a turn of its own first, so the actor's pane below has
    // something it could leak: a transcript with words in it. Without this the
    // actor-side direction of the row could not go red at all.
    const rootMarker = `root opening ${crypto.randomUUID().slice(0, 8)}`;

    await sendInChat(page, rootMarker);
    await until(page, "the root turn's answer", `(document.querySelector('#chat')?.textContent ?? '').includes(${JSON.stringify(FALLBACK_ANSWER)})`);

    await startNewChat(page);
    await until(page, 'a second agent tab',
      `[...document.querySelectorAll('${CHATS} ${AGENT_TAB}')].length > 1`);
    await page.evaluate(ClickScripts.lastAgentTab);
    await until(page, 'an agent tab after Main, current', `${ACTIVE_TAB_INDEX} > 0`);
    // The actor's pane is live when ITS column holds an enabled composer: a pane
    // still connecting renders the notice and no composer at all.
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    await settled(page, `document.querySelectorAll('#chat *').length`);

    const actorPane = await paneHolds(page, rootMarker);

    const actorMarker = `stamp probe ${crypto.randomUUID().slice(0, 8)}`;
    const sentOn = await sendInChat(page, actorMarker);

    // The pane echoed the words inside `sendInChat`. The turn has then run its
    // course when the model's answer shows in this pane, or the marker is
    // rendered inside a card — the system-card attribute or the drained-events
    // list, never the composer's echo. One predicate for both, so no wait is left
    // dangling on a page that then closes.
    await until(page, "the agent turn's answer, or its words in a card",
      `[...document.querySelectorAll('#chat [data-system-event] *, #chat [data-drained-event] *')]`
      + `.some(el => (el.textContent ?? '').includes(${JSON.stringify(actorMarker)}))`
      + ` || (document.querySelector('#chat')?.textContent ?? '').includes(${JSON.stringify(FALLBACK_ANSWER)})`);

    await page.evaluate(ClickScripts.mainTab);
    await until(page, "Main's tab, current", `${ACTIVE_TAB_INDEX} === 0`);
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    await settled(page, `document.querySelectorAll('#chat *').length`);

    const rootPane = await paneHolds(page, actorMarker);
    const counts = counter.counts();

    await counter.stop();
    await page.close();

    return {
      rootMarkerInActorPane: actorPane.carriers,
      actorMarkerInRootPane: rootPane.carriers,
      actorCards: actorPane.cards,
      rootCards: rootPane.cards,
      signalCardFrames: counts.received['signal_card'] ?? 0,
      actorSocketFrames: counts.actorFrames,
      sentOn,
    };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

/** Press the welcome page's forward control: Next through its steps, then
 *  Finish setup. Answers which it pressed, or 'none' when neither is offered. */
/** Whether the setup offers a way forward: Next or Finish setup, drawn and pressable. */
const WELCOME_OFFERED = `[...document.querySelectorAll('button')]
  .some((b) => !b.disabled && b.getClientRects().length > 0 && ['Next', 'Finish setup'].includes((b.textContent ?? '').trim()))`;

// Finish's click is read in the page: whether the address left setup within the click's own task, and whether Home said
// the assistant was being set up before its chat opened.
const WELCOME_FORWARD = `(() => {
  const offered = [...document.querySelectorAll('button')].filter((b) => !b.disabled && b.getClientRects().length > 0);
  const finish = offered.find((b) => (b.textContent ?? '').trim() === 'Finish setup');
  if (finish !== undefined) {
    const seen = { home: false, arriving: false };
    window.__kinuFinish = seen;
    new MutationObserver(() => { if (document.querySelector('[data-assistant-arriving]') !== null) seen.arriving = true; })
      .observe(document.body, { childList: true, subtree: true });
    finish.click();
    seen.home = location.pathname !== '/welcome';
    return 'finish';
  }
  const next = offered.find((b) => (b.textContent ?? '').trim() === 'Next');
  if (next !== undefined) { next.click(); return 'next'; }
  return 'none';
})()`;

/**
 * Home as drawn at `/`: the Personal assistant's chat once the account has one, its bar in `focus` and its composer
 * live, else a new workspace's mission (HomePage).
 */
const HOME_DRAWN = `location.pathname === '/' && (document.querySelector('#workspace-mission') !== null
  || (document.querySelector('[data-workspace-bar][data-layout="focus"]') !== null && ${CHAT_COMPOSER_LIVE}))`;

export interface WelcomeVerdict {
  /** Whether the product first showed its setup. */
  readonly welcomed: boolean;
  /** Where the reader stood once Home was drawn. */
  readonly landedAt: string;
  /** Home is the Personal assistant's chat, which setup's default choice installs, rather than a new workspace's mission. */
  readonly assistantHome: boolean;
  /** Finish setup went Home within its click, before anything it starts had answered; null where setup was not shown. */
  readonly homeAtClick: boolean | null;
  /** Home said the assistant was being set up while its install ran; null where setup was not shown. */
  readonly arrivingSaid: boolean | null;
}

/**
 * Row: the product reaches its home page, through setup when the account has
 * not done it. Setup stands in front of every route until it is finished, so
 * this row runs first; an account that finished it long ago goes straight home.
 * Setup's choices are left as they open, so a new account's Home is its
 * Personal assistant's chat.
 */
export async function reachesHome(target: FlowTarget): Promise<WelcomeVerdict> {
  const page = await signedInPage(target.browser, target);

  try {
    await page.goto(`${target.origin}/`, { waitUntil: 'load' });
    await until(page, 'the home page or its setup', `location.pathname === '/welcome' || (${HOME_DRAWN})`);

    const welcomed = v.parse(v.boolean(), await page.evaluate(`location.pathname === '/welcome'`));

    for (let pressed = 'next'; welcomed && pressed === 'next'; await painted(page)) {
      // `/welcome` is the address before the page draws its setup: its steps' buttons come once it has.
      await until(page, 'the setup offering Next or Finish setup', WELCOME_OFFERED);
      pressed = v.parse(v.picklist(['next', 'finish', 'none']), await page.evaluate(WELCOME_FORWARD));

      if (pressed === 'none') throw new Error('the welcome page offers neither Next nor Finish setup');
    }

    await until(page, 'the home page', HOME_DRAWN);

    const landedAt = v.parse(v.string(), await page.evaluate('location.pathname'));
    const assistantHome = v.parse(v.boolean(), await page.evaluate(`document.querySelector('#workspace-mission') === null`));
    const finish = v.parse(v.nullable(v.object({ home: v.boolean(), arriving: v.boolean() })), await page.evaluate('window.__kinuFinish ?? null'));

    return { welcomed, landedAt, assistantHome, homeAtClick: finish?.home ?? null, arrivingSaid: finish?.arriving ?? null };
  } finally {
    await page.close();
  }
}

const ANSWERS = `[...document.querySelectorAll('#chat .prose-chat')]
  .filter((block) => block.getClientRects().length > 0)
  .map((block) => (block.textContent ?? '').trim())
  .filter((text) => text.length > 0)`;

const SHOWN_WARNINGS = `[...document.querySelectorAll('[data-notice="warning"]')]
  .map((notice) => (notice.textContent ?? '').trim()).filter((text) => text !== '').join(' | ')`;

/** The mission the first-answer row creates its workspace with: #21's own. */
const MISSION = 'hello';

export interface FirstAnswerVerdict {
  readonly workspace: string;
  /** Where the create landed the reader, as the address bar showed it. */
  readonly landedAt: string;
  /** The replies on screen once the workspace's first turn ended. */
  readonly answers: readonly string[];
  /** The inspector column's width once the turn had closed and the page had
   *  re-read what waits on the person. */
  readonly inspectorWidth: number;
  /** Whether the mission showed as a message the person sent: a turn they could walk back. */
  readonly missionSent: boolean;
}

/** A message the person sent carries the control that walks the conversation back to it. */
const SENT_MESSAGES = `[...document.querySelectorAll('#chat [data-revert-turn]')].map((control) => control.parentElement?.textContent ?? '')`;

/**
 * Row: a person creates a workspace from its mission's page and gets a first answer.
 *
 * Type a mission into the form every New workspace opens and press Create workspace; the page
 * must land in the new workspace, and its first turn, the one the mission
 * starts, must end with a reply on screen.
 */
export async function workspaceGetsFirstAnswer(target: FlowTarget): Promise<FirstAnswerVerdict> {
  const page = await signedInPage(target.browser, target);
  const ledger = await frameLedger(page);
  let workspace: string | null = null;

  try {
    await recordRenderTasks(page);
    // Where every New workspace goes: Home is the assistant's chat once the account has one.
    await page.goto(`${target.origin}/new`, { waitUntil: 'load' });
    await until(page, "the new workspace's mission field", `document.querySelector('#workspace-mission:not([disabled])') !== null`);

    // A home page asking to connect a model cannot create: say so rather than press.
    const warned = v.parse(v.string(), await page.evaluate(SHOWN_WARNINGS));

    if (warned !== '') throw new Error(`the home page shows a warning before any create: ${warned}`);

    const mission = await page.$('#workspace-mission');

    if (mission === null) throw new Error('the home page has no mission field');

    await mission.focus();
    await page.keyboard.sendCharacter(MISSION);

    const typed = v.parse(v.string(), await mission.evaluate((box) => (box instanceof HTMLTextAreaElement ? box.value : '')));

    if (typed !== MISSION) throw new Error(`the mission field holds ${JSON.stringify(typed)}, not the words typed into it`);
    ledger.restart();
    await page.evaluate(`(() => {
      const create = [...document.querySelectorAll('button[type="submit"]')]
        .find((b) => (b.textContent ?? '').trim() === 'Create workspace');
      if (create === undefined) throw new Error('no Create workspace control');
      create.click();
    })()`);
    await until(page, "the new workspace's page", `location.pathname.startsWith('/workspace/')`);

    const landedAt = v.parse(v.string(), await page.evaluate('location.pathname'));

    workspace = decodeURIComponent(landedAt.slice('/workspace/'.length).split('/')[0] ?? '');
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    // The workspace's own first turn opens on the product's words, not the
    // mission's, so the row waits for its reply, then for Send, which returns
    // once the turn's claim settles. The page may join after the turn has
    // closed, and then hears the settled claim as it connects.
    await until(page, "the mission's answer in the chat column", `${ANSWERS}.length > 0`);
    await until(page, "the mission's turn to close, Send offered", CHAT_IDLE);

    const answers = v.parse(v.array(v.string()), await page.evaluate(ANSWERS));

    // #21: a hello turn must not open an inspector. The initial snapshot and turn-triggered refreshes
    // supply its state; an idle page no longer polls listPendingActions.
    do {
      await waitOn(page, 'the workspace opening and its outstanding reads', settledAfter(page, ledger, 'getWorkspaceOpening'));
      await rendered(page);
    } while (!ledger.quiet());

    const inspectorWidth = v.parse(v.number(), await page.evaluate(INSPECTOR_WIDTH));
    const missionSent = v.parse(v.array(v.string()), await page.evaluate(SENT_MESSAGES)).some((text) => text.includes(MISSION));

    await ledger.stop();
    await page.close();

    return { workspace, landedAt, answers, inspectorWidth, missionSent };
  } finally {
    if (workspace !== null && workspace !== '') await removeFlowWorkspace(target, workspace);
  }
}

/** Press the inspector strip's tab named `name`; an absent tab throws. */
function stripTab(name: string): string {
  return `(() => {
    const tab = document.querySelector(${JSON.stringify(`#inspector button[aria-label="${name}"]`)});
    if (tab === null) throw new Error(${JSON.stringify(`no ${name} tab in the inspector strip`)});
    tab.click();
  })()`;
}

/**
 * The first size choice that restarts the computer: neither the account's default, which may be the size it runs at,
 * nor the size its control names (`current`). Picking the first unselected choice picked the explicit Small on an
 * account whose default was Small, and no restart came (staging rc20, 2026-10-19).
 */
function otherSize(current: string): string {
  return `[...document.querySelectorAll('[role="option"]')].find((option) => {
    const text = (option.textContent ?? '').trim();
    return !text.startsWith('Your default') && !text.startsWith(${JSON.stringify(`${current} ·`)});
  })`;
}

/** Marks {@link otherSize}'s choice for a pointer to press, and names it. */
function markOtherSize(current: string): string {
  return `(() => { const option = ${otherSize(current)}; option.setAttribute('data-flow-size', ''); return (option.textContent ?? '').trim(); })()`;
}

const MARKED_SIZE = '[role="option"][data-flow-size]';

/** Whether the inspector strip draws a tab named `name`. */
function stripHas(name: string): string {
  return `document.querySelector(${JSON.stringify(`#inspector button[aria-label="${name}"]`)}) !== null`;
}

/** The Files tab has listed its directory successfully: no loading row or visible listing failure. */
const FILES_SETTLED = `(() => {
  const list = document.querySelector('[data-files-list]');
  return list !== null && ${FILES_FAILURE} === null && !(list.textContent ?? '').includes('Loading…');
})()`;

/** The names the Files tab lists, as its rows show them. */
const FILES_LISTED = `[...document.querySelectorAll('[data-files-entry]')].map((row) => row.getAttribute('title') ?? '')`;

/** The workspace's own folder, from the Files tab's root, one row at a time. */
const HOME_FOLDER = ['home', 'main'] as const;

/** The Changes tab has read its change-set: its file tree is drawn. */
const CHANGES_SETTLED = `document.querySelector('#inspector [data-file-tree]') !== null`;

/** The changed paths the Changes tab lists, as its file rows name them. */
const CHANGED_PATHS = `[...document.querySelectorAll('#inspector [data-file-row]')].map((row) => row.getAttribute('data-file-row') ?? '')`;

export interface WrittenFileVerdict {
  readonly workspace: string;
  /** Every entry the Files tab listed once its listing settled. */
  readonly filesListed: readonly string[];
  /** The changed paths the Changes tab lists once it appears, the shell's write among them. */
  readonly changedPaths: readonly string[];
  /** The changed paths once the reader marked the change-set reviewed. */
  readonly afterReview: readonly string[];
}

/**
 * Row: a file the agent writes shows in the Files tab and in the Changes tab.
 *
 * One turn writes one file; the reader opens the inspector, reads the Files
 * tab's listing, and opens the Changes tab the write should have raised. The
 * tab appears once the surface's own read of the change-set has the write, so
 * the row waits for it: a single look failed whenever it came before that read
 * (2026-09-25).
 */
export async function writtenFileShowsInFilesAndChanges(target: FlowTarget): Promise<WrittenFileVerdict> {
  const workspace = await createFlowWorkspace(target, 'files-diffs');
  let filesLedger: FrameLedger | null = null;

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    await sendAndSettle(page, WRITE_FILE_ASK);
    filesLedger = await frameLedger(page);
    await openInspector(page);
    await page.evaluate(stripTab('Files'));
    await until(page, "the Files tab's listing", FILES_SETTLED);

    for (const folder of HOME_FOLDER) {
      const row = `[data-files-entry][title="${folder}"]`;

      await until(page, `the ${folder} folder in the listing`, `document.querySelector(${JSON.stringify(row)}) !== null`);
      await page.click(row);
      await until(page, `the ${folder} folder's listing`,
        `${FILES_SETTLED} && document.querySelector(${JSON.stringify(row)}) === null`);
    }

    const filesListed = v.parse(v.array(v.string()), await page.evaluate(FILES_LISTED));

    await until(page, 'the Changes tab the write raised', stripHas('Changes'));
    await page.evaluate(stripTab('Changes'));
    await until(page, "the Changes tab's change-set", CHANGES_SETTLED);
    await until(page, "the shell's write in the change-set", `${CHANGED_PATHS}.some((path) => path.endsWith(${JSON.stringify(FLOW_SHELL_PROBE)}))`);
    const changedPaths = v.parse(v.array(v.string()), await page.evaluate(CHANGED_PATHS));

    await page.click(`#inspector ${MARK_REVIEWED}`);
    await until(page, 'the reviewed change-set to empty', `${CHANGED_PATHS}.length === 0`);
    const afterReview = v.parse(v.array(v.string()), await page.evaluate(CHANGED_PATHS));

    await filesLedger.stop();
    filesLedger = null;
    await page.close();

    return { workspace, filesListed, changedPaths, afterReview };
  } finally {
    await filesLedger?.stop();
    await removeFlowWorkspace(target, workspace);
  }
}

/** The burst's files the Changes tab lists. */
/** A changed path names its folder as a segment: the pane lists them from the workspace root, `storm/f1.txt`, and a
 *  count of `/storm/` read 0 of 50 forever (staging, 2026-10-08). */
const STORM_LISTED = `${CHANGED_PATHS}.filter((path) => path.split('/').includes(${JSON.stringify(STORM_DIR)})).length`;

export interface ChangesStormVerdict {
  readonly workspace: string;
  /** How many of the burst's files each tab's Changes pane lists once it settles. */
  readonly listed: readonly number[];
  /** Each tab's change-set reads, and the frames that moved its change-set (`changes_moved`), during the burst. Not
   *  every read-moved frame: the turn's own (its claim, its agents, its owed work, its ledger) moved 8 to 11 reads per
   *  turn on staging, none of them the change-set's, and so read 10 and 11 against a bound meant for the burst
   *  (c6dc27da1 and 71d06f4a9, 2026-10-13; three traced runs: changes_moved once, getExecutorDiff 2 or 3 times). */
  readonly burstReads: readonly number[];
  readonly burstFrames: readonly number[];
  /** The first two tabs' change-set reads while the third opened its Files pane after the burst. */
  readonly idleReads: readonly number[];
}

/**
 * Three tabs hold one workspace's Changes pane open while one shell command writes a burst of files. Every tab lists
 * the whole burst once a person looks at it, having read the change-set a bounded number of times, not once per file;
 * and once the burst settles, the open panes read nothing more while another tab works. A tab behind another reads
 * its listing only when brought to the front: a cloned repository's listing was 17.5 MB (production, 2026-10-26).
 */
export async function changesStormStaysBounded(target: FlowTarget): Promise<ChangesStormVerdict> {
  const workspace = await createFlowWorkspace(target, 'changes-storm');

  try {
    const path = `/workspace/${encodeURIComponent(workspace)}`;
    const tabs = await Promise.all([0, 1, 2].map(async () => openWorkspacePage(target, path)));
    const [sender, , worker] = tabs;

    if (sender === undefined || worker === undefined) throw new Error('three tabs did not open');
    await sendAndSettle(sender, STORM_SEED_ASK);

    for (const page of tabs) {
      await page.bringToFront();
      await openInspector(page);
      await until(page, 'the Changes tab the seed raised', stripHas('Changes'));
      await page.evaluate(stripTab('Changes'));
      await until(page, "the Changes tab's change-set", CHANGES_SETTLED);
    }

    const counters = await Promise.all(tabs.map(async (page) => countRpc(page)));

    await sendAndSettle(sender, STORM_ASK);

    for (const page of tabs) {
      await page.bringToFront();
      await until(page, 'the whole burst in the change-set', `${STORM_LISTED} === ${String(STORM_FILES)}`);
    }

    const burst = counters.map((counter) => counter.counts());

    await worker.evaluate(stripTab('Files'));
    await until(worker, "the Files tab's listing", FILES_SETTLED);
    const after = counters.map((counter) => counter.counts());
    const reads = (counts: RpcCounts) => counts.sent.getExecutorDiff ?? 0;

    const listed = await Promise.all(tabs.map(async (page) => v.parse(v.number(), await page.evaluate(STORM_LISTED))));

    await Promise.all(counters.map(async (counter) => counter.stop()));
    await Promise.all(tabs.map(async (page) => page.close()));

    return {
      workspace, listed,
      burstReads: burst.map(reads),
      burstFrames: burst.map((counts) => counts.received[CHANGES_MOVED_EVENT] ?? 0),
      idleReads: after.slice(0, 2).map((counts, at) => reads(counts) - reads(burst[at] ?? counts)),
    };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface LiveMemoryVerdict {
  readonly workspace: string;
  /** What the watching tab's memory section said once the other tab's turn ended. */
  readonly shown: string;
  /** The watching tab's memory reads during that turn, and while the sending tab then worked. */
  readonly turnReads: number;
  readonly idleReads: number;
}

const MEMORY_SECTION = `document.querySelector('#inspector [data-section="memory"]')?.textContent ?? ''`;

/** The inspector's tools strip as it stands: the current tool, and the Agent button the page holds now. */
const TOOLS_NOW = `[...document.querySelectorAll('#inspector nav[aria-label="Workspace"] button[aria-current="true"]')].map((tool) => tool.getAttribute('aria-label'))`;

/**
 * One press on the Agent tab, as a person gives it, read back once it has rendered (two frames): whether the tab took
 * it, the tools current then, and whether the button pressed is still the strip's or was replaced by a redraw.
 */
const PRESS_AGENT = `(async () => {
  const tab = document.querySelector('#inspector button[aria-label="Agent"]');
  if (tab === null) throw new Error('no Agent tab in the inspector strip');
  tab.click();
  await new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(done); }); });
  const now = document.querySelector('#inspector button[aria-label="Agent"]');
  return { took: now?.getAttribute('aria-current') === 'true', current: ${TOOLS_NOW}, replaced: now !== tab };
})()`;

const PressSchema = v.object({ took: v.boolean(), current: v.array(v.nullable(v.string())), replaced: v.boolean() });

/**
 * The memory section on the Agent tab, failing at once, named, if the tab draws without it or stops being current.
 * Staging a907148d8 waited 366 s here in silence; on the same build a run later the section drew at once.
 */
const AGENT_MEMORY_SHOWN = `(() => {
  const current = ${TOOLS_NOW};
  if (!current.includes('Agent')) throw new Error('the Agent tab stopped being current; current: ' + (current.join(', ') || 'none'));
  const sections = [...document.querySelectorAll('#inspector [data-section]')].map((section) => section.getAttribute('data-section'));
  if (!sections.includes('agent-who')) return false;
  if (!sections.includes('memory')) throw new Error('the Agent tab drew without its memory section; it drew ' + (sections.join(', ') || 'no section'));
  return true;
})()`;

/** The Agent tab pressed once, as a person presses it: a press the strip drops fails here, named, and is not retried. */
async function openAgentTab(page: Page): Promise<void> {
  // A page behind another gets no frames, and the press is read back after two.
  await page.bringToFront();
  const press = v.parse(PressSchema, await page.evaluate(PRESS_AGENT));

  if (!press.took) {
    throw new Error(`the Agent tab did not take its press: current ${JSON.stringify(press.current)}, `
      + `${press.replaced ? 'the button pressed was replaced by a redraw' : 'the button pressed is still the strip\'s'}`);
  }
}

/**
 * One tab's turn saves a memory note while another holds the Agent tab open: the open pane shows the note without a
 * reload, from the write's own frame, and reads nothing more while the first tab works on.
 */
export async function openMemoryFollowsItsWriter(target: FlowTarget): Promise<LiveMemoryVerdict> {
  const workspace = await createFlowWorkspace(target, 'live-memory');

  try {
    const path = `/workspace/${encodeURIComponent(workspace)}`;
    const sender = await openWorkspacePage(target, path);
    const watcher = await openWorkspacePage(target, path);

    await openInspector(watcher);
    await openAgentTab(watcher);
    await until(watcher, "the Agent tab's memory section", AGENT_MEMORY_SHOWN);
    const counter = await countRpc(watcher);
    const reads = () => counter.counts().sent.getMemoryContent ?? 0;

    await sendAndSettle(sender, MEMORY_ASK);
    await until(watcher, 'the saved note in the open memory section', `(${MEMORY_SECTION}).includes(${JSON.stringify(FLOW_MEMORY_NOTE)})`);
    const turnReads = reads();

    await openInspector(sender);
    await sender.evaluate(stripTab('Files'));
    await until(sender, "the Files tab's listing", FILES_SETTLED);
    const idleReads = reads() - turnReads;
    const shown = v.parse(v.string(), await watcher.evaluate(MEMORY_SECTION));

    await counter.stop();
    await Promise.all([sender.close(), watcher.close()]);

    return { workspace, shown, turnReads, idleReads };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface SlatePreviewVerdict {
  readonly workspace: string;
  /** Whether the bar held a page under the slate's title once the turn ended. */
  readonly slateTab: boolean;
  /** The slate's preview frame's page text once its React page drew; null when no frame drew. */
  readonly frameText: string | null;
  /** The count the page showed after one Bump, answered by the slate's own method over its RPC; null when unread. */
  readonly bumped: string | null;
  /** Whether the page heard its host's context. */
  readonly hosted: boolean;
  /** Every page of the inspector's bar, by the name it shows: a slate's is its title, never its preview's port
   *  ("workspace :20000", 1008-f). */
  readonly pageTabs: readonly string[];
}

/**
 * Row: a slate the agent builds shows its running preview in its own tab.
 *
 * One turn builds a slate that serves a page and starts its preview; once the
 * page has re-listed the workspace's slates, the reader presses the slate's tab
 * and reads the page its frame loaded. The frame is a preview host of its own,
 * on the deployed zone after the publish and on `vite dev`'s zone before it
 * (packages/cf-backend/vite-preview-zone.ts).
 */
export async function slateShowsItsPreview(target: FlowTarget): Promise<SlatePreviewVerdict> {
  const workspace = await createFlowWorkspace(target, 'slate-preview');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);
    const ledger = await frameLedger(page);

    await sendAndSettle(page, SLATE_ASK);
    await settledAfter(page, ledger);
    await openInspector(page);

    const slateTab = v.parse(v.boolean(), await page.evaluate(`${PAGE_TABS}.includes(${JSON.stringify(FLOW_SLATE.title)})`));
    let frameText: string | null = null;
    let bumped: string | null = null;
    let hosted = false;

    if (slateTab) {
      await openInspectorPage(page, FLOW_SLATE.title);

      const frameSelector = `#inspector iframe[title="${FLOW_SLATE.id}"]`;

      await until(page, "the slate's preview frame", `document.querySelector(${JSON.stringify(frameSelector)}) !== null`);

      const frame = await (await page.$(frameSelector))?.contentFrame();

      if (frame !== null && frame !== undefined) {
        // The frame first holds its initial about:blank, which is already complete and empty.
        await waitOn(page, "the slate's preview to load", frame.waitForFunction('location.href !== "about:blank" && document.readyState === "complete"', { polling: 100 }));
        await waitOn(page, "the slate's React page to draw", frame.waitForFunction('document.querySelector("[data-count]") !== null', { polling: 100 }));
        frameText = v.parse(v.string(), await frame.evaluate('(document.body?.textContent ?? "").trim()'));
        await frame.click('button[type="submit"]');
        await waitOn(page, "the slate's answer to Bump", frame.waitForFunction('document.querySelector("[data-count]")?.textContent !== "0"', { polling: 100 }));
        bumped = v.parse(v.string(), await frame.evaluate('document.querySelector("[data-count]")?.textContent ?? ""'));
        hosted = v.parse(v.string(), await frame.evaluate('document.querySelector("[data-host]")?.textContent ?? ""')) === 'hosted';
      }
    }

    const pageTabs = v.parse(v.array(v.string()), await page.evaluate(PAGE_TABS));

    await ledger.stop();
    await page.close();

    return { workspace, slateTab, frameText, bumped, hosted, pageTabs };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface ClaudeCodePageVerdict {
  /** Where the sign-in it starts sends the browser back. */
  readonly redirect: string | null;
  /** What the account said of a code Anthropic refused. */
  readonly refusal: string;
}

/**
 * Row: Claude's web sign-in returns through Anthropic's code page, and the deployment's own Worker exchanges what is
 * pasted with Anthropic (2026-10-23). No person signs in: a code made up for the row is pasted, and Anthropic refusing
 * the code, not the client or the address it returns to, proves the exchange reached it as sent, from Worker egress.
 */
export async function claudeCodePageExchanges(target: FlowTarget): Promise<ClaudeCodePageVerdict> {
  const headers = { ...webHeaders(target.identity), 'content-type': 'application/json' };
  const started = await fetch(`${target.origin}/api/user/claude/start`, { method: 'POST', headers });
  const authorize = new URL(v.parse(v.object({ url: v.string() }), await started.json()).url);
  const state = authorize.searchParams.get('state') ?? '';

  const finished = await fetch(`${target.origin}/api/user/claude/finish`, {
    method: 'POST', headers, body: JSON.stringify({ code: `kinu-flow-not-a-code#${state}` }),
  });

  const answer = v.parse(v.object({ connected: v.boolean(), error: v.optional(v.string()) }), await finished.json());

  return { redirect: authorize.searchParams.get('redirect_uri'), refusal: answer.error ?? '' };
}

/** A picture as a page drew it: the address it loaded and its mean luminance, 0 to 1. */
const DrawnPictureSchema = v.object({ src: v.string(), luminance: v.number() });

export interface SlatePicturesVerdict {
  /** The digest of the camera's picture of the slate, as the owner's slates list it once it took one. */
  readonly digest: string;
  /** What the Drive's tile of the slate drew in a light page, and in a dark one. */
  readonly light: v.InferOutput<typeof DrawnPictureSchema>;
  readonly dark: v.InferOutput<typeof DrawnPictureSchema>;
}

/** The digest of `workspace`'s mode slate's picture, read from the owner's slates; null until the camera took one. */
const modeSlatePicture = (workspace: string) => `fetch('/api/shared').then((answer) => answer.json()).then((library) => library.slates
  .find((slate) => slate.workspace === ${JSON.stringify(workspace)} && slate.id === ${JSON.stringify(MODE_SLATE.id)})?.picture ?? null)`;

/** The drawn `img` at `selector`, scaled onto a canvas and averaged: same-origin, so its pixels are the page's to read. */
const drawnPicture = (selector: string) => `(() => {
  const image = document.querySelector(${JSON.stringify(selector)});
  const canvas = Object.assign(document.createElement('canvas'), { width: 64, height: 40 });
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0, 64, 40);
  const pixels = context.getImageData(0, 0, 64, 40).data;
  let sum = 0;
  for (let at = 0; at < pixels.length; at += 4) sum += 0.2126 * pixels[at] + 0.7152 * pixels[at + 1] + 0.0722 * pixels[at + 2];
  return { src: image.getAttribute('src') ?? '', luminance: sum / (pixels.length / 4) / 255 };
})()`;

/** The slate's preview, opened in the inspector and drawn once: the camera shoots a slate a while after it last drew. */
async function modeSlateDrawn(page: Page): Promise<void> {
  const frameSelector = `#inspector iframe[title="${MODE_SLATE.id}"]`;

  await openInspector(page);
  await openInspectorPage(page, MODE_SLATE.title);
  await until(page, "the slate's preview frame", `document.querySelector(${JSON.stringify(frameSelector)}) !== null`);

  const frame = await (await page.$(frameSelector))?.contentFrame();

  if (frame === null || frame === undefined) throw new Error("the slate's preview frame has no document");

  await waitOn(page, "the slate's page to draw", frame.waitForFunction('document.querySelector("[data-modes]") !== null', { polling: 100 }));
}

/** The Drive's tile of `workspace`'s mode slate, in a page of `mode`: the picture it drew. */
async function modeSlateTile(target: FlowTarget, workspace: string, mode: 'light' | 'dark'): Promise<v.InferOutput<typeof DrawnPictureSchema>> {
  const page = await signedInPage(target.browser, target);
  const tile = `[data-drive-workspace=${JSON.stringify(workspace)}][data-drive-slate=${JSON.stringify(MODE_SLATE.id)}] img[data-slate-picture]`;

  try {
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: mode }]);
    await page.goto(`${target.origin}${APP_ROUTES.slates}`, { waitUntil: 'load' });
    await until(page, `the slate's tile, drawn ${mode}`, `document.querySelector(${JSON.stringify(tile)})?.complete === true`);

    return v.parse(DrawnPictureSchema, await page.evaluate(drawnPicture(tile)));
  } finally {
    await page.close();
  }
}

/**
 * Row: a slate's picture follows the reader's light or dark (N6). One turn builds a slate whose page draws a dark of its
 * own and starts its preview; once the reader has opened it, the camera shoots it in both modes. The Drive's tile of it
 * then draws the light picture in a light page and the dark one in a dark page.
 */
export async function slatePicturesFollowMode(target: FlowTarget): Promise<SlatePicturesVerdict> {
  const workspace = await createFlowWorkspace(target, 'slate-pictures');

  try {
    const page = await openWorkspacePage(target, `/workspace/${encodeURIComponent(workspace)}`);

    try {
      await sendAndSettle(page, MODE_SLATE_ASK);
      await modeSlateDrawn(page);
    } finally {
      await page.close();
    }

    const reader = await signedInPage(target.browser, target);
    let digest: string;

    try {
      await reader.goto(`${target.origin}${APP_ROUTES.slates}`, { waitUntil: 'load' });
      digest = await named("the camera's picture of the slate", async () => v.parse(v.string(),
        await (await reader.waitForFunction(modeSlatePicture(workspace), { polling: 5_000 })).jsonValue()));
    } finally {
      await reader.close();
    }

    return { digest, light: await modeSlateTile(target, workspace, 'light'), dark: await modeSlateTile(target, workspace, 'dark') };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

const DRIVE_LISTED = `[...document.querySelectorAll('[data-drive-entry]')].map((row) => row.getAttribute('data-drive-entry') ?? '')`;

/** Counts, on `window`, every listing of the Drive's root the page's own fetch
 *  has had answered, body and all (or ended short of it); installed before each
 *  document's scripts run. The root also asks for /skills, to know whether to
 *  show that folder, and that answer is not the listing a step causes. A count
 *  at the headers is a count of nothing yet: from the edge the listing itself
 *  came 50 ms behind them (2026-09-23), and a snapshot two frames after the
 *  headers read the Drive one step late. */
const COUNT_DRIVE_LISTINGS = `(() => {
  window.__driveListings = 0;
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const response = await real(input, init);
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, location.href);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (method === 'GET' && url.pathname === '/api/drive' && url.searchParams.get('path') === '/') {
      const settled = () => { window.__driveListings += 1; };
      response.clone().arrayBuffer().then(settled, settled);
    }
    return response;
  };
})()`;

/** Run `act`, then resolve once the Drive listing it causes has been answered
 *  and painted: every change the page makes ends in a fresh listing. A step that
 *  loads a new document starts that document's count at zero. */
async function relisted(page: Page, act: () => Promise<void>, loadsDocument = false): Promise<readonly string[]> {
  const before = loadsDocument ? 0 : v.parse(v.number(), await page.evaluate('window.__driveListings'));

  await act();
  await until(page, 'the Drive listing the step causes', `(window.__driveListings ?? 0) > ${String(before)}`);
  await painted(page);

  return v.parse(v.array(v.string()), await page.evaluate(DRIVE_LISTED));
}

/** The Drive place a person's files are in, chosen where it is drawn: the column, or below `lg` the switch. */
const MY_STUFF_PLACE = `[...document.querySelectorAll('${drivePlace('mine')}, [data-drive-tab="mine"]')].find((place) => place.getClientRects().length > 0)`;

/**
 * Opens My stuff, where New is: a first visit to the Drive lands there unless My stuff holds nothing, as the approved
 * design does (owner, 2026-10-19). Below `lg` the switch names it; from `lg` the column does.
 */
async function openMyStuff(page: Page): Promise<void> {
  await until(page, 'My stuff or its place', `document.querySelector('${DRIVE_NEW}') !== null || ${MY_STUFF_PLACE} !== undefined`);

  // Pressed, My stuff opens as its own page and lists its root. Every later step is timed by the listing it causes, so
  // the press waits for its own: left in flight, it was the next step's, and each step after read the one before.
  if (await page.evaluate(`document.querySelector('${DRIVE_NEW}') === null`) === true) {
    await relisted(page, async () => { await page.evaluate(`${MY_STUFF_PLACE}?.click()`); });
  }

  await until(page, "My stuff's New", `document.querySelector('${DRIVE_NEW}') !== null`);
}

/** Name a Drive entry through the page's name dialog: the field opens with
 *  its current value selected, so typing replaces it. */
async function nameInDialog(page: Page, name: string): Promise<void> {
  await until(page, 'the name dialog', `document.querySelector('#drive-name') !== null`);
  await page.focus('#drive-name');
  await page.keyboard.type(name);
  await page.click(DRIVE_DIALOG_COMMIT);
}

export interface DriveVerdict {
  readonly folder: string;
  readonly renamed: string;
  readonly file: string;
  /** The Drive's entries once the folder was made and the file uploaded. */
  readonly afterCreate: readonly string[];
  /** A second file, dropped on the Drive's list as a person drags one in (MA-020). */
  readonly dropped: string;
  /** The entries once the dropped file landed. */
  readonly afterDrop: readonly string[];
  /** What the Drive holds under the dropped file's name, read back through its own route. */
  readonly droppedText: string;
  /** The entries after the folder's rename and a reload. */
  readonly afterRename: readonly string[];
  /** The entries once both were deleted through their rows' own controls. */
  readonly afterDelete: readonly string[];
}

/**
 * Row: what a person does in the Drive page is kept.
 *
 * Make a folder through New and upload a file through its picker, drop a second
 * file on the list as a person drags one in, rename the folder, reload, then
 * delete each through its tile's own menu. The Drive is the account's, not a
 * workspace's, so the entries carry names no other run shares and are removed
 * through the Drive's own route if the row stops early.
 */
/** What the dropped file holds: read back, it shows the drop's bytes arrived, not only its name. */
export const DROPPED_TEXT = 'dropped on the Drive by the browser flow\n';

export async function driveKeepsWhatIsDone(target: FlowTarget): Promise<DriveVerdict> {
  const folder = evalWorkspaceName('browser-drive');
  const renamed = `${folder}-renamed`;
  const file = `${folder}.txt`;
  const dropped = `${folder}-dropped.txt`;
  const upload = join(scratchDir('drive-upload'), file);
  const page = await signedInPage(target.browser, target);

  writeFileSync(upload, 'browser flow upload\n');

  try {
    await page.evaluateOnNewDocument(COUNT_DRIVE_LISTINGS);
    await relisted(page, async () => { await page.goto(`${target.origin}/drive`, { waitUntil: 'load' }); }, true);
    await openMyStuff(page);
    await relisted(page, async () => {
      await pressMenu(page, DRIVE_NEW, '[data-drive-new-folder]');
      await nameInDialog(page, folder);
    });

    const picker = await page.$('input[data-drive-files-input]');

    if (picker === null) throw new Error('the Drive page has no file picker');

    const afterCreate = await relisted(page, () => picker.uploadFile(upload));

    // A drag from the desktop arrives as a drop whose DataTransfer carries the file: the same event a person's makes.
    const afterDrop = await relisted(page, async () => {
      await page.evaluate(`(() => {
        const list = document.querySelector('[data-drive-list]');
        if (list === null) throw new Error('the Drive page has no list to drop on');
        const files = new DataTransfer();
        files.items.add(new File([${JSON.stringify(DROPPED_TEXT)}], ${JSON.stringify(dropped)}, { type: 'text/plain' }));
        for (const type of ['dragenter', 'dragover', 'drop']) list.dispatchEvent(new DragEvent(type, { dataTransfer: files, bubbles: true, cancelable: true }));
      })()`);
    });

    const read = await fetch(`${target.origin}/api/drive/files?path=${encodeURIComponent(`/${dropped}`)}`, { headers: webHeaders(target.identity) });
    const droppedText = read.ok ? await read.text() : `(the Drive answered ${String(read.status)})`;

    await relisted(page, async () => {
      await pressRowMenu(page, `[data-drive-entry="${folder}"]`, '[data-drive-rename]');
      await nameInDialog(page, renamed);
    });

    await relisted(page, async () => { await page.reload({ waitUntil: 'load' }); }, true);
    await openMyStuff(page);
    await painted(page);

    const afterRename = v.parse(v.array(v.string()), await page.evaluate(DRIVE_LISTED));

    // Deleted through the page only where the page lists it; a missed rename is
    // the verdict's finding, and the `finally` below removes what is left.
    for (const entry of [renamed, file, dropped].filter((listed) => afterRename.includes(listed))) {
      await relisted(page, async () => {
        await pressRowMenu(page, `[data-drive-entry="${entry}"]`, '[data-drive-delete]');
        await until(page, 'the delete confirmation', `document.querySelector('[data-drive-delete-confirm]') !== null`);
        await page.click('[data-drive-delete-confirm]');
      });
    }

    const afterDelete = v.parse(v.array(v.string()), await page.evaluate(DRIVE_LISTED));

    return { folder, renamed, file, afterCreate, dropped, afterDrop, droppedText, afterRename, afterDelete };
  } finally {
    await page.close();

    for (const entry of [folder, renamed, file, dropped]) {
      const left = await fetch(`${target.origin}/api/drive?path=${encodeURIComponent(`/${entry}`)}`, {
        method: 'DELETE',
        headers: webHeaders(target.identity),
      });

      // 404 is the row's own Delete having done its work.
      if (!left.ok && left.status !== 404) {
        console.warn(`product-flows: removing Drive entry ${entry} answered ${String(left.status)}`);
      }
    }
  }
}

/** The Drive's sections as drawn, each with the tiles in it. */
const DRIVE_SECTIONS = `[...document.querySelectorAll('[data-drive-section]')].map((section) => ({
  title: section.getAttribute('data-drive-section') ?? '',
  tiles: section.querySelectorAll('[data-drive-tile-name]').length,
}))`;

/** The Drive has drawn what it holds: its sections, or its empty state. */
const DRIVE_DRAWN = `document.querySelector('[data-drive-section], [data-drive-empty]') !== null`;

/** My stuff's root is the place shown, from its column row or its switch, and its listing has answered. */
const MINE_DRAWN = `location.pathname === '/drive'
  && document.querySelector('${drivePlace('mine')}[aria-current="page"], [data-drive-tab="mine"][aria-current="page"]') !== null
  && ${DRIVE_DRAWN}`;

/** My stuff's root lists something of the account's own: a file, or a folder besides the Skills folder every account has. */
const MINE_HOLDS = `[...document.querySelectorAll('[data-drive-entry]')].some((entry) =>
  entry.getAttribute('data-drive-kind') === 'file' || entry.getAttribute('data-drive-entry') !== ${JSON.stringify(DRIVE_SKILLS_DIR.slice(1))})`;

export interface DriveOpensVerdict {
  /**
   * Where `/drive` landed. Files first (owner, 2026-10-19): My stuff, unless the account owns nothing there; then
   * Slates when there is one, else Shared when anything is, else My stuff.
   */
  readonly landedAt: string;
  /** My stuff, opened from its own place after the landing is read, lists something of the account's own. */
  readonly mineHolds: boolean;
  /** The places the Drive offers, by id (`mine`, `slates`, `shared`), as its column or its switch draws them. */
  readonly places: readonly string[];
  readonly sections: readonly { readonly title: string; readonly tiles: number }[];
  readonly empty: boolean;
  /** The sidebar's Drive row is marked as the current page. */
  readonly sidebarLit: boolean;
}

/**
 * Row: the Drive opens and draws nothing empty.
 *
 * Opens `/drive` and reads what it drew: every section it shows holds at least
 * one tile, and a Drive with nothing to show draws its empty state instead.
 * Then it opens My stuff from its own place, unless it landed there, and reads
 * whether it holds anything, which is what the landing turns on.
 */
export async function driveOpens(target: FlowTarget): Promise<DriveOpensVerdict> {
  const page = await signedInPage(target.browser, target);

  try {
    await page.goto(`${target.origin}/drive`, { waitUntil: 'load' });
    await until(page, 'the Drive to draw what it holds', DRIVE_DRAWN);
    await painted(page);

    const sections = v.parse(v.array(v.object({ title: v.string(), tiles: v.number() })), await page.evaluate(DRIVE_SECTIONS));
    const empty = v.parse(v.boolean(), await page.evaluate(`document.querySelector('[data-drive-empty]') !== null`));

    const sidebarLit = v.parse(v.boolean(), await page.evaluate(
      `[...document.querySelectorAll('a[aria-current="page"]')].some((link) => (link.textContent ?? '').trim() === 'Drive')`,
    ));

    const places = v.parse(v.array(v.string()), await page.evaluate(
      `[...new Set([...document.querySelectorAll('${DRIVE_PLACE}, [data-drive-tab]')].map((place) => place.getAttribute('data-drive-place') ?? place.getAttribute('data-drive-tab') ?? ''))]`,
    ));

    const landedAt = new URL(page.url()).pathname;

    if (landedAt !== '/drive') {
      await page.evaluate(`${MY_STUFF_PLACE}?.click()`);
      await until(page, 'My stuff to draw what it holds', MINE_DRAWN);
    }

    const mineHolds = v.parse(v.boolean(), await page.evaluate(MINE_HOLDS));

    return { landedAt, mineHolds, places, sections, empty, sidebarLit };
  } finally {
    await page.close();
  }
}

/** The slate the Drive's slate rows write into a workspace of their own: one
 *  page that calls nothing of its owner's, so opening and sharing it spend no model turn. */
export const DRIVE_SLATE = { id: 'drive-flow', title: 'Drive flow probe' } as const;

/** Write one file into a workspace through the route the Files tab uploads with. */
async function writeWorkspaceFile(target: FlowTarget, workspace: string, path: string, text: string): Promise<void> {
  const query = new URLSearchParams({ executor: 'workspace', path });

  const response = await fetch(`${target.origin}/api/workspaces/${encodeURIComponent(workspace)}/files?${query.toString()}`, {
    method: 'PUT',
    headers: { ...webHeaders(target.identity), 'content-type': 'application/octet-stream' },
    body: text,
  });

  if (!response.ok) throw new Error(`writing ${path} answered ${String(response.status)}: ${(await response.text()).slice(0, 300)}`);
}

async function workspaceWithSlate(target: FlowTarget, subject: string): Promise<string> {
  const workspace = await createFlowWorkspace(target, subject);
  const root = `${SLATES_ROOT}/${DRIVE_SLATE.id}`;

  await writeWorkspaceFile(target, workspace, `${root}/package.json`, JSON.stringify({
    name: DRIVE_SLATE.id, main: 'server.ts', slate: { title: DRIVE_SLATE.title },
  }));
  await writeWorkspaceFile(target, workspace, `${root}/server.ts`, 'export default { fetch: () => new Response("drive flow") };\n');

  return workspace;
}

/** The slate's tile in the Drive's Slates, found by the slate and the workspace it lives in. */
function slateTile(workspace: string): string {
  return `[data-drive-slate="${DRIVE_SLATE.id}"][data-drive-workspace="${workspace}"]`;
}

async function driveWithSlate(target: FlowTarget, workspace: string): Promise<Page> {
  const page = await signedInPage(target.browser, target);

  // Slates is its own place; a first visit to the Drive lands on My stuff when it holds anything.
  await page.goto(`${target.origin}/slates`, { waitUntil: 'load' });
  await until(page, 'the slate\'s tile in Slates', `document.querySelector(${JSON.stringify(slateTile(workspace))}) !== null`);
  await painted(page);

  return page;
}

export interface SlateOpensVerdict {
  readonly workspace: string;
  /** The name the slate's tile draws. */
  readonly tileName: string;
  /** Where pressing the tile went. */
  readonly landedAt: string;
  /** The workspace strip's current tab is the slate's. */
  readonly slateTabCurrent: boolean;
}

/**
 * Row: a slate opens from the Drive's Slates into its workspace, on its own tab.
 *
 * A workspace gets a slate through the Files route; the Drive's tile for it is
 * pressed, and the workspace page it opens must have made the slate's tab the
 * current one. The preview frame is not read: `vite dev` serves no slate.
 */
export async function slateOpensFromSlates(target: FlowTarget): Promise<SlateOpensVerdict> {
  const workspace = await workspaceWithSlate(target, 'drive-open');

  try {
    const page = await driveWithSlate(target, workspace);
    const tileName = await page.$eval(`${slateTile(workspace)} [data-drive-tile-name]`, (element) => (element.textContent ?? '').trim());

    await page.click(`${slateTile(workspace)} a`);
    await until(page, 'the workspace page', CHAT_COMPOSER_LIVE);
    await openInspector(page);

    const current = `#inspector button[aria-label="${DRIVE_SLATE.title}"][aria-current="true"]`;
    await until(page, 'the slate\'s tab', stripHas(DRIVE_SLATE.title));
    const slateTabCurrent = v.parse(v.boolean(), await page.evaluate(`document.querySelector(${JSON.stringify(current)}) !== null`));
    const url = new URL(page.url());

    await page.close();

    return { workspace, tileName, landedAt: `${url.pathname}${url.search}`, slateTabCurrent };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

/** The titles of the shares a Drive section draws. */
function sharesIn(section: string): string {
  return `[...document.querySelectorAll('[data-drive-section="${section}"] [data-drive-share] [data-drive-tile-name]')]
    .map((name) => (name.textContent ?? '').trim())`;
}

export interface SlateShareVerdict {
  readonly workspace: string;
  /** Whether the dialog drew a Reach row for a slate that reaches nothing. */
  readonly reachRow: boolean;
  /** The link the dialog gave once shared; null when it gave none. */
  readonly link: string | null;
  /** What pressing the link's copy control put on the clipboard. */
  readonly copied: string | null;
  /** Shared by you, once shared. */
  readonly sharedByYou: readonly string[];
  /** Shared by you after Stop sharing; the tab is gone when nothing else is shared. */
  readonly afterStop: readonly string[];
}

/**
 * Row: a slate that calls nothing of its owner's shares from its tile, and stops.
 *
 * Share… on the slate's tile opens the dialog #25 asked to be short: with
 * nothing to reach there is no Reach row and no spend limit. The row shares it
 * with anyone who has the link, finds it under Shared by you, and stops it
 * there. A share the row did not stop is revoked through the route.
 */
export async function slateSharesReachingNothing(target: FlowTarget): Promise<SlateShareVerdict> {
  const workspace = await workspaceWithSlate(target, 'drive-share');
  let share: string | null = null;
  let stopped = false;

  try {
    const page = await driveWithSlate(target, workspace);

    await openSlateShareDialog(page, slateTile(workspace));

    const reachRow = v.parse(v.boolean(), await page.evaluate(`document.querySelector('[data-share-reach]') !== null`));

    const link = await submitPublicSlateShare(page);
    let copied: string | null = null;

    if (link !== null) {
      // Chrome's writeText asks for the sanitized-write grant, not clipboard-write (measured on Chrome 151).
      await page.browserContext().overridePermissions(target.origin, ['clipboard-read', 'clipboard-sanitized-write']);
      await page.bringToFront();
      copied = v.parse(v.string(), await waitOn(page, 'the share link on the clipboard', page.evaluate(`(async () => {
        await navigator.clipboard.writeText('');
        document.querySelector('[role="dialog"] a[href]').parentElement.querySelector('button').click();
        for (;;) {
          const held = await navigator.clipboard.readText();
          if (held !== '') return held;
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
      })()`)));
    }

    await page.evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find((button) => (button.textContent ?? '').trim() === 'Done')?.click()`);
    // At the desktop width the Drive's places are its column's.
    await until(page, 'the Shared place', `document.querySelector('${drivePlace('shared')}') !== null`);
    await page.click(drivePlace('shared'));

    const mine = `[data-drive-section="Shared by you"] [data-drive-share-kind="live"]`;
    await until(page, 'the share under Shared by you', `document.querySelector(${JSON.stringify(mine)}) !== null`);
    const sharedByYou = v.parse(v.array(v.string()), await page.evaluate(sharesIn('Shared by you')));

    share = await page.$eval(mine, (element) => element.getAttribute('data-drive-share'));
    const tile = `[data-drive-share="${share ?? ''}"]`;

    await pressRowMenu(page, tile, '[data-drive-stop-sharing]');
    await until(page, 'the stop confirmation', `document.querySelector('[data-drive-stop-confirm]') !== null`);
    await page.click('[data-drive-stop-confirm]');
    await until(page, 'the share to leave the Drive', `document.querySelector(${JSON.stringify(tile)}) === null`);
    stopped = true;
    await painted(page);

    const afterStop = v.parse(v.array(v.string()), await page.evaluate(sharesIn('Shared by you')));

    await page.close();

    return { workspace, reachRow, link, copied, sharedByYou, afterStop };
  } finally {
    if (share !== null && !stopped) {
      const left = await fetch(`${target.origin}/api/shared/revoke`, {
        method: 'POST',
        headers: { ...webHeaders(target.identity), 'content-type': 'application/json' },
        body: JSON.stringify({ workspace, share }),
      });

      if (!left.ok) console.warn(`product-flows: revoking ${share} answered ${String(left.status)}`);
    }

    await removeFlowWorkspace(target, workspace);
  }
}

export interface DesktopResizeVerdict {
  readonly workspace: string;
  /** The size the computer ran at, and the one the reader chose. */
  readonly from: string;
  readonly to: string;
  /** Seconds from the choice until the desktop drew again: its session up and its panel at the foot. */
  readonly backAfterS: number;
}

/** The computer's desktop as its client draws it: a session up over no Kinu veil, and the panel at the screen's foot,
 *  read off the client's canvas in its same-origin frame. */
const desktopDrawn = (theme: ThemeName): string => `(() => {
  const screen = document.querySelector('#inspector [data-desktop-frame]');
  const doc = screen?.querySelector('iframe')?.contentDocument;
  if (!doc || screen.querySelector('[role="status"]') !== null) return false;
  const canvas = [...doc.querySelectorAll('canvas')].filter((c) => c.getBoundingClientRect().width > 0)
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (canvas === undefined || canvas.width < 640) return false;
  const foot = canvas.getContext('2d')?.getImageData(canvas.width / 2, canvas.height * ${String(1 - DESKTOP_PANEL_HEIGHT / 2 / DESKTOP_SIZE.height)}, 1, 1).data;
  const panel = ${JSON.stringify([1, 3, 5].map((at) => Number.parseInt(desktopColours(theme).panel.slice(at, at + 2), 16)))};
  return foot !== undefined && panel.every((value, channel) => Math.abs(foot[channel] - value) <= 12);
})()`;

/** What the target's account wears, as its computer's desktop does. */
async function wornTheme(target: FlowTarget): Promise<ThemeName> {
  const answer = await fetch(`${target.origin}/api/user/theme`, { headers: webHeaders(target.identity) });

  if (!answer.ok) throw new Error(`reading the account's theme answered ${String(answer.status)}`);

  return v.parse(WornThemeSchema, await answer.json()).theme;
}

/**
 * Row: a computer resized while its desktop is open shows a working desktop again.
 *
 * The reader opens the computer's desktop, waits for its panel, and picks another size on the computer's own control.
 * The resize restarts the computer, which ends the desktop's session; on 71d06f4a9 the client then sat on its own blue
 * splash with nothing on it until the page was reloaded (staging, 2026-10-13).
 */
export async function computerDesktopSurvivesAResize(target: FlowTarget): Promise<DesktopResizeVerdict> {
  const [workspace, theme] = await Promise.all([createFlowWorkspace(target, 'desktop-resize'), wornTheme(target)]);

  try {
    const page = await openWorkspacePage(target, `/workspace/${workspace}`);

    await openInspector(page);
    await page.evaluate(stripTab('Environment'));
    const computer = executorLabel('computer');

    await until(page, 'the computer in the Environment panel', `[...document.querySelectorAll('#inspector button')].some((b) => (b.textContent ?? '').trim() === ${JSON.stringify(computer)})`);
    await page.evaluate(`[...document.querySelectorAll('#inspector button')].find((b) => (b.textContent ?? '').trim() === ${JSON.stringify(computer)}).click()`);
    const desktopTab = `[...document.querySelectorAll('#inspector [role="tab"]')].find((tab) => (tab.textContent ?? '').trim() === 'Desktop')`;

    await until(page, "the computer's Desktop tab", `${desktopTab} !== undefined`);
    await page.evaluate(`${desktopTab}.click()`);
    await until(page, "the computer's desktop", desktopDrawn(theme));

    const size = await page.waitForSelector(`#inspector [aria-label="${computer} size"]`);

    if (size === null) throw new Error(`no ${computer} size control`);
    const from = v.parse(v.string(), await size.evaluate((element) => (element.textContent ?? '').trim()));

    await size.click();
    await until(page, 'the size choices', `${otherSize(from)} !== undefined`);

    // A pointer's press, as a person picks: the list selects on the pointer's release, not on a scripted click.
    const to = v.parse(v.string(), await page.evaluate(markOtherSize(from)));

    await page.click(MARKED_SIZE);
    const chosen = performance.now();

    // The restart ends the session: the desktop stops drawing before it can be drawn again.
    await until(page, 'the restart to end the desktop\'s session', `!(${desktopDrawn(theme)})`);
    await until(page, "the resized computer's desktop", desktopDrawn(theme));

    const backAfterS = Math.round((performance.now() - chosen) / 100) / 10;

    await page.close();

    return { workspace, from, to, backAfterS };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface DesktopSwitchVerdict {
  readonly workspace: string;
  /** Milliseconds from choosing the terminal until it showed its prompt, and from choosing the desktop until it drew. */
  readonly terminalAfterMs: number;
  readonly desktopAfterMs: number;
  /** Whether the desktop came back in the client it was left in, and the terminal in its own: nothing reopened. */
  readonly keptDesktop: boolean;
  readonly keptTerminal: boolean;
  /** Expanded: the share of the workspace area the desktop spans on the axis it fills (its shape letterboxes the other),
   *  the sidebar folded, and the client stayed. */
  readonly expandedFill: number | null;
  readonly expandedRailFolded: boolean;
  readonly keptExpanded: boolean;
  /** Back from expanded: the desktop in the column again, in the client it was left in. */
  readonly keptReturned: boolean;
}

/**
 * The terminal a person sees in the inspector: the one shown, of every one the column keeps open (D99). The first in
 * the document is the oldest kept out of sight: staging fcc2e05d6's computer-sessions row read it for a new session's.
 */
const SHOWN_TERMINAL = `[...document.querySelectorAll('#inspector .xterm-rows')].find((rows) => rows.checkVisibility({ visibilityProperty: true }))`;

/** The shown terminal's screen, where a person clicks to type. */
const SHOWN_SCREEN = `${SHOWN_TERMINAL}?.closest('.xterm')?.querySelector('.xterm-screen')`;

/** Clicks the shown terminal's screen as a person does, so what is typed next reaches that terminal. */
async function clickShownTerminal(page: Page): Promise<void> {
  const middle = v.parse(v.nullable(v.object({ x: v.number(), y: v.number() })), await page.evaluate(`(() => {
    const box = ${SHOWN_SCREEN}?.getBoundingClientRect();
    return box === undefined ? null : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  })()`));

  if (middle === null) throw new Error('no terminal shown to type into');
  await page.mouse.click(middle.x, middle.y);
}

/** The desktop's client document, marked so a reopened one is told apart from the one left. */
const DESKTOP_WINDOW = `document.querySelector('#inspector [data-desktop-frame] iframe')?.contentWindow`;

/**
 * Row: a computer's terminal and desktop switch without reopening either, and its desktop expands in place.
 *
 * Production 71d06f4a9 and f9c17ac7b (the owner, 2026-10-14): each switch between Terminal and Desktop showed a loading
 * state, because the column dropped what it did not show and opened it again; and the desktop's full screen opened a
 * new tab drawing a thin strip. The reader opens the desktop, the terminal, the desktop again, then expands it and
 * comes back, and the row reads whether each came back in the client it was left in, and how long each switch took.
 */
export async function computerSwitchKeepsItsScreens(target: FlowTarget): Promise<DesktopSwitchVerdict> {
  const [workspace, theme] = await Promise.all([createFlowWorkspace(target, 'desktop-switch'), wornTheme(target)]);

  try {
    const page = await openWorkspacePage(target, `/workspace/${workspace}`);

    await openInspector(page);
    await page.evaluate(stripTab('Environment'));
    const computer = executorLabel('computer');

    await until(page, 'the computer in the Environment panel', `[...document.querySelectorAll('#inspector button')].some((b) => (b.textContent ?? '').trim() === ${JSON.stringify(computer)})`);
    await page.evaluate(`[...document.querySelectorAll('#inspector button')].find((b) => (b.textContent ?? '').trim() === ${JSON.stringify(computer)}).click()`);
    const tab = (name: string) => `[...document.querySelectorAll('#inspector [role="tab"]')].find((each) => (each.textContent ?? '').trim() === ${JSON.stringify(name)})`;
    const shell = `${SESSION_TABS}[0]`;

    await until(page, "the computer's Desktop tab", `${tab('Desktop')} !== undefined && ${shell} !== undefined`);
    await page.evaluate(`${tab('Desktop')}.click()`);
    await until(page, "the computer's desktop", desktopDrawn(theme));
    await page.evaluate(`Object.assign(${DESKTOP_WINDOW}, { __kinuLeft: true })`);

    const shellName = v.parse(v.string(), await page.evaluate(shell));
    let chosen = performance.now();

    await page.evaluate(`${tab(shellName)}.click()`);
    await until(page, "the shell's prompt", `/[#$]\\s*$/m.test(${SHOWN_TERMINAL}?.textContent ?? '')`);
    const terminalAfterMs = Math.round(performance.now() - chosen);

    await page.evaluate(`window.__kinuTerminalLeft = ${SHOWN_TERMINAL}`);
    chosen = performance.now();
    await page.evaluate(`${tab('Desktop')}.click()`);
    await until(page, 'the desktop again', desktopDrawn(theme));
    const desktopAfterMs = Math.round(performance.now() - chosen);
    const keptDesktop = v.parse(v.boolean(), await page.evaluate(`${DESKTOP_WINDOW}?.__kinuLeft === true`));

    await page.evaluate(`${tab(shellName)}.click()`);
    await until(page, 'the shell again', `${SHOWN_TERMINAL} !== undefined`);
    const keptTerminal = v.parse(v.boolean(), await page.evaluate(`${SHOWN_TERMINAL} === window.__kinuTerminalLeft`));

    await page.evaluate(`${tab('Desktop')}.click()`);
    await until(page, 'the desktop to show', desktopDrawn(theme));
    const expand = `document.querySelector('#inspector [data-desktop-expand]')`;
    const expandable = v.parse(v.boolean(), await page.evaluate(`${expand} !== null`));
    let expandedFill: number | null = null;
    let expandedRailFolded = false;
    let keptExpanded = false;
    let keptReturned = false;

    if (expandable) {
      await page.evaluate(`${expand}.click()`);

      const fill = `(() => {
        const screen = document.querySelector('#inspector [data-desktop-frame]')?.getBoundingClientRect();
        const area = document.querySelector('main')?.getBoundingClientRect();
        return screen === undefined || area === undefined ? 0 : Math.max(screen.width / area.width, screen.height / area.height);
      })()`;

      await until(page, 'the desktop to fill the workspace', `${fill} > 0.9`);
      expandedFill = Math.round(v.parse(v.number(), await page.evaluate(fill)) * 100) / 100;
      expandedRailFolded = v.parse(v.boolean(), await page.evaluate(`document.querySelector('[data-rail-collapsed]') !== null`));
      keptExpanded = v.parse(v.boolean(), await page.evaluate(`${DESKTOP_WINDOW}?.__kinuLeft === true`));
      await page.evaluate(`document.querySelector('${DESKTOP_RETURN}').click()`);
      await until(page, 'the desktop back in the column', `${fill} < 0.9`);
      keptReturned = v.parse(v.boolean(), await page.evaluate(`${DESKTOP_WINDOW}?.__kinuLeft === true`));
    }

    await page.close();

    return { workspace, terminalAfterMs, desktopAfterMs, keptDesktop, keptTerminal, expandedFill, expandedRailFolded, keptExpanded, keptReturned };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface AgentJobVerdict {
  readonly workspace: string;
  /** What the job's tab and its details said while it waited, and what its terminal showed once answered. */
  readonly markedWaiting: boolean;
  readonly answered: boolean;
}

const JOB_TAB = `[...document.querySelectorAll('#inspector [role="tablist"] [role="tab"]')].find((tab) => (tab.textContent ?? '').includes('Release to production'))`;

/**
 * Row: an agent's job runs in a session the person can open and answer (D95).
 *
 * The reader asks the agent to start a job that stops at a prompt, opens the computer's sessions, finds the job's tab
 * marked as waiting, opens it, types the answer into its terminal, and reads the job's answer on the screen.
 */
export async function agentJobIsAnsweredInItsSession(target: FlowTarget): Promise<AgentJobVerdict> {
  const workspace = await createFlowWorkspace(target, 'agent-job');

  try {
    const page = await openWorkspacePage(target, `/workspace/${workspace}`);

    await sendAndSettle(page, JOB_ASK);
    // Either way the agent says it: a job that did not start fails the row here, in the agent's words.
    const said = `(document.querySelector('#chat')?.textContent ?? '')`;

    await until(page, "the agent's reply that its job started", `[${JSON.stringify(JOB_STARTED)}, ${JSON.stringify(JOB_NOT_STARTED)}].some((words) => ${said}.includes(words))`);
    const reply = v.parse(v.string(), await page.evaluate(said));

    if (!reply.includes(JOB_STARTED)) throw new Error(`the agent's job did not start: ${reply.slice(reply.indexOf(JOB_NOT_STARTED), reply.indexOf(JOB_NOT_STARTED) + 400)}`);
    await openInspector(page);
    await page.evaluate(stripTab('Environment'));
    const computer = executorLabel('computer');

    await until(page, 'the computer in the Environment panel', `[...document.querySelectorAll('#inspector button')].some((b) => (b.textContent ?? '').trim() === ${JSON.stringify(computer)})`);
    await page.evaluate(`[...document.querySelectorAll('#inspector button')].find((b) => (b.textContent ?? '').trim() === ${JSON.stringify(computer)}).click()`);
    await until(page, "the job's tab", `${JOB_TAB} !== undefined`);
    await page.evaluate(`${JOB_TAB}.click()`);
    await until(page, 'the job marked as waiting for input', `document.querySelector('#inspector [data-session-waiting]') !== null`);
    const markedWaiting = true;

    await until(page, "the job's prompt on its screen", `(${SHOWN_TERMINAL}?.textContent ?? '').includes('Release to production?')`);
    await clickShownTerminal(page);
    await page.keyboard.type('y');
    await page.keyboard.press('Enter');
    await until(page, "the job's answer on its screen", `(${SHOWN_TERMINAL}?.textContent ?? '').includes('release answered y')`);
    await until(page, 'the wait mark gone', `document.querySelector('#inspector [data-session-waiting]') === null`);
    await page.close();

    return { workspace, markedWaiting, answered: true };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface SessionsVerdict {
  readonly workspace: string;
  /** What the new session's line said while its server ran: its folder and its ports. */
  readonly folder: string;
  readonly ports: readonly string[];
  /** The tabs' names after the computer restarted at another size, and the renamed session's folder then. */
  readonly namesAfter: readonly string[];
  readonly folderAfter: string;
}

const SESSION_LINE = sessionLine('#inspector');

const SESSION_TABS = `[...document.querySelectorAll('#inspector [role="tablist"] [role="tab"]')].map((tab) => (tab.textContent ?? '').trim()).filter((name) => name !== 'Desktop')`;

/**
 * Row: the computer's terminal sessions are named, report their folder and ports, and come back by name and folder
 * after the computer restarts (D90).
 *
 * The reader opens a second session on the computer, starts a server in a new folder there, and reads the session's
 * line; renames the session; then picks another size, which restarts the container, and reads the tabs and the
 * renamed session's folder once its fresh shell opens.
 */
export async function computerSessionsComeBackByName(target: FlowTarget): Promise<SessionsVerdict> {
  const workspace = await createFlowWorkspace(target, 'computer-sessions');

  try {
    const page = await openWorkspacePage(target, `/workspace/${workspace}`);

    await openInspector(page);
    await page.evaluate(stripTab('Environment'));
    const computer = executorLabel('computer');

    await until(page, 'the computer in the Environment panel', `[...document.querySelectorAll('#inspector button')].some((b) => (b.textContent ?? '').trim() === ${JSON.stringify(computer)})`);
    await page.evaluate(`[...document.querySelectorAll('#inspector button')].find((b) => (b.textContent ?? '').trim() === ${JSON.stringify(computer)}).click()`);
    await until(page, "the computer's first session", `${SESSION_TABS}.length === 1`);
    await page.click(`#inspector ${NEW_SESSION}`);
    await until(page, 'a second session, open', `${SESSION_TABS}.length === 2 && document.querySelector('#inspector [role="tab"][aria-selected="true"]')?.textContent?.trim() === ${SESSION_TABS}[1]`);
    await until(page, "the new session's shell", `(${SHOWN_TERMINAL}?.textContent ?? '').includes('#')`);
    await clickShownTerminal(page);
    await page.keyboard.type('mkdir -p /workspace/flow-web && cd /workspace/flow-web && python3 -m http.server 8765');
    await page.keyboard.press('Enter');
    await until(page, "the session's line naming its folder and port", `(() => { const line = ${SESSION_LINE}; return line.folder === '/workspace/flow-web' && line.ports.includes(':8765'); })()`);

    const running = v.parse(v.object({ folder: v.string(), ports: v.array(v.string()) }), await page.evaluate(SESSION_LINE));

    await page.evaluate(`document.querySelector('#inspector [role="tab"][aria-selected="true"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))`);
    const rename = await page.waitForSelector('#inspector input[aria-label^="Rename"]');

    if (rename === null) throw new Error('the session offered no rename');
    await rename.evaluate((input) => { if (input instanceof HTMLInputElement) input.select(); });
    await page.keyboard.type('web');
    await page.keyboard.press('Enter');
    await until(page, 'the renamed session', `${SESSION_TABS}.includes('web')`);

    const size = await page.waitForSelector(`#inspector [aria-label="${computer} size"]`);

    if (size === null) throw new Error(`no ${computer} size control`);
    const from = v.parse(v.string(), await size.evaluate((element) => (element.textContent ?? '').trim()));

    await size.click();
    await until(page, 'the size choices', `${otherSize(from)} !== undefined`);
    await page.evaluate(markOtherSize(from));
    await page.click(MARKED_SIZE);
    await until(page, 'the computer restarting', `document.querySelector('#inspector .xterm-rows') === null`);
    await until(page, "the restarted computer's sessions", `${SESSION_TABS}.includes('web') && ${SHOWN_TERMINAL} !== undefined`);
    await page.evaluate(`[...document.querySelectorAll('#inspector [role="tab"]')].find((tab) => (tab.textContent ?? '').trim() === 'web').click()`);
    await until(page, "the renamed session's fresh shell in its folder", `(${SESSION_LINE}).folder === '/workspace/flow-web'`);

    const namesAfter = v.parse(v.array(v.string()), await page.evaluate(SESSION_TABS));
    const after = v.parse(v.object({ folder: v.string(), ports: v.array(v.string()) }), await page.evaluate(SESSION_LINE));

    await page.close();

    return { workspace, folder: running.folder, ports: running.ports, namesAfter, folderAfter: after.folder };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

export interface ReopenVerdict {
  readonly workspace: string;
  /** Whether Back showed the page kept whole in the back/forward cache, its sockets closed under it. */
  readonly restored: boolean;
  /** How the browser says it reached the reopened page, and the bytes it moved for its document: none when the
   *  document came out of the browser's own cache. */
  readonly navigation: string;
  readonly transferBytes: number;
}

/** Marks a page shown again from the back/forward cache: its document is the one it had, with no load of its own. */
const MARK_RESTORED = `addEventListener('pageshow', (event) => { if (event.persisted) document.documentElement.dataset.kinuRestored = ''; })`;

/**
 * Row: a workspace reopened by Back loads the build the deployment serves.
 *
 * The reader opens a workspace, leaves it for another page of the app as a new document, and goes Back. On
 * 71d06f4a9 Chrome answered that document and its scripts from its disk cache without asking (staging, 2026-10-13), as
 * it does a restored session, so a workspace reopened that way ran whichever build last loaded at its address: the
 * owner saw an older design come back. With its back/forward cache on, Chrome instead showed the page it had kept,
 * whose sockets had closed: "Could not load preview listings: Connection closed".
 */
export async function reopenedWorkspaceRunsTheDeployedBuild(target: FlowTarget): Promise<ReopenVerdict> {
  const workspace = await createFlowWorkspace(target, 'reopen');

  try {
    const page = await signedInPage(target.browser, target);

    await page.evaluateOnNewDocument(MARK_RESTORED);
    await page.goto(`${target.origin}/workspace/${workspace}`, { waitUntil: 'load' });
    await until(page, "the chat column's live composer", CHAT_COMPOSER_LIVE);
    await page.goto(`${target.origin}/user/settings`, { waitUntil: 'load' });
    // History's own Back: Puppeteer's resolved on the settings page's own address change, before Back landed.
    await page.evaluate(() => { history.back(); });
    await page.waitForFunction((path) => location.pathname === path && document.readyState === 'complete', {}, `/workspace/${workspace}`);

    const reopened = v.parse(v.object({ restored: v.boolean(), type: v.string(), transferSize: v.number() }), await page.evaluate(() => {
      const [navigation] = performance.getEntriesByType('navigation');
      const restored = document.documentElement.dataset.kinuRestored !== undefined;

      return navigation instanceof PerformanceNavigationTiming ? { restored, type: navigation.type, transferSize: navigation.transferSize } : null;
    }));

    // A page loaded again must also come up: its socket answers as on any load.
    if (!reopened.restored) await until(page, "the reopened workspace's live composer", CHAT_COMPOSER_LIVE);
    await page.close();

    return { workspace, restored: reopened.restored, navigation: reopened.type, transferBytes: reopened.transferSize };
  } finally {
    await removeFlowWorkspace(target, workspace);
  }
}

/**
 * The page as it stands, kept in `KINU_FLOW_SHOTS` when a run names one: at both widths, in both modes, the open sheet
 * left as it is. Evidence for a reader of the run, never a verdict.
 */
async function shoot(page: Page, name: string): Promise<void> {
  const directory = process.env.KINU_FLOW_SHOTS;

  if (directory === undefined || directory === '') return;
  const viewport = page.viewport();

  for (const [width, height, size] of [[1280, 860, 'desktop'], [390, 844, 'mobile']] as const) {
    await page.setViewport({ width, height });

    for (const mode of ['light', 'dark'] as const) {
      // Through the app's own theme store (use-theme.ts): the device's stored mode, which the store reads again when the
      // system's preference changes, so the page redraws every token in that mode as a person's switch would.
      await page.evaluate(`localStorage.setItem(${JSON.stringify(MODE_KEY)}, ${JSON.stringify(mode)})`);
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: mode === 'light' ? 'dark' : 'light' }]);
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: mode }]);
      await until(page, `the page drawn ${mode}`, `document.documentElement.dataset.mode === ${JSON.stringify(mode)}`);
      await page.screenshot({ path: `${directory}/${name}-${size}-${mode}.png` });
    }
  }

  if (viewport !== null) await page.setViewport(viewport);
  // The device's own choice again, for whatever the row does next.
  await page.evaluate(`localStorage.removeItem(${JSON.stringify(MODE_KEY)})`);
  await page.emulateMediaFeatures([]);
}

/** Where the app-agent rows' app lives: its files, written into a fresh workspace of the row's. */
async function appAgentWorkspace(target: FlowTarget, subject: string): Promise<string> {
  const workspace = await createFlowWorkspace(target, subject);

  for (const [name, text] of Object.entries(APP_AGENT_FILES)) await writeWorkspaceFile(target, workspace, `${SLATES_ROOT}/${APP_AGENT_SLATE.id}/${name}`, text);

  return workspace;
}

/** The app's tile in the Drive's Slates. */
function appAgentTile(workspace: string): string {
  return `[data-drive-slate="${APP_AGENT_SLATE.id}"][data-drive-workspace="${workspace}"]`;
}

/** What the app's page showed after one press of Ask: its assistant's reply, or why the ask was refused. */
export interface AppAsked {
  readonly reply: string;
  readonly refused: string;
}

/** How long the share page takes to open its sheet once the app's ask was refused: one read of the share. */
const SHEET_OPENS_MS = 10_000;

/** How long one ask of the app's assistant may take on the scripted model: a few model steps and one app call. */
const ASK_SETTLES_MS = 90_000;

/** Presses the app's Ask in `frame`, the app's page, and reads what it shows once its ask settles. */
async function askTheApp(page: Page, frame: Frame): Promise<AppAsked> {
  await waitOn(page, 'the app\'s page to draw', frame.waitForFunction('document.querySelector("[data-ask]") !== null', { polling: 100 }));
  await frame.evaluate('document.querySelector("[data-reply]").textContent = ""; document.querySelector("[data-refused]").textContent = ""');
  const giveUpAt = v.parse(v.number(), await frame.evaluate('performance.now()')) + ASK_SETTLES_MS;

  await frame.click('[data-ask]');
  // An ask that never settles is the app's answer too: the verdict says so, where a wait would end the row unread.
  await waitOn(page, 'the app\'s ask to settle', frame.waitForFunction(
    `(document.querySelector("[data-reply]")?.textContent ?? "") !== "" || (document.querySelector("[data-refused]")?.textContent ?? "") !== "" || performance.now() > ${String(giveUpAt)}`,
    { polling: 100 },
  ));
  const shown = v.parse(v.object({ reply: v.string(), refused: v.string() }), await frame.evaluate('({ reply: document.querySelector("[data-reply]")?.textContent ?? "", refused: document.querySelector("[data-refused]")?.textContent ?? "" })'));

  return shown.reply === '' && shown.refused === '' ? { reply: '', refused: `no answer in ${String(ASK_SETTLES_MS / 1000)} s` } : shown;
}

/**
 * Presses one of the app's plain-call buttons (`data-call`, `data-count`, `data-note`) and reads its output
 * (`data-called`, `data-counted`, `data-noted`) once it settles: what its server's method answered, or why it was
 * refused. `by`: the person's pointer, or the app's own script, which a sheet over the frame does not stop (a pointer
 * there presses the sheet's scrim, closing it).
 */
async function callTheApp(page: Page, frame: Frame, which: 'call' | 'count' | 'note' = 'call', by: 'pointer' | 'script' = 'pointer'): Promise<string> {
  const output = `[data-${{ call: 'called', count: 'counted', note: 'noted' }[which]}]`;
  const giveUpAt = v.parse(v.number(), await frame.evaluate('performance.now()')) + ASK_SETTLES_MS;

  await (by === 'pointer' ? frame.click(`[data-${which}]`) : frame.evaluate(`document.querySelector("[data-${which}]").click()`));
  await waitOn(page, 'the app\'s call to settle', frame.waitForFunction(`(document.querySelector(${JSON.stringify(output)})?.textContent ?? "") !== "" || performance.now() > ${String(giveUpAt)}`, { polling: 100 }));
  const shown = v.parse(v.string(), await frame.evaluate(`document.querySelector(${JSON.stringify(output)})?.textContent ?? ""`));

  return shown === '' ? `no answer in ${String(ASK_SETTLES_MS / 1000)} s` : shown;
}

/** The app's page as the workspace shows it in Kinu, its tab opened from the Drive's tile. */
async function appInKinu(target: FlowTarget, workspace: string): Promise<{ readonly page: Page; readonly frame: Frame }> {
  const page = await signedInPage(target.browser, target);

  await page.goto(`${target.origin}/slates`, { waitUntil: 'load' });
  await until(page, 'the app\'s tile in Slates', `document.querySelector(${JSON.stringify(appAgentTile(workspace))}) !== null`);
  await page.click(`${appAgentTile(workspace)} a`);
  await until(page, 'the workspace page', CHAT_COMPOSER_LIVE);
  await openInspector(page);
  const selector = `#inspector iframe[title="${APP_AGENT_SLATE.id}"]`;

  await until(page, 'the app\'s preview frame', `document.querySelector(${JSON.stringify(selector)}) !== null`);
  const frame = await (await page.$(selector))?.contentFrame();

  if (frame === null || frame === undefined) throw new Error('the app\'s preview frame has no document');
  await waitOn(page, 'the app\'s preview to load', frame.waitForFunction('location.href !== "about:blank" && document.readyState === "complete"', { polling: 100 }));

  return { page, frame };
}

/** Whether the owner's own agent heard the app's ask: its words anywhere in the workspace's main chat. */
async function mainHeard(page: Page): Promise<boolean> {
  return v.parse(v.boolean(), await page.evaluate(`(document.querySelector('#chat')?.textContent ?? '').includes(${JSON.stringify(APP_AGENT_ASK)})`));
}

/** Shares the app from its tile, with anyone who has the link, on `mode`: its link, which names its share last. */
async function shareTheApp(target: FlowTarget, workspace: string, mode: 'own' | 'owner'): Promise<{ readonly link: string; readonly share: string }> {
  const page = await signedInPage(target.browser, target);

  await page.goto(`${target.origin}/slates`, { waitUntil: 'load' });
  await until(page, 'the app\'s tile in Slates', `document.querySelector(${JSON.stringify(appAgentTile(workspace))}) !== null`);
  await openSlateShareDialog(page, appAgentTile(workspace));

  if (mode === 'owner') {
    await until(page, 'My accounts to be offered', `document.querySelector('[role="dialog"] [data-share-mode="owner"]:not([disabled])') !== null`);
    await page.click('[role="dialog"] [data-share-mode="owner"]');
  }

  const link = await submitPublicSlateShare(page);

  await page.close();

  if (link === null) throw new Error('the share dialog gave no link');

  return { link, share: new URL(link).pathname.split('/').at(-1) ?? '' };
}

/** The share's app's frame on its page now. */
async function appFrameNow(page: Page): Promise<Frame> {
  const frame = await (await page.$('[data-shared-slate]'))?.contentFrame();

  if (frame === null || frame === undefined) throw new Error('the shared app\'s frame has no document');

  return frame;
}

/** The share's page in `page`, and its app's frame there. */
async function appOnItsLink(page: Page, link: string): Promise<Frame> {
  await page.goto(link, { waitUntil: 'load' });
  await until(page, 'the shared app\'s frame', 'document.querySelector("[data-shared-slate]") !== null');

  return appFrameNow(page);
}

/** What the sheet the share's page opened over its app offers its visitor, by its buttons' markers; null when none is open. */
export interface AssistantSheet {
  readonly signIn: boolean;
  readonly anonymous: boolean;
  readonly continue: boolean;
  readonly allow: boolean;
}

async function openSheet(page: Page): Promise<AssistantSheet | null> {
  return v.parse(v.nullable(v.object({ signIn: v.boolean(), anonymous: v.boolean(), continue: v.boolean(), allow: v.boolean() })), await page.evaluate(`(() => {
    const dialog = document.querySelector('[role="dialog"]');
    if (dialog === null) return null;
    const has = (marker) => dialog.querySelector('[' + marker + ']') !== null;
    return { signIn: has('data-assistant-sign-in'), anonymous: has('data-assistant-anonymous'), continue: has('data-assistant-continue'), allow: has('data-consent-allow') };
  })()`));
}

/** The owner's own read of a share's chats with its assistant, as its share sheet reads them. */
async function ownerReadsChats(target: FlowTarget, workspace: string, share: string): Promise<{ readonly chats: number; readonly said: string }> {
  const headers = { ...webHeaders(target.identity), 'content-type': 'application/json' };
  const listed = await fetch(`${target.origin}${LIVE_SHARE_CHATS_PATH}`, { method: 'POST', headers, body: JSON.stringify({ workspace, share }) });

  if (!listed.ok) return { chats: -1, said: `listing answered ${String(listed.status)}` };
  const { chats } = v.parse(ShareChatsSchema, await listed.json());
  const [first] = chats;

  if (first === undefined) return { chats: 0, said: '' };
  const read = await fetch(`${target.origin}${LIVE_SHARE_CHAT_PATH}`, { method: 'POST', headers, body: JSON.stringify({ workspace, share, subject: first.subject }) });

  return { chats: chats.length, said: read.ok ? JSON.stringify(await read.json()) : `reading answered ${String(read.status)}` };
}

/** Ends a share the row made, through the route its owner's sheet stops one with. */
async function revokeFlowShare(target: FlowTarget, workspace: string, share: string): Promise<void> {
  const left = await fetch(`${target.origin}/api/shared/revoke`, {
    method: 'POST', headers: { ...webHeaders(target.identity), 'content-type': 'application/json' }, body: JSON.stringify({ workspace, share }),
  });

  if (!left.ok) console.warn(`product-flows: revoking ${share} answered ${String(left.status)}`);
}

export interface AppAgentOwnerVerdict {
  readonly workspace: string;
  /** The owner's ask in Kinu, the app unshared, then shared. */
  readonly unshared: AppAsked;
  readonly shared: AppAsked;
  /** Whether the owner's main chat showed the app's ask. */
  readonly mainHeard: boolean;
}

/**
 * Row: the owner asks an app's assistant inside Kinu, unshared and then shared, and its app agent answers each from the
 * app's own function; the owner's main agent hears neither. Red before the app agent: the main agent answered an
 * unshared app's ask, and a shared one's was refused.
 */
export async function appAgentAnswersItsOwner(target: FlowTarget): Promise<AppAgentOwnerVerdict> {
  const workspace = await appAgentWorkspace(target, 'app-agent-owner');
  let share: string | null = null;

  try {
    const first = await appInKinu(target, workspace);
    const unshared = await askTheApp(first.page, first.frame);

    await first.page.close();
    share = (await shareTheApp(target, workspace, 'own')).share;
    const second = await appInKinu(target, workspace);
    const shared = await askTheApp(second.page, second.frame);
    const heard = await mainHeard(second.page);

    await second.page.close();

    return { workspace, unshared, shared, mainHeard: heard };
  } finally {
    if (share !== null) await revokeFlowShare(target, workspace, share);
    await removeFlowWorkspace(target, workspace);
  }
}

export interface AppAgentLentVerdict {
  readonly workspace: string;
  /** What the share host answered the app's own page naming its visitor anonymous, without Kinu's ticket. */
  readonly forged: number;
  /** A signed-out visitor's first ask, refused until they say who they are, and the sheet the share's page opened. */
  readonly first: AppAsked;
  readonly sheet: AssistantSheet | null;
  /** Their ask once they continued anonymously. */
  readonly anonymous: AppAsked;
  /** What the owner's share sheet reads of it, and what its chat list draws once opened. */
  readonly owner: { readonly chats: number; readonly said: string };
  readonly ownerView: string;
  readonly mainHeard: boolean;
  /** Whether the visitor's answer carried a fact of the owner's account memory, kept while they asked. */
  readonly ownerFactHeard: boolean;
}

/** The owner opens the app's share sheet, its chats with the assistant, and the newest one: what its transcript draws. */
async function ownerOpensTheChat(target: FlowTarget, workspace: string): Promise<string> {
  const page = await signedInPage(target.browser, target);

  try {
    await page.goto(`${target.origin}/slates`, { waitUntil: 'load' });
    await until(page, 'the app\'s tile in Slates', `document.querySelector(${JSON.stringify(appAgentTile(workspace))}) !== null`);
    await pressRowMenu(page, appAgentTile(workspace), '[data-drive-share-slate]');
    await until(page, 'the share\'s chats', 'document.querySelector(\'[role="dialog"] [data-live-share-chats] summary\') !== null');
    await page.click('[role="dialog"] [data-live-share-chats] summary');
    await until(page, 'a chat in the list', 'document.querySelector(\'[role="dialog"] [data-live-share-chat]\') !== null');
    await page.click('[role="dialog"] [data-live-share-chat]');
    await until(page, 'the chat\'s transcript', `(document.querySelector('[role="dialog"] [data-live-share-transcript]')?.textContent ?? '').includes(${JSON.stringify(APP_AGENT_SLATE.stop)})`);
    await shoot(page, 'owner-chat-view');

    return v.parse(v.string(), await page.evaluate('document.querySelector(\'[role="dialog"] [data-live-share-transcript]\')?.textContent ?? ""'));
  } finally {
    await page.close();
  }
}

/**
 * Row: an anonymous visitor on a My-accounts link asks the app's assistant and is answered on the owner's model; the
 * owner can read that chat in the share sheet, and their main agent hears nothing. Red before the app agent: the
 * visitor's guest was a hire of the owner's agent, whose one tool took no app method.
 */
export async function appAgentAnswersALentVisitor(target: FlowTarget): Promise<AppAgentLentVerdict> {
  const workspace = await appAgentWorkspace(target, 'app-agent-lent');
  let share: string | null = null;

  try {
    // Opened once in Kinu first: My accounts is approved over a built version of the app.
    const opened = await appInKinu(target, workspace);

    await waitOn(opened.page, 'the app\'s page to draw', opened.frame.waitForFunction('document.querySelector("[data-ask]") !== null', { polling: 100 }));
    await opened.page.close();
    const made = await shareTheApp(target, workspace, 'owner');

    share = made.share;
    await keepOwnerFact(target, LENT_OWNER_FACT);
    const context = await target.browser.createBrowserContext();
    const page = await context.newPage();
    let frame = await appOnItsLink(page, made.link);

    // Once the frame shows the app, past the share host's exchange: before that it is a blank page of Kinu's own origin.
    await waitOn(page, 'the app\'s page to draw', frame.waitForFunction('document.querySelector("[data-ask]") !== null', { polling: 100 }));
    // The app's own page tries to name its visitor anonymous, on its own origin, without Kinu's sheet: refused.
    const forged = v.parse(v.number(), await frame.evaluate(`fetch(${JSON.stringify(VIEWER_EXCHANGE_PATH)}, { method: 'POST', credentials: 'include', redirect: 'manual', body: new URLSearchParams({ anonymous: '1' }) }).then((answer) => answer.status)`));
    const first = await askTheApp(page, frame);

    await until(page, 'the share page\'s sheet', 'document.querySelector(\'[role="dialog"]\') !== null');
    const sheet = await openSheet(page);

    await shoot(page, 'lent-identity-sheet');
    await until(page, 'the sheet to take a press', 'document.querySelector(\'[role="dialog"] [data-assistant-anonymous]:not([disabled])\') !== null');
    // Marked, so the app's page after the exchange is told from the one before it: a navigation drops the mark.
    await frame.evaluate('window.__beforeExchange = true');
    await page.click('[role="dialog"] [data-assistant-anonymous]');
    await until(page, 'the sheet to close', 'document.querySelector(\'[role="dialog"]\') === null');
    // The frame goes through the share host's exchange, which names this browser, and back to the app.
    frame = await appFrameNow(page);
    await waitOn(page, 'the app back after the exchange', frame.waitForFunction('window.__beforeExchange !== true && !location.pathname.startsWith("/__kinu/") && document.querySelector("[data-ask]") !== null', { polling: 100 }));
    const anonymous = await askTheApp(page, frame);

    await shoot(page, 'lent-visitor-answered');
    await context.close();
    const owner = await ownerReadsChats(target, workspace, share);
    // The share sheet lists chats only where there are some: with none, there is nothing to open.
    const ownerView = owner.chats > 0 ? await ownerOpensTheChat(target, workspace) : '';
    const kinu = await appInKinu(target, workspace);
    const heard = await mainHeard(kinu.page);

    await kinu.page.close();

    return { workspace, forged, first, sheet, anonymous, owner, ownerView, mainHeard: heard, ownerFactHeard: anonymous.reply.includes(`(${LENT_OWNER_FACT.value})`) };
  } finally {
    await forgetOwnerFact(target, LENT_OWNER_FACT.key);

    if (share !== null) await revokeFlowShare(target, workspace, share);
    await removeFlowWorkspace(target, workspace);
  }
}

/** The owner keeps a fact in their account's memory through Settings' own route. */
async function keepOwnerFact(target: FlowTarget, fact: { readonly key: string; readonly value: string }): Promise<void> {
  const kept = await fetch(`${target.origin}/api/user/memory/facts/${encodeURIComponent(fact.key)}`, {
    method: 'PUT', headers: { ...webHeaders(target.identity), 'content-type': 'application/json' }, body: JSON.stringify({ value: fact.value }),
  });

  if (!kept.ok) throw new Error(`keeping the flow's account fact answered ${String(kept.status)}`);
}

async function forgetOwnerFact(target: FlowTarget, key: string): Promise<void> {
  const forgotten = await fetch(`${target.origin}/api/user/memory/facts/${encodeURIComponent(key)}`, { method: 'DELETE', headers: webHeaders(target.identity) });

  if (!forgotten.ok) console.warn(`product-flows: forgetting ${key} answered ${String(forgotten.status)}`);
}

export interface AppAgentOwnVerdict {
  readonly workspace: string;
  /** A signed-out visitor's ask, and the sheet the share's page opened for it. */
  readonly signedOut: AppAsked;
  readonly signInSheet: AssistantSheet | null;
  /** A signed-in visitor's first ask, refused until they consent, the sheet that asked it, and their ask after. */
  readonly beforeConsent: AppAsked;
  readonly consentSheet: AssistantSheet | null;
  readonly visitor: AppAsked;
  /** Their ask once they took the consent back: refused again, its sheet open. */
  readonly withdrawn: { readonly asked: AppAsked; readonly sheet: AssistantSheet | null };
  /** What the owner's share sheet reads of the share's chats: none, the visitor's being theirs. */
  readonly owner: { readonly chats: number; readonly said: string };
  readonly mainHeard: boolean;
}

/**
 * Row: on a default link the app's assistant runs on each visitor's own model: a signed-out visitor is asked to sign in,
 * and a signed-in one, once they consent, is answered on their own model; the owner reads none of it, and their main
 * agent hears nothing. Red before the app agent: the share lent nothing, so the ask was refused.
 */
export async function appAgentAnswersAVisitorOnTheirOwn(target: FlowTarget): Promise<AppAgentOwnVerdict> {
  const workspace = await appAgentWorkspace(target, 'app-agent-own');
  let share: string | null = null;
  const visitor = { origin: target.origin, identity: { ...target.identity, account: 'visitor' as const } };

  try {
    const made = await shareTheApp(target, workspace, 'own');

    share = made.share;
    const context = await target.browser.createBrowserContext();
    const away = await context.newPage();
    const signedOut = await askTheApp(away, await appOnItsLink(away, made.link));

    await until(away, 'the share page\'s sheet', 'document.querySelector(\'[role="dialog"]\') !== null');
    const signInSheet = await openSheet(away);

    await shoot(away, 'own-sign-in-sheet');

    await context.close();
    const page = await signedInPage(target.browser, visitor);
    const frame = await appOnItsLink(page, made.link);
    const beforeConsent = await askTheApp(page, frame);

    await until(page, 'the consent sheet', 'document.querySelector("[data-consent-allow]") !== null');
    const consentSheet = await openSheet(page);

    await shoot(page, 'own-consent-sheet');

    await until(page, 'the consent sheet to take a press', 'document.querySelector("[data-consent-allow]:not([disabled])") !== null');
    await page.click('[data-consent-allow]');
    await until(page, 'the consent to be kept', 'document.querySelector(\'[role="dialog"]\') === null');
    const asked = await askTheApp(page, frame);
    // The visitor takes their consent back, which ends their own conversation with it: their next ask asks again.
    const root = encodeURIComponent('{}');
    const taken = await fetch(`${target.origin}/api/slates/${encodeURIComponent(workspace)}/${APP_AGENT_SLATE.id}/consents?server=agent&root=${root}`, { method: 'DELETE', headers: webHeaders(visitor.identity) });

    if (!taken.ok) throw new Error(`withdrawing the visitor's consent answered ${String(taken.status)}`);
    const again = await askTheApp(page, frame);

    await until(page, 'the consent sheet again', 'document.querySelector("[data-consent-allow]") !== null');
    const withdrawn = { asked: again, sheet: await openSheet(page) };

    await page.close();
    const owner = await ownerReadsChats(target, workspace, share);
    const kinu = await appInKinu(target, workspace);
    const heard = await mainHeard(kinu.page);

    await kinu.page.close();

    return { workspace, signedOut, signInSheet, beforeConsent, consentSheet, visitor: asked, withdrawn, owner, mainHeard: heard };
  } finally {
    if (share !== null) await revokeFlowShare(target, workspace, share);
    await removeFlowWorkspace(target, workspace);
  }
}

/** What a row's owner lends on My accounts beyond what the app only reads: its write to the owner's workspace. */
const LENT_WRITE = [{ slate: APP_AGENT_SLATE.id, namespace: 'workspace', member: 'fs.write' }] as const;

/**
 * Sets how a share of the row's lends, as its owner's share sheet does: My accounts approved at the app's revision now,
 * lending `approved` of what the app reaches.
 */
async function setFlowShareMode(target: FlowTarget, at: { readonly workspace: string; readonly share: string }, mode: 'own' | 'owner', approved: readonly { slate: string; namespace: string; member: string }[] = []): Promise<void> {
  const { workspace, share } = at;
  const headers = { ...webHeaders(target.identity), 'content-type': 'application/json' };
  const opened = await fetch(`${target.origin}${LIVE_SHARE_OPEN_PATH}`, { method: 'POST', headers, body: JSON.stringify({ workspace, share }) });

  if (!opened.ok) throw new Error(`reading the share answered ${String(opened.status)}`);
  // Only the revision is read: the owner's reading of their own share, at whatever build the deployment serves.
  const { revision } = v.parse(v.object({ revision: v.string() }), await opened.json());
  const body = mode === 'own' ? { workspace, share, mode } : { workspace, share, mode, revision, approved };
  const set = await fetch(`${target.origin}${LIVE_SHARE_MODE_PATH}`, { method: 'POST', headers, body: JSON.stringify(body) });

  if (!set.ok) throw new Error(`setting the share to ${mode} answered ${String(set.status)}: ${await set.text()}`);
}

/** What the visitor's page shows after one ask: the app's answer, the sheet over it, and whether its bar says the owner reads. */
export interface FlipAsked {
  readonly asked: AppAsked;
  readonly sheet: AssistantSheet | null;
  readonly lentBar: boolean;
}

export interface AppAgentFlipVerdict {
  readonly workspace: string;
  /** On the visitor's own access, consented: their answer. */
  readonly own: AppAsked;
  /** A writing method's counts from the open page: before the change, sent across it, and after it. */
  readonly counts: { readonly before: string; readonly acrossFlip: string; readonly after: string };
  /** The owner switched to My accounts with the page open: a plain call of the app's method from it, then. */
  readonly calledAfterFlip: string;
  /** The owner widened what My accounts lends with the page open: what the page showed, and what it took to go on. */
  readonly widened: WidenedVerdict;
  /** The owner switched to My accounts with the page open: the next ask, and the owner's chats then. */
  readonly toLent: FlipAsked;
  readonly chatsBeforeAccepting: number;
  /** Accepted: the ask after, and the owner's chats then. */
  readonly lent: FlipAsked;
  readonly chatsAfterAccepting: number;
  /** Switched back to their own access: the next ask. */
  readonly backToOwn: FlipAsked;
  /** The first ask after the switch back met the app's restart, and the person asked again. */
  readonly cutByRestart: boolean;
}

/** What widening a share's grant with its page open came to: before the visitor accepted, the app's try, and after. */
export interface WidenedVerdict {
  /** The app's write from the open page right after: refused, and Kinu's page asks them to accept what it now reaches. */
  readonly notedBefore: string;
  readonly reachSheet: boolean;
  /** What the sheet says the app now reaches. */
  readonly reachShown: string;
  /** The app's own script posting the acceptance, with a genuine binding: what the share's host answered; and its
   *  write after that, still refused. */
  readonly appPosted: number;
  readonly notedAfterAppPosted: string;
  /** After Kinu's sheet's Continue: the write waits on its owner, as every effect on My accounts does; its own method answers. */
  readonly notedAfter: string;
  readonly calledAfter: string;
}

/**
 * The owner widens what My accounts lends (the app's write to their workspace) while the visitor's page is open: nothing
 * runs for them until they accept it on Kinu's page, which the app's own page cannot do for them.
 */
async function widenWithThePageOpen(target: FlowTarget, page: Page, at: { readonly workspace: string; readonly share: string; readonly visitor: Pick<FlowTarget, 'origin' | 'identity'> }): Promise<WidenedVerdict> {
  await setFlowShareMode(target, { workspace: at.workspace, share: at.share }, 'owner', LENT_WRITE);
  const notedBefore = await callTheApp(page, await appFrameNow(page), 'note');
  const reachBy = v.parse(v.number(), await page.evaluate('performance.now()')) + SHEET_OPENS_MS;

  await until(page, 'the reach sheet, or a while', `document.querySelector("[data-reach-continue]") !== null || performance.now() > ${String(reachBy)}`);
  const reachSheet = v.parse(v.boolean(), await page.evaluate('document.querySelector("[data-reach-continue]") !== null'));
  const reachShown = v.parse(v.string(), await page.evaluate('document.querySelector(\'[role="dialog"]\')?.textContent ?? ""'));

  // A genuine binding, as Kinu's page holds it: what keeps the app from using one is where its post comes from.
  const opened = await fetch(`${at.visitor.origin}${LIVE_SHARE_OPEN_PATH}`, {
    method: 'POST', headers: { ...webHeaders(at.visitor.identity), 'content-type': 'application/json' }, body: JSON.stringify({ workspace: at.workspace, share: at.share, again: true }),
  });

  const binding = v.parse(v.object({ consent: v.optional(v.nullable(v.object({ binding: v.string() }))) }), await opened.json()).consent?.binding ?? null;
  const app = await appFrameNow(page);
  const appPosted = binding === null ? 0 : v.parse(v.number(), await app.evaluate(`fetch(${JSON.stringify(VIEWER_EXCHANGE_PATH)}, { method: 'POST', credentials: 'include', redirect: 'manual', body: new URLSearchParams({ consent: ${JSON.stringify(binding)} }) }).then((answer) => answer.status)`));
  // The app's own script, the sheet up over its frame.
  const notedAfterAppPosted = await callTheApp(page, app, 'note', 'script');

  if (!reachSheet) return { notedBefore, reachSheet, reachShown, appPosted, notedAfterAppPosted, notedAfter: '', calledAfter: '' };
  await shoot(page, 'reach-sheet');
  await until(page, 'the reach sheet to take a press', 'document.querySelector("[data-reach-continue]:not([disabled])") !== null');
  await page.click('[data-reach-continue]');
  await until(page, 'the sheet to close', 'document.querySelector(\'[role="dialog"]\') === null');
  const after = await appFrameNow(page);

  await waitOn(page, 'the app back after its acceptance', after.waitForFunction('document.querySelector("[data-call]") !== null', { polling: 100 }));

  return { notedBefore, reachSheet, reachShown, appPosted, notedAfterAppPosted, notedAfter: await callTheApp(page, after, 'note'), calledAfter: await callTheApp(page, after) };
}

/** One ask on the open page, and what it shows once its sheet, if any, is up. */
async function askAndRead(page: Page, frame: Frame): Promise<FlipAsked> {
  const asked = await askTheApp(page, frame);

  // A refused ask opens a sheet; one that never settled may open none, and the verdict reads that, after a moment's wait.
  if (asked.reply === '') {
    const giveUpAt = v.parse(v.number(), await page.evaluate('performance.now()')) + SHEET_OPENS_MS;

    await until(page, 'the share page\'s sheet', `document.querySelector('[role="dialog"]') !== null || performance.now() > ${String(giveUpAt)}`);
  }

  const sheet = await openSheet(page);
  const lentBar = v.parse(v.boolean(), await page.evaluate('document.querySelector("[data-shared-lent]") !== null'));

  return { asked, sheet, lentBar };
}

/**
 * Row: a signed-in visitor chats on their own model; the owner switches the share to My accounts with the page open. The
 * visitor's next ask runs nothing until they accept that the owner reads it, and the owner's chat list stays empty until
 * then; switched back, the next ask asks for their consent again. Red before the ask was bound to the mode its visitor
 * accepted: the next ask ran on the owner's model, into a chat the owner reads, under a page that still said private.
 */
export async function appAgentFollowsTheShareMode(target: FlowTarget): Promise<AppAgentFlipVerdict> {
  const workspace = await appAgentWorkspace(target, 'app-agent-flip');
  let share: string | null = null;
  const visitor = { origin: target.origin, identity: { ...target.identity, account: 'visitor' as const } };

  try {
    // Opened once in Kinu first: My accounts is approved over a built version of the app.
    const opened = await appInKinu(target, workspace);

    await waitOn(opened.page, 'the app\'s page to draw', opened.frame.waitForFunction('document.querySelector("[data-ask]") !== null', { polling: 100 }));
    // The owner writes with it once, unshared, so its reach names the write the owner may lend later.
    await callTheApp(opened.page, opened.frame, 'note');
    await opened.page.close();
    const made = await shareTheApp(target, workspace, 'own');

    share = made.share;
    const page = await signedInPage(target.browser, visitor);
    const frame = await appOnItsLink(page, made.link);

    await askTheApp(page, frame);
    await until(page, 'the consent sheet', 'document.querySelector("[data-consent-allow]") !== null');
    await until(page, 'the consent sheet to take a press', 'document.querySelector("[data-consent-allow]:not([disabled])") !== null');
    await page.click('[data-consent-allow]');
    await until(page, 'the consent to be kept', 'document.querySelector(\'[role="dialog"]\') === null');
    const own = await askTheApp(page, frame);
    const countedBefore = await callTheApp(page, frame, 'count');

    await setFlowShareMode(target, { workspace: workspace, share: share }, 'owner');
    // The page stayed open across the change. A writing call sent as its process ended may be cut, and then fails as
    // it is, never made again; the page's next call reaches the process running now.
    const countedAcrossFlip = await callTheApp(page, frame, 'count');
    const countedAfter = await callTheApp(page, frame, 'count');
    const calledAfterFlip = await callTheApp(page, frame);
    const toLent = await askAndRead(page, frame);

    await shoot(page, 'flip-to-lent-sheet');
    const chatsBeforeAccepting = (await ownerReadsChats(target, workspace, share)).chats;

    // A share that asked nothing of its visitor (the leak this row guards) has no sheet to accept: its verdict says so.
    if (toLent.sheet?.continue === true) {
      await until(page, 'the sheet to take a press', 'document.querySelector(\'[role="dialog"] [data-assistant-continue]:not([disabled])\') !== null');
      await page.click('[role="dialog"] [data-assistant-continue]');
      await until(page, 'the sheet to close', 'document.querySelector(\'[role="dialog"]\') === null');
    }

    const lent = await askAndRead(page, frame);
    const chatsAfterAccepting = (await ownerReadsChats(target, workspace, share)).chats;
    const widened = await widenWithThePageOpen(target, page, { workspace, share, visitor });

    await setFlowShareMode(target, { workspace: workspace, share: share }, 'own');
    // The switch ends the app's process: an ask still in flight as it ends is cut, and fails as it is, never made
    // again (a call in flight there may have begun). The person asks once more, as they would.
    let backToOwn = await askAndRead(page, await appFrameNow(page));
    const cutByRestart = backToOwn.asked.refused.includes(SLATE_RESTARTED_REASON);

    if (cutByRestart) backToOwn = await askAndRead(page, await appFrameNow(page));

    await shoot(page, 'flip-to-own-sheet');
    await page.close();

    return { workspace, own, counts: { before: countedBefore, acrossFlip: countedAcrossFlip, after: countedAfter }, calledAfterFlip, widened, toLent, chatsBeforeAccepting, lent, chatsAfterAccepting, backToOwn, cutByRestart };
  } finally {
    if (share !== null) await revokeFlowShare(target, workspace, share);
    await removeFlowWorkspace(target, workspace);
  }
}

export interface AppAgentTicketVerdict {
  readonly workspace: string;
  /** The other person's own ask, on their own model: their consent stands. */
  readonly theirs: AppAsked;
  /** What the share's host answered a signed-out browser presenting that person's ticket: by link, and from the app's page. */
  readonly byLink: number;
  readonly fromTheApp: number;
  /** That browser's ask afterwards, on the app's own page: refused, it is no one's. */
  readonly victim: AppAsked;
}

/**
 * Row: one person's ticket to a share never becomes another browser's identity. A signed-in visitor mints their own
 * ticket; a signed-out browser presents it by link and from the app's own page, and its ask is then answered by no one's
 * model. Red before the share's host took who its visitor is from Kinu's own page alone: the link made the browser that
 * person, and its ask ran on their model, into their conversation, which they read by asking it.
 */
export async function appAgentTicketsStayTheirs(target: FlowTarget): Promise<AppAgentTicketVerdict> {
  const workspace = await appAgentWorkspace(target, 'app-agent-ticket');
  let share: string | null = null;
  const visitor = { origin: target.origin, identity: { ...target.identity, account: 'visitor' as const } };

  try {
    const made = await shareTheApp(target, workspace, 'own');

    share = made.share;
    const page = await signedInPage(target.browser, visitor);
    const frame = await appOnItsLink(page, made.link);

    await askTheApp(page, frame);
    await until(page, 'the consent sheet', 'document.querySelector("[data-consent-allow]") !== null');
    await until(page, 'the consent sheet to take a press', 'document.querySelector("[data-consent-allow]:not([disabled])") !== null');
    await page.click('[data-consent-allow]');
    await until(page, 'the consent to be kept', 'document.querySelector(\'[role="dialog"]\') === null');
    const theirs = await askTheApp(page, frame);

    await page.close();

    // Their own open answer: the share's host, and their ticket (a builder before this change put it in the address).
    const opened = await fetch(`${target.origin}${LIVE_SHARE_OPEN_PATH}`, {
      method: 'POST', headers: { ...webHeaders(visitor.identity), 'content-type': 'application/json' }, body: JSON.stringify({ workspace, share }),
    });

    const { url, ticket } = v.parse(v.object({ url: v.string(), ticket: v.optional(v.nullable(v.string())) }), await opened.json());
    const host = new URL(url).origin;
    const link = ticket === undefined || ticket === null ? url : `${host}${VIEWER_EXCHANGE_PATH}?ticket=${encodeURIComponent(ticket)}`;
    const context = await target.browser.createBrowserContext();
    const victim = await context.newPage();
    const landed = await victim.goto(link, { waitUntil: 'load' });
    // Its first answer: the exchange's own, a redirect where it named the browser, or the refusal where it did not.
    const byLink = landed?.request().redirectChain()[0]?.response()?.status() ?? landed?.status() ?? 0;

    // Then the share as anyone opens it, on Kinu's page, signed out: its app's page presents the ticket too.
    const app = await appOnItsLink(victim, made.link);
    const drawBy = v.parse(v.number(), await app.evaluate('performance.now()')) + 20_000;

    // The app's page past the exchange, or what the frame shows after a while instead.
    await waitOn(victim, 'the app\'s page, or a while', app.waitForFunction(`document.querySelector("[data-ask]") !== null || performance.now() > ${String(drawBy)}`, { polling: 200 }));
    const shown = v.parse(v.string(), await app.evaluate('`${location.pathname} ${document.body?.innerText ?? ""}`.slice(0, 400)'));

    // A page that never drew is the verdict's to say: its ask reads as never made.
    if (!shown.includes('Ask')) {
      await context.close();

      return { workspace, theirs, byLink, fromTheApp: 0, victim: { reply: '', refused: `the app's page never drew: ${shown}` } };
    }

    const fromTheApp = v.parse(v.number(), await app.evaluate(`fetch(${JSON.stringify(VIEWER_EXCHANGE_PATH)}, { method: 'POST', credentials: 'include', redirect: 'manual', body: new URLSearchParams({ ticket: ${JSON.stringify(ticket ?? '')} }) }).then((answer) => answer.status)`));
    const again = await appOnItsLink(victim, made.link);
    const asked = await askTheApp(victim, again);

    await context.close();

    return { workspace, theirs, byLink, fromTheApp, victim: asked };
  } finally {
    if (share !== null) await revokeFlowShare(target, workspace, share);
    await removeFlowWorkspace(target, workspace);
  }
}
