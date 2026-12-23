/**
 * `/shared/live/:workspace/:share`: where a live share is used, and the address its link and its Gallery listing give.
 * A public share opens to anyone; one that names people signs its visitor in first. The visitor is handed the share's
 * ticket where it needs one, and shown the share's host in a frame under a thin bar of Kinu's own. The page is the top of the slate's
 * window, so it runs the slate's personal parts as this visitor and opens the decisions they lead to here, where the
 * slate's script cannot cover them (docs/SLATE-SHARING-NIMBUS.md §3). The host sits on a subdomain of the app's own
 * site, so the ticket's cookie reaches it inside the frame.
 */
import { Button } from "@/components/ui/Button";
import { APP_AGENT_CONSENT, appAgentConsent, readSlateNeed, slateFrameSrc, VIEWER_EXCHANGE_PATH, type LiveShareOpen, type ShareMode } from "@kinu.run/core";
import { detachPromise } from "@kinu.run/core/obs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useParams } from "react-router-dom";
import { Loader } from "@/components/ui/Loader";
import { useSlateHostContext } from "@/components/slates/InlineSlate";
import { KinuLogo } from "@/components/ui/KinuLogo";
import { usePartHost } from "@/hooks/use-part-host";
import { useArmed } from "@/hooks/use-armed";
import { acknowledgeShare, openLiveShare } from "@/lib/shared-api";
import { useAsyncResource } from "@/hooks/use-async-resource";
import { signInAndReturn } from "@/lib/sign-in";
import { Notice } from "@/components/ui/Notice";
import { Surface } from "@/components/ui/Surface";
import { giveConsent, readConsents } from "@/lib/parts-api";
import { AssistantConsentDecision, ReachDecision } from "@/components/sharing/PartDecisions";

/** What a share's visitor must do before its app agent answers them (core slates/app-agent.ts). */
type AssistantAsk =
  | { readonly kind: "identity" }
  | { readonly kind: "lent" }
  | { readonly kind: "sign-in" }
  | { readonly kind: "consent"; readonly slate: string; readonly revision: string; readonly reason: ConsentReason };

/** Why the visitor is asked to let the assistant use their models: first, after its code changed, or after the share did. */
type ConsentReason = "new" | "code" | "mode";

/** How the share lends now, as its page last read it, and what its visitor must accept before they ask again. */
interface AssistantState {
  readonly mode: ShareMode | null;
  readonly ask: AssistantAsk | null;
}

/** Allowed at this revision, it is the share that changed; allowed at another, the code; else it is the first ask. */
function consentReason(current: boolean, earlier: boolean): ConsentReason {
  if (current) return "mode";

  return earlier ? "code" : "new";
}

/**
 * Read from Kinu as the share stands now, never from the app's page, which only says that its visitor must act. On the
 * owner's model: say who they are, or, signed in, accept that the owner reads it. On their own: sign in, then let it use
 * their models at this revision of its code. Each, for how the share lends now: a share that changed asks again.
 */
async function assistantState(workspace: string, share: string): Promise<AssistantState> {
  const now = await openLiveShare({ workspace, share, again: true });

  if (now === null) return { mode: null, ask: { kind: "sign-in" } };

  if (!now.signedIn) return { mode: now.mode, ask: now.mode === "owner" ? { kind: "identity" } : { kind: "sign-in" } };

  if (now.mode === "owner") return { mode: now.mode, ask: now.acknowledged === "owner" ? null : { kind: "lent" } };
  const given = (await readConsents(workspace, now.slate)).filter((consent) => consent.server === APP_AGENT_CONSENT);
  const current = given.some((consent) => consent.revision === now.revision);

  if (current && now.acknowledged === "own") return { mode: now.mode, ask: null };

  return { mode: now.mode, ask: { kind: "consent", slate: now.slate, revision: now.revision, reason: consentReason(current, given.length > 0) } };
}

/** One post into the share's frame: its fields, and the fresh name of the frame made for it. */
interface FramePost {
  readonly frame: string;
  readonly fields: Readonly<Partial<Record<"ticket" | "anonymous" | "out" | "consent", string>>>;
}

/** `fields`, for a frame named afresh (`getRandomValues`: `randomUUID` wants a secure context, which a test host is not). */
function framePost(fields: FramePost["fields"]): FramePost {
  const name = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");

  return { frame: `kinu-share-${name}`, fields };
}

/**
 * Fields posted into the frame named `frame`, as a form of this page submits it: a navigation whose Origin is this
 * page's, the one the share's host takes who its visitor is from (slate-share-route.ts). Built and gone at once, it is
 * no element of the page's own.
 */
function postIntoFrame(action: string, frame: string, fields: FramePost["fields"]): void {
  const form = document.createElement("form");

  form.method = "post";
  form.action = action;
  form.target = frame;
  form.hidden = true;

  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement("input");

    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }

  document.body.appendChild(form);
  form.submit();
  form.remove();
}

/**
 * The share's slate, framed with its host context as the owner's previews frame it, so its page knows the app it answers
 * to and frames its parts from; and the parts it hosts, a decision opening over it.
 */
function SharedSlate({ workspace, share, opened, onMode }: { workspace: string; share: string; opened: LiveShareOpen; onMode: (mode: ShareMode) => void }) {
  const frame = useRef<HTMLIFrameElement | null>(null);
  const decision = usePartHost({ workspace, slate: opened.slate, title: opened.title, slateFrame: frame });
  const context = useSlateHostContext("pane", "window" in globalThis ? window.innerWidth : 0);
  const contextRef = useRef(context);
  // The frame starts blank: this page's post names its visitor to the share's host first, at every load, which then
  // sends it on to the slate; a theme flip after it never reloads the slate, as the previews' never does.
  const exchange = useMemo(() => slateFrameSrc(new URL(VIEWER_EXCHANGE_PATH, opened.url).toString(), contextRef.current), [opened.url]);
  // What this page posts into the frame, said by it alone (the host takes it from no other origin, slate-share-route.ts):
  // at load, who the visitor is, a signed-in person's ticket, or, signed out, that they are no account now; then the
  // anonymous visitor its sheet's button made, or the grant its reach sheet's visitor accepted. Each post goes into a
  // frame made for it under a name no one else knows: an app can rename its window, or open one under an old name, to
  // take a post meant for its frame (measured, Chrome 157, 2026-11-11), but not one made after it.
  const [said, setSaid] = useState<FramePost>(() => framePost(opened.ticket === null ? { out: "1" } : { ticket: opened.ticket }));

  useEffect(() => {
    postIntoFrame(exchange, said.frame, said.fields);

    // Restored from the back-forward cache, the frame keeps whatever it held, and who is signed in may have changed: the
    // page loads again, to say who the visitor is now.
    const restored = (event: PageTransitionEvent): void => { if (event.persisted) window.location.reload(); };

    window.addEventListener("pageshow", restored);

    return () => window.removeEventListener("pageshow", restored);
  }, [said, exchange]);
  const [asking, setAsking] = useState<AssistantAsk | null>(null);
  // What the share's grant reaches of its owner's, shown before the visitor accepts it.
  const [reach, setReach] = useState<NonNullable<LiveShareOpen["consent"]> | null>(null);

  // The share as it stands now: the bar says how it lends, and the sheet asks what is needed for that.
  const reread = useCallback(async () => {
    const state = await assistantState(workspace, share);

    if (state.mode !== null) onMode(state.mode);
    setAsking(state.ask);
  }, [workspace, share, onMode]);

  useEffect(() => {
    const origin = new URL(opened.url).origin;

    const heard = (event: MessageEvent) => {
      const need = readSlateNeed(event, frame.current?.contentWindow, origin);

      if (need === "identity") detachPromise(async () => { await reread(); });

      // What the grant reaches, read from Kinu: the frame's word only prompts the read.
      if (need === "consent") detachPromise(async () => { setReach((await openLiveShare({ workspace, share, again: true }))?.consent ?? null); });
    };

    window.addEventListener("message", heard);

    return () => window.removeEventListener("message", heard);
  }, [opened.url, reread, workspace, share]);

  /** Accepted as the sheet said: kept for how the share lends now, or, changed meanwhile, read again. */
  const accept = (mode: ShareMode): void => detachPromise(async () => {
    if (await acknowledgeShare({ workspace, share, mode })) setAsking(null);
    else await reread();
  });

  // Said by this page's own post: the app's frame cannot name its visitor anonymous itself.
  const continueAnonymously = (): void => {
    setSaid(framePost({ anonymous: "1" }));
    setAsking(null);
  };

  // Accepted on this page: a binding read afresh (one shown long ago has lapsed), posted into a new frame, which loads
  // the app; a grant that changed meanwhile is shown again instead.
  const acceptReach = (shown: NonNullable<LiveShareOpen["consent"]>): void => detachPromise(async () => {
    const read = await openLiveShare({ workspace, share, again: true });
    const now = read?.consent ?? null;

    if (now !== null && JSON.stringify(now.reach) !== JSON.stringify(shown.reach)) {
      setReach(now);

      return;
    }

    // Signed in, posted with who they are, so the acceptance lands on them whatever the frame's cookie named last.
    if (now !== null) setSaid(framePost({ consent: now.binding, ...(read?.ticket !== null && read?.ticket !== undefined && { ticket: read.ticket }) }));
    setReach(null);
  });

  return (
    <>
      <iframe key={said.frame} ref={frame} name={said.frame} src="about:blank" title={opened.title} data-shared-slate={opened.slate} className="block min-h-0 w-full flex-1 border-0" />
      {reach !== null && <ReachDecision slate={opened.title} reach={reach.reach} onClose={() => setReach(null)} onContinue={() => acceptReach(reach)} />}
      {decision}
      {asking?.kind === "identity" && <IdentitySheet onClose={() => setAsking(null)} onAnonymous={continueAnonymously} />}
      {asking?.kind === "lent" && <LentSheet onClose={() => setAsking(null)} onContinue={() => accept("owner")} />}
      {asking?.kind === "sign-in" && <SignInSheet onClose={() => setAsking(null)} />}
      {asking?.kind === "consent" && (
        <AssistantConsentDecision slate={opened.title} reason={asking.reason} onClose={() => setAsking(null)}
          onAllow={() => detachPromise(async () => {
            await giveConsent(appAgentConsent(workspace, asking.slate, asking.revision));
            accept("own");
          })} />
      )}
    </>
  );
}

/** The app's assistant on its owner's model needs to know who asks: they sign in, or go on as this browser, anonymously. */
function IdentitySheet({ onClose, onAnonymous }: { onClose: () => void; onAnonymous: () => void }) {
  const armed = useArmed();

  return (
    <Modal title="Say who's asking" width="md" onClose={onClose}
      footer={(
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Not now</Button>
          <Button variant="secondary" size="sm" data-assistant-anonymous disabled={!armed} onClick={onAnonymous}>Continue anonymously</Button>
          <Button variant="primary" size="sm" data-assistant-sign-in onClick={() => signInAndReturn()}>Sign in</Button>
        </>
      )}>
      <p className="t-body p-text-2">This app&apos;s assistant runs on its owner&apos;s model, and its owner can read your conversation. Sign in, or continue anonymously: this browser keeps your conversation for 30 days.</p>
    </Modal>
  );
}

/** Signed in on My accounts: the visitor accepts that the assistant runs on the owner's model, who reads the chat. */
function LentSheet({ onClose, onContinue }: { onClose: () => void; onContinue: () => void }) {
  const armed = useArmed();

  return (
    <Modal title="Its owner can read this chat" width="md" onClose={onClose}
      footer={(
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Not now</Button>
          <Button variant="primary" size="sm" data-assistant-continue disabled={!armed} onClick={onContinue}>Continue</Button>
        </>
      )}>
      <p className="t-body p-text-2">This app&apos;s assistant runs on its owner&apos;s model, and its owner can read your conversation with it. Nothing you asked was sent yet.</p>
    </Modal>
  );
}

/** The app's assistant on the visitor's own models needs their account: they sign in, and land back here. */
function SignInSheet({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Sign in to use its assistant" width="md" onClose={onClose}
      footer={(
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Not now</Button>
          <Button variant="primary" size="sm" data-assistant-sign-in onClick={() => signInAndReturn()}>Sign in</Button>
        </>
      )}>
      <p className="t-body p-text-2">This app&apos;s assistant answers on your own models, and its owner can&apos;t read your conversation in Kinu. Sign in to talk to it.</p>
    </Modal>
  );
}

/** A share that names people, entered signed out: its visitor signs in and lands back here. */
function SignInToOpen() {
  return (
    <main data-shared-sign-in className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <p className="t-body max-w-sm p-text-2">This slate is shared with people by name. Sign in to open it.</p>
      <Button variant="primary" size="md" onClick={() => signInAndReturn()}>Sign in</Button>
    </main>
  );
}

export default function LiveSharePage() {
  const { workspace = "", share = "" } = useParams();
  // Null once read: no one is signed in to open it.
  const open = useCallback(() => openLiveShare({ workspace, share }), [workspace, share]);
  const { resource } = useAsyncResource(open);
  const opened = resource.status === "ready" ? resource.value : null;
  // How the share lends as last read: at load, then each time its page asks again.
  const [mode, setMode] = useState<ShareMode | null>(null);
  const lends = mode ?? opened?.mode ?? null;
  const signedOut = resource.status === "ready" && resource.value === null;
  const err = resource.status === "error" ? resource.message : null;

  return (
    <Surface look="page" className="flex h-dvh flex-col p-text">
      <header className="flex h-11 shrink-0 items-center gap-3 border-b p-border px-4">
        <a href="/" aria-label="Kinu home" className="flex shrink-0 items-center"><KinuLogo /></a>
        <span className="t-item min-w-0 flex-1 truncate" data-shared-title>{opened?.title ?? "Shared slate"}</span>
        {lends === "owner" && <span className="t-meta min-w-0 p-text-3" data-shared-lent>Its assistant runs on its owner&apos;s model, and they can read your chat with it.</span>}
      </header>
      {opened !== null && <SharedSlate key={opened.url} workspace={workspace} share={share} opened={opened} onMode={setMode} />}
      {signedOut && <SignInToOpen />}
      {opened === null && !signedOut && err === null && <div className="flex flex-1 items-center justify-center"><Loader size="base" /></div>}
      {err !== null && <main className="mx-auto w-full max-w-3xl px-6 py-8"><Notice tone="danger">{err}</Notice></main>}
    </Surface>
  );
}
