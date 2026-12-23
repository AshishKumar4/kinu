/** The blueprint half of the share dialog; a fork calls its forker's own surface. The live half is `LiveShareForm`. */
import { Effect } from 'effect';
import { useCallback, useState } from "react";
import { Loader } from "@/components/ui/Loader";
import { Button } from "@/components/ui/Button";
import * as v from "valibot";
import { BlueprintInspectionSchema, SlateShareRecordSchema, blueprintPagePath, type SlateAnswer } from "@kinu.run/core";
import { settleSync, showing, detach } from "@kinu.run/core/obs";
import { CopyButton } from "@/components/ui/CopyButton";
import { SecretWarning } from "@/pages/BlueprintPage";
import { publishBlueprint, revokeShare, type Published } from "@/lib/shared-api";
import { EmailsField, emailsOf, Failure, Lead, ShareFooter, StopButton } from "./ShareParts";
import type { WorkspaceRpc } from "@/lib/workspace-rpc";
import { lastValue, useAsyncResource } from "@/hooks/use-async-resource";
import { Notice } from "@/components/ui/Notice";
import { Group } from "@/components/ui/Group";
import { Select } from "@/components/ui/Select";
import { ChipToggle } from "@/components/ui/Chip";

const HistorySchema = v.object({ versions: v.array(v.object({ id: v.string() })), next: v.nullable(v.string()) });

export function answered<Schema extends v.GenericSchema>(result: SlateAnswer<unknown>, schema: Schema): v.InferOutput<Schema> {
  return settleSync(Effect.gen(function* () {
    if (!result.ok) return yield* Effect.die(new Error(`${result.reason}: ${result.error}`));

    return v.parse(schema, result.value);
  }));
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3">
      <dt className="t-meta shrink-0 p-text-3 sm:w-24 sm:pt-1">{label}</dt>
      <dd className="min-w-0 flex-1">{children}</dd>
    </div>
  );
}

/** What the copy is made from: the slate's versions (newest chosen unless the owner picks), its shares still standing,
 *  and the inspection of exactly the bytes that would ship, read again on every choice. */
function useCopyReads(rpc: WorkspaceRpc, slate: string) {
  const loadSlate = useCallback(async () => {
    let page = answered(await rpc("slate", [{ op: "history", id: slate }]), HistorySchema);
    const ids = page.versions.map((entry) => entry.id);

    for (let after = page.next; after !== null; after = page.next) {
      page = answered(await rpc("slate", [{ op: "history", id: slate, after }]), HistorySchema);
      ids.push(...page.versions.map((entry) => entry.id));
    }

    const rows = answered(await rpc("slate", [{ op: "shares" }]), v.array(SlateShareRecordSchema));

    return { versions: ids, shares: rows.filter((share) => share.slate === slate && share.revokedAt === null) };
  }, [rpc, slate]);

  const read = useAsyncResource(loadSlate);
  const versions = lastValue(read.resource)?.versions ?? null;
  const [chosen, setVersion] = useState<string | null>(null);
  const version = chosen ?? versions?.at(-1) ?? null;
  const [include, setInclude] = useState<Set<string> | null>(null);
  // Revoked here since the read; the rest stand.
  const [revoked, setRevoked] = useState<ReadonlySet<string>>(new Set());
  const shares = (lastValue(read.resource)?.shares ?? []).filter((share) => !revoked.has(share.id));

  // Every choice re-inspects: the warnings describe exactly the bytes that would ship.
  const inspect = useCallback(async () => (version === null ? null : answered(
    await rpc("slate", [{ op: "inspect", id: slate, version, include: include === null ? undefined : [...include] }]), BlueprintInspectionSchema,
  )), [rpc, slate, version, include]);

  const inspected = useAsyncResource(inspect);
  const inspection = lastValue(inspected.resource);
  const failed = [read.resource, inspected.resource].find((each) => each.status === "error");

  return { versions, version, setVersion, include, setInclude, shares, setRevoked, inspection, readErr: failed?.status === "error" ? failed.message : null };
}

export function BlueprintShareForm({ workspace, slate, rpc, other, onClose, onBusy, onListingPending }: {
  workspace: string;
  slate: string;
  rpc: WorkspaceRpc;
  /** The way to the other form, at the foot. */
  other: React.ReactNode;
  onClose: () => void;
  /** The dialog owns the busy state so its backdrop stops dismissing mid-write. */
  onBusy: (busy: boolean) => void;
  onListingPending?: () => void;
}) {
  const { versions, version, setVersion, include, setInclude, shares, setRevoked, inspection, readErr } = useCopyReads(rpc, slate);
  const [emails, setEmails] = useState("");
  const [busy, setBusyState] = useState(false);
  const [stepErr, setErr] = useState<string | null>(null);
  const err = stepErr ?? readErr;
  const [published, setPublished] = useState<Published | null>(null);
  const setBusy = useCallback((next: boolean) => { setBusyState(next); onBusy(next); }, [onBusy]);

  const topLevel = inspection === null ? [] : [...new Set(inspection.entries.map((entry) => entry.path.split("/")[0] ?? entry.path))];
  const includes = (name: string) => include === null ? true : include.has(name);

  const toggle = (name: string) => {
    if (name === "package.json") return;
    setInclude((previous) => {
      const next = new Set(previous ?? topLevel);

      if (next.has(name)) next.delete(name); else next.add(name);

      return next;
    });
  };

  const publish = useCallback(() => detach(Effect.gen(function* () {
    if (busy || version === null) return;
    setBusy(true);
    setErr(null);

    return yield* Effect.ensuring(Effect.catchCause(Effect.gen(function* () {
      const made = yield* Effect.promise(async () => publishBlueprint({ workspace, slate, version, include: include === null ? undefined : [...include], emails: emailsOf(emails) }));
      setPublished(made);

      if (made.listing === 'pending') onListingPending?.();
    }), showing(setErr)), Effect.sync(() => {
      setBusy(false);
    }));
  })), [busy, version, emails, workspace, slate, include, setBusy, onListingPending]);

  const unshare = useCallback((share: string) => detach(Effect.gen(function* () {
    setErr(null);

    return yield* Effect.catchCause(Effect.gen(function* () {
      const answer = yield* Effect.promise(async () => revokeShare({ workspace, share }));
      setRevoked((previous) => new Set([...previous, share]));

      if (answer.listing === 'pending') onListingPending?.();
    }), showing(setErr));
  })), [workspace, onListingPending]);

  if (published !== null) {
    const link = `${location.origin}${blueprintPagePath(published.id)}`;

    return (
      <>
        <div className="t-meta space-y-3">
          <Notice tone="success" data-blueprint-published="">
            Published. Anyone with the link can read it and fork a copy.{published.listing === "pending" && " It can take a minute to show in the list."}
          </Notice>
          <div className="flex items-center gap-2">
            <a href={blueprintPagePath(published.id)} className="min-w-0 flex-1 break-all font-mono p-accent-fg" target="_blank" rel="noopener noreferrer">{link}</a>
            <CopyButton variant="secondary" value={link} what="the blueprint link" />
          </div>
          {published.users.length > 0 && <p className="p-text-3">It is in the Drive of {published.users.join(", ")}.</p>}
        </div>
        <div className="flex justify-end"><Button variant="primary" size="md" onClick={onClose}>Done</Button></div>
      </>
    );
  }

  return (
    <>
      <div className="space-y-4">
        <Lead>People get their own copy of the code. Your accounts, chats and data stay with you.</Lead>
        {versions === null && err === null && <div className="flex justify-center py-2"><Loader size="sm" /></div>}
        {versions !== null && versions.length === 0 && <Notice tone="info">Ask your agent to commit this slate first. The copy is made from a committed version.</Notice>}
        {versions !== null && versions.length > 0 && (
          <dl className="space-y-3">
            <Field label="Version">
              <Select label="Version" value={version ?? ""} onChange={(next) => { setVersion(next); setInclude(null); }} disabled={busy}
                options={versions.map((id, index) => ({ value: id, label: index === versions.length - 1 ? `${id} (latest)` : id }))} />
            </Field>
            {inspection !== null && (
              <Field label="Includes">
                <span className="flex flex-wrap gap-2">
                  {topLevel.map((name) => (
                    <ChipToggle key={name} aria-pressed={includes(name)} onClick={() => toggle(name)} disabled={busy || name === "package.json"}
                      className={includes(name) ? undefined : "border-dashed p-text-3"}>
                      <span className="t-mono">{name}</span>
                    </ChipToggle>
                  ))}
                </span>
              </Field>
            )}
            {inspection !== null && inspection.reaches.length > 0 && (
              <Field label="They connect">
                <span className="t-meta block pt-1 p-text-2" data-blueprint-connect>
                  Their own {inspection.reaches.join(", ")}, when they fork it.
                </span>
              </Field>
            )}
          </dl>
        )}
        {inspection !== null && (
          <SecretWarning warnings={inspection.warnings}>
            The copy includes these lines as they are. Remove them before you publish.
          </SecretWarning>
        )}
        <EmailsField value={emails} onChange={setEmails} disabled={busy} placeholder="Add people by email (optional)" />
        <p className="t-meta p-text-3">Anyone with the link can read the code. To fork it, they need a Kinu account.</p>
        {shares.length > 0 && (
          <div className="space-y-2">
            <p className="t-status p-text-3">Published</p>
            <Group list>
              {shares.map((share) => (
                <li key={share.id} data-blueprint-share={share.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="t-meta min-w-0 flex-1 truncate p-text-2">
                    {new Date(share.createdAt).toLocaleDateString()}{share.users.length > 0 ? ` · ${share.users.join(", ")}` : ""}
                  </span>
                  <StopButton onStop={() => unshare(share.id)} disabled={busy} />
                </li>
              ))}
            </Group>
          </div>
        )}
        <Failure message={err} />
      </div>
      <ShareFooter other={other}>
        <Button size="sm" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="primary" size="sm" onClick={() => publish()} busy={busy} disabled={version === null || inspection === null} data-blueprint-publish>
          {busy ? "Publishing…" : "Publish"}
        </Button>
      </ShareFooter>
    </>
  );
}
