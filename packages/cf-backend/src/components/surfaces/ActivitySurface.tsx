/**
 * Provider-reported figures are labelled `API`; unsourced figures render as an em dash and a reason, never zero.
 * The dollar column (`priceCall`) is a floor when a rate is missing, so it is dimmed and last.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  GaugeIcon, CurrencyDollarIcon, LightningIcon, WarningCircleIcon,
  ClockCounterClockwiseIcon,
} from "@phosphor-icons/react";
import { Loader } from "@/components/ui/Loader";
import { LoadFailure } from "@/components/ui/LoadFailure";
import { useAsyncResource, useReloadWhenMoved, lastValue } from "@/hooks/use-async-resource";
import { fmtTokens, fmtUsd, fmtPct, quotaWindowText, timeAgo, countOf } from "@kinu.run/core";
import type { ActivitySnapshot, CacheHitStats } from "@kinu.run/core";
import { SPEND_SOURCE_DETAIL, SPEND_SOURCE_LABEL, usageTotal } from "@kinu.run/core";
import type {
  AccountSpend, ActivityLogEntry, ContextComposition, ContextPlane, ProducerSpend, SpendSource, WorkspaceSpend,
} from "@kinu.run/core";
import { breakdownView, shareOfMeasured, type BreakdownPlane, type BreakdownRow } from "@kinu.run/core";
import type { WorkspaceRpc } from "@/lib/workspace-rpc";
import { Surface } from "@/components/ui/Surface";
import { Badge } from "@/components/ui/Badge";
import { ShareBar, StackedBar as Stacked, Swatch, type ShareTone } from "@/components/ui/Meter";

/** One accent ramp, not five hues: one quantity split by origin. */
const PLANE_LABEL = {
  system: "System prompt",
  tools: "Tool definitions",
  messages: "Conversation",
  ephemeral: "Live-state blocks",
} satisfies Record<ContextPlane, string>;

const PLANE_ALPHA = {
  system: 1, tools: 0.72, messages: 0.46, ephemeral: 0.26,
} satisfies Record<ContextPlane, number>;

const planeFill = (plane: ContextPlane): string =>
  `color-mix(in srgb, var(--c-accent) ${Math.round(PLANE_ALPHA[plane] * 100)}%, transparent)`;

export interface ActivitySurfaceProps {
  rpc: WorkspaceRpc;
  isStreaming: boolean;
  /** Moves with each context the agent's room says it measured: each recorded step, each admitted request. */
  measured: number;
}

/** Read again as the room says a step was measured, and once more as a turn ends, for what it settled. Never polled. */
export function ActivitySurface({ rpc, isStreaming, measured }: ActivitySurfaceProps) {
  const load = useCallback(() => rpc("getActivitySnapshot", []), [rpc]);
  const { resource, reload } = useAsyncResource(load);
  const snap = lastValue(resource);
  const [turnsEnded, setTurnsEnded] = useState(0);
  const streamed = useRef(isStreaming);

  useEffect(() => {
    if (streamed.current && !isStreaming) setTurnsEnded((ended) => ended + 1);
    streamed.current = isStreaming;
  }, [isStreaming]);

  useReloadWhenMoved(measured + turnsEnded, reload);

  if (snap === null) {
    return resource.status === "error"
      ? <LoadFailure what="the activity snapshot" message={resource.message} onRetry={reload} />
      : <div className="flex justify-center py-8"><Loader size="sm" /></div>;
  }

  return (
    <div className="t-meta flex flex-col gap-6">
      <ContextBlock snap={snap} />
      <CostBlock snap={snap} />
      <CacheBlock cacheHit={snap.telemetry.cacheHit} />
      <LogBlock log={snap.log} />
    </div>
  );
}


function BlockHeader(
  { icon: Icon, title, note }: { icon: React.ComponentType<{ size?: number; className?: string }>; title: string; note?: string },
) {
  return (
    <div className="flex items-baseline gap-2 mb-3">
      <Icon size={13} className="p-accent-fg self-center" />
      <h3 className="t-title p-text">{title}</h3>
      {note && <span className="t-meta p-text-3 ml-auto text-right">{note}</span>}
    </div>
  );
}

function Num(
  { children, className = "", title }:
  { children: React.ReactNode; className?: string; title?: string },
) {
  return <span className={`font-mono tabular-nums ${className}`} title={title}>{children}</span>;
}

function Source({ kind }: { kind: "API" | "local" }) {
  return (
    <Badge
      tone={kind === "API" ? "info" : "neutral"}
      title={kind === "API"
        ? "The provider's own count for this step."
        : "Character counts from the prompt Kinu composed, not provider tokens."}
    >{kind === "API" ? "API" : "Local"}</Badge>
  );
}

function Warning({ children }: { children: React.ReactNode }) {
  return (
    <p className="t-meta flex items-start gap-2 p-warning mt-2">
      <WarningCircleIcon size={12} className="shrink-0 mt-px" />
      <span>{children}</span>
    </p>
  );
}


function servedBy({ modelId, route }: NonNullable<ActivitySnapshot["latest"]>): string {
  const via = route === null ? "" : `via ${route.name ?? "a removed machine"}`;

  return [modelId ?? "", via].filter(Boolean).join(" ");
}

function ContextBlock({ snap }: { snap: ActivitySnapshot }) {
  const { latest, fill } = snap;

  if (fill === null) {
    return (
      <section>
        <BlockHeader icon={GaugeIcon} title="Context" />
        <p className="t-body p-text-3">Nothing has measured this conversation yet. The next turn fills this in.</p>
      </section>
    );
  }

  const step = fill.source === "provider" ? latest : null;
  const cacheRead = step?.usage.cacheRead;
  const windowShare = fill.window !== null && fill.window > 0 ? fill.tokens / fill.window : null;
  const measure = fill.window !== null ? `of ${fmtTokens(fill.window)} tokens` : "tokens";
  const at = new Date(fill.at).toLocaleTimeString();

  return (
    <section>
      <BlockHeader
        icon={GaugeIcon}
        title="Context"
        note={step === null ? `next request · ${at}` : [`step ${step.stepIndex}`, at, servedBy(step)].filter(Boolean).join(" · ")}
      />

      <div className="flex items-end gap-2 mb-1">
        <Num className="t-page-title p-text">{fill.tokens.toLocaleString()}</Num>
        <span className="t-meta p-text-2 pb-px">{measure}</span>
        <span className="ml-auto pb-px"><Source kind={step === null ? "local" : "API"} /></span>
      </div>

      {windowShare !== null ? (
        <>
          <ShareBar share={windowShare} tone={windowTone(windowShare)} />
          <p className="t-meta p-text-3 mt-1">
            {fmtPct(windowShare, 1)} of the window{step === null ? "" : ` · ${cacheRead === undefined
              ? "the provider reported no cache-read count for this step"
              : `${cacheRead.toLocaleString()} of those input tokens were a cache read`}`}
          </p>
        </>
      ) : (
        <p className="t-meta p-text-3 mt-1">Context window unknown.</p>
      )}

      {step !== null && <Breakdown context={step.context} tokens={fill.tokens} />}
    </section>
  );
}

/** A context window reads as a warning from 70% full and as danger from 90%. */
function windowTone(share: number): ShareTone {
  if (share >= 0.9) return "danger";

  return share >= 0.7 ? "warning" : "accent";
}

/** The provider's token count for the step, split across the composed planes by the share of the prompt each holds. */
function Breakdown({ context, tokens }: { context: ContextComposition | null; tokens: number }) {
  if (context === null) {
    return (
      <div className="mt-4">
        <p className="t-body p-text-3">
          This step recorded no breakdown.
        </p>
      </div>
    );
  }

  const { planes, measuredChars, span } = breakdownView(context);
  const share = (chars: number): number => shareOfMeasured(chars, measuredChars) ?? 0;

  return (
    <div className="mt-4">
      <div className="flex items-baseline gap-2 mb-2">
        <h4 className="t-title p-text-2">Where the tokens went</h4>
        <Source kind="API" />
        <span className="t-meta ml-auto p-text-3">
          {tokens.toLocaleString()} tokens
        </span>
      </div>

      <StackedBar planes={planes} span={span} />

      <table className="w-full mt-3 border-collapse">
        <tbody>
          {planes.map((plane) => (
            <PlaneRows key={plane.plane} plane={plane} share={share} tokens={tokens} />
          ))}
        </tbody>
      </table>

      <p className="t-meta p-text-3 mt-3 pt-2 border-t p-border">
        The provider counts tokens for the whole request, not per part, so each row gets the provider&apos;s count
        multiplied by that part&apos;s share of the prompt text Kinu sent.
      </p>
    </div>
  );
}

function StackedBar(
  { planes, span }: { planes: readonly BreakdownPlane[]; span: number },
) {
  return (
    <div>
      <Stacked parts={planes.map((row) => ({
        key: row.plane, share: row.chars / span, fill: planeFill(row.plane),
        title: `${PLANE_LABEL[row.plane]}: ${fmtPct(row.chars / span, 1)} of the prompt`,
      }))} />
      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2">
        {planes.map((row) => (
          <span key={row.plane} className="t-meta flex items-center gap-1 p-text-3">
            <Swatch fill={planeFill(row.plane)} />
            {PLANE_LABEL[row.plane]}
          </span>
        ))}
      </div>
    </div>
  );
}

/** `max-w-0`: the label column gets what the counts leave, so a long label truncates. */
const labelCell = "w-full max-w-0 pr-2";

const countCell = "text-right whitespace-nowrap pl-3";

function PlaneRows({ plane, share, tokens }: { plane: BreakdownPlane; share: (chars: number) => number; tokens: number }) {
  return (
    <>
      <tr className="border-t p-border">
        <td className={`py-1 ${labelCell}`}>
          <span className="flex items-center gap-2">
            <Swatch fill={planeFill(plane.plane)} />
            <span className="t-item p-text truncate">{PLANE_LABEL[plane.plane]}</span>
          </span>
        </td>
        <td className={`py-1 ${countCell}`}><Num className="t-body p-text" title={`${plane.chars.toLocaleString()} characters`}>≈{fmtTokens(Math.round(tokens * share(plane.chars)))}</Num></td>
        <td className={`py-1 ${countCell}`}>
          <Num className="t-body p-text-2">{fmtPct(share(plane.chars), 1)}</Num>
        </td>
      </tr>
      {plane.rows.map((row: BreakdownRow) => (
        <tr key={`${plane.plane}:${row.label}`}>
          <td className={`py-px pl-4 ${labelCell}`}>
            <span className="t-body p-text-3 truncate block" title={row.label}>
              {row.label}
              {row.items > 1 && <span className="p-text-3"> ×{row.items}</span>}
            </span>
          </td>
          <td className={`py-px ${countCell}`}><Num className="t-body p-text-3" title={`${row.chars.toLocaleString()} characters`}>≈{fmtTokens(Math.round(tokens * share(row.chars)))}</Num></td>
          <td className={`py-px ${countCell}`}>
            <Num className="t-body p-text-3">{fmtPct(share(row.chars), 1)}</Num>
          </td>
        </tr>
      ))}
    </>
  );
}


function CostBlock({ snap }: { snap: ActivitySnapshot }) {
  const { telemetry, spend } = snap;
  const priced = telemetry.pricedSteps > 0;

  return (
    <section>
      <BlockHeader
        icon={CurrencyDollarIcon}
        title="Cost"
        note={`${telemetry.steps} steps · window ${telemetry.windowLimit}`}
      />
      {priced ? (
        <div className="flex items-end gap-2">
          <Num className="t-title p-text">{fmtUsd(telemetry.usd)}</Num>
          <span className="t-meta p-text-2 pb-px">
            over {telemetry.pricedSteps} priced steps from this agent&apos;s turns
          </span>
        </div>
      ) : (
        <p className="t-body p-text-3">
          No step of this agent&apos;s turns carried a catalog price.
        </p>
      )}

      {telemetry.unpricedSteps > 0 && (
        <Warning>
          {countOf(telemetry.unpricedSteps, "step")} had no
          models.dev rate and {priced ? "are excluded from the total above" : "cannot be priced"}.
        </Warning>
      )}

      {telemetry.stepsWithoutUsage > 0 && (
        <Warning>
          {countOf(telemetry.stepsWithoutUsage, "step")} reported no
          usage. The token totals below are a floor.
        </Warning>
      )}

      {telemetry.steps > 0 && (
      <dl className="grid grid-cols-4 gap-x-3 gap-y-1 mt-3">
        <Stat label="Input" value={fmtTokens(telemetry.tokens.input)} />
        <Stat label="Cached" value={fmtTokens(telemetry.tokens.cacheRead)} />
        <Stat label="Output" value={fmtTokens(telemetry.tokens.output)} />
        <Stat label="Reasoning" value={fmtTokens(telemetry.tokens.reasoning)} />
      </dl>
      )}

      <WorkspaceSpendBlock spend={spend} />
    </section>
  );
}

/** Producer rows cover the header's window; mission rows cover each label's whole life
 *  (what its cap is enforced against), so the halves do not sum. */
function WorkspaceSpendBlock({ spend }: { spend: WorkspaceSpend }) {
  const { producers, total, coverage } = spend;
  const { reported } = coverage;
  const measuredTokens = usageTotal(total.usage);
  const neurons = total.usage.neurons !== undefined;
  const caveat = spendCaveat(spend);

  return (
    <div className="mt-3 pt-2 border-t p-border">
      <div className="flex items-baseline gap-2 mb-2">
        <h4 className="t-title p-text-2">Workspace spend</h4>
        <span
          className="t-meta ml-auto p-text-3"
          title="Every recorded call in this workspace, summed over the whole log."
        >
          {countOf(coverage.calls, "call")} · whole log
        </span>
      </div>

      {reported === null ? (
        <p className="t-body p-text-3">
          No model call has reported yet. The first call fills these rows.
        </p>
      ) : (
        <>
          <table className="w-full border-collapse">
            <thead>
              <tr className="t-meta p-text-3 uppercase">
                <th className="t-meta text-left pb-1">Producer</th>
                <th
                  className="t-meta text-right pb-1 w-20"
                  title="Input plus output, as the provider reported them. Cache reads are inside input."
                >Tokens</th>
                <th className="t-meta text-right pb-1 w-12" title="Share of the tokens this workspace measured.">Share</th>
                {neurons && (
                  <th
                    className="t-meta text-right pb-1 w-16"
                    title="Cloudflare's billing unit, reported on every Workers AI call."
                  >Neurons</th>
                )}
                <th
                  className="t-meta text-right pb-1 w-16"
                  title="Priced from the models.dev catalog. Absent means unpriced."
                >USD</th>
              </tr>
            </thead>
            <tbody>
              {producers.map((producer) => (
                <tr key={producer.source} className="border-t p-border">
                  <td className="py-1 pr-2">
                    <span className="flex items-baseline gap-1">
                      <span
                        className="t-body p-text truncate"
                        title={SPEND_SOURCE_DETAIL[producer.source]}
                      >{SPEND_SOURCE_LABEL[producer.source]}</span>
                      <span className="t-body p-text-3 shrink-0">×{producer.calls}</span>
                    </span>
                  </td>
                  <SpendCells
                    row={producer} measuredTokens={measuredTokens} neurons={neurons} className="t-body p-text"
                  />
                </tr>
              ))}
              <tr className="border-t p-border">
                <td className="py-1 pr-2">
                  <span className="flex items-baseline gap-1">
                    <span className="t-label p-text">Workspace total</span>
                    <span className="t-body p-text-3 shrink-0">×{total.calls}</span>
                  </span>
                </td>
                <SpendCells
                  row={total} measuredTokens={measuredTokens} neurons={neurons}
                  className="t-label p-text"
                />
              </tr>
            </tbody>
            {spend.missions.length > 0 && (
              <tbody>
                <tr>
                  <th
                    colSpan={neurons ? 5 : 4}
                    className="t-meta text-left pt-3 pb-1 p-text-3 uppercase"
                    title="Each mission's whole life, because a cap is cumulative."
                  >
                    By mission · whole life
                  </th>
                </tr>
                {spend.missions.map((mission) => (
                  <tr key={mission.label} className="border-t p-border">
                    <td className="py-1 pr-2">
                      <span className="flex items-baseline gap-1">
                        <span
                          className="t-body p-text truncate"
                          title={mission.parent === null
                            ? "A top-level mission. Everything it delegates debits it."
                            : `Nested under "${mission.parent}", which every debit here also charges.`}
                        >{mission.label}</span>
                        <span className="t-body p-text-3 shrink-0">×{mission.calls}</span>
                        {mission.exhausted && (
                          <Surface look="clip" as="span" className="px-1 p-badge-danger shrink-0">spent</Surface>
                        )}
                      </span>
                    </td>
                    <td className="py-1 text-right w-20">
                      <Num
                        className="t-body p-text"
                        title={mission.limits.tokens === undefined
                          ? "Metered, uncapped in tokens."
                          : `${mission.remaining.tokens?.toLocaleString() ?? 0} of ${mission.limits.tokens.toLocaleString()} tokens left.`}
                      >{fmtTokens(mission.spent.tokens)}</Num>
                    </td>
                    <td className="py-1 text-right w-12">
                      <Num
                        className="t-body p-text-3"
                        title="This row is cumulative; the total above is a window."
                      >—</Num>
                    </td>
                    {neurons && <td className="py-1 text-right w-16"><Num className="t-body p-text-3">—</Num></td>}
                    <td className="py-1 text-right w-16">
                      <Num
                        className="t-body p-text-2"
                        title={mission.pricing.source === "catalog"
                          ? "Every token priced from the models.dev catalog."
                          : `${mission.pricing.blendedTokens.toLocaleString()} of these tokens used the blended fallback rate, not catalog rates.`}
                      >
                        {fmtUsd(mission.spent.usd)}
                        {mission.limits.usd !== undefined && (
                          <span className="p-text-3"> / {fmtUsd(mission.limits.usd)}</span>
                        )}
                      </Num>
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
            {spend.accounts.length > 0 && (
              <tbody>
                <tr>
                  <th
                    colSpan={neurons ? 5 : 4}
                    className="t-meta text-left pt-3 pb-1 p-text-3 uppercase"
                    title="Each account's calls at API rates from the models.dev catalog; a subscription is billed by its plan instead."
                  >
                    By account · API-equivalent cost
                  </th>
                </tr>
                {spend.accounts.map((row) => (
                  <AccountSpendRow
                    key={`${row.provider ?? ""}@${row.account ?? ""}`}
                    row={row} measuredTokens={measuredTokens} neurons={neurons}
                  />
                ))}
              </tbody>
            )}
          </table>

          <p className="t-meta p-text-3 mt-3 pt-2 border-t p-border">
            <Num className="p-text-2">{fmtPct(reported, reported === 1 ? 0 : 1)}</Num> of the{" "}
            {countOf(coverage.calls, "known call")} reported usage.{" "}
            {reported === 1
              ? "Every call reported usage."
              : `The other ${coverage.calls - coverage.measured} reported none.`}
            {caveat === null
              && " These totals cover the whole log."}
          </p>

          {spend.offTurnShare !== null && (
            <p className="t-meta p-text-3 mt-2">
              <Num className="p-text-2">{fmtPct(spend.offTurnShare, 1)}</Num> of the measured tokens
              went on work outside this agent&apos;s turns. The figure above counts none of it.
            </p>
          )}

          {neurons && (
            <p className="t-meta p-text-3 mt-2">
              Neurons are Cloudflare&apos;s billing unit, reported on every Workers AI call. The
              dollar column is priced from the models.dev catalog, so it is an estimate.
            </p>
          )}

          {caveat !== null && (
            <Warning>
              These totals are a floor: {caveat}.
              {(total.callsWithoutUsage > 0 || total.unpricedCalls > 0) && (
                <>
                  {" "}A trailing <Num className="p-warning">+</Num> means some of that figure&apos;s
                  own calls reported nothing.
                </>
              )}
            </Warning>
          )}
        </>
      )}
    </div>
  );
}

function AccountSpendRow(
  { row, measuredTokens, neurons }: { row: AccountSpend; measuredTokens: number | undefined; neurons: boolean },
) {
  const now = Date.now();

  return (
    <tr className="border-t p-border">
      <td className="py-1 pr-2">
        <span className="flex items-baseline gap-1">
          <span className="t-body p-text truncate">
            {row.provider === null ? "No account recorded" : `${row.provider} · ${row.account ?? ""}`}
          </span>
          <span className="t-body p-text-3 shrink-0">×{row.calls}</span>
        </span>
        {row.quota !== undefined && (
          <span className="t-meta block p-text-3" title={`As the provider reported it ${timeAgo(row.quota.at)}.`}>
            {row.quota.windows.map((window) => quotaWindowText(window, now)).join(" · ")}
          </span>
        )}
      </td>
      <SpendCells row={row} measuredTokens={measuredTokens} neurons={neurons} className="t-body p-text" />
    </tr>
  );
}

function spendCaveat(spend: WorkspaceSpend): string | null {
  const { total, coverage } = spend;
  const clauses: string[] = [];

  if (coverage.silent.length > 0) {
    clauses.push(`nothing at all was measured from ${sourceList(coverage.silent)}`);
  }

  if (coverage.partial.length > 0) {
    clauses.push(`only some calls from ${sourceList(coverage.partial)} were measured`);
  }

  if (total.unpricedCalls > 0) {
    clauses.push(`${countOf(total.unpricedCalls, "measured call")} carried no models.dev rate`);
  }

  return clauses.length === 0 ? null : clauses.join("; ");
}

const shareOfTokens = (tokens: number | undefined, measured: number | undefined): number | null =>
  tokens === undefined || measured === undefined || measured === 0 ? null : tokens / measured;

/** `className` is deliberately not applied to the dollar cell: a derived figure reads quieter. */
function SpendCells(
  { row, measuredTokens, neurons, className }: {
    row: Omit<ProducerSpend, "source">;
    measuredTokens: number | undefined;
    neurons: boolean;
    className: string;
  },
) {
  const tokens = usageTotal(row.usage);
  const unpriced = usdNote(row);

  return (
    <>
      <td className="py-1 text-right w-20">
        <Num
          className={className}
          title={countNote(tokens, row, "No call here reported an input or output count.")}
        >
          {fmtTokens(tokens)}
          {tokens !== undefined && row.callsWithoutUsage > 0 && <Floor />}
        </Num>
      </td>
      <td className="py-1 text-right w-12">
        <Num className="t-body p-text-2">{fmtPct(shareOfTokens(tokens, measuredTokens), 1)}</Num>
      </td>
      {neurons && (
        <td className="py-1 text-right w-16">
          <Num
            className={className}
            title={countNote(
              row.usage.neurons, row,
              "No call from this producer reported neurons.",
            )}
          >
            {fmtTokens(row.usage.neurons)}
            {row.usage.neurons !== undefined && row.callsWithoutUsage > 0 && <Floor />}
          </Num>
        </td>
      )}
      <td className="py-1 text-right w-16">
        <Num className="t-body p-text-2" title={unpriced}>
          {row.usd === undefined ? "—" : fmtUsd(row.usd)}
          {row.usd !== undefined && unpriced !== undefined && <Floor />}
        </Num>
      </td>
    </>
  );
}

function Floor() {
  return <span className="p-warning">+</span>;
}

function countNote(
  value: number | undefined, row: Omit<ProducerSpend, "source">, missing: string,
): string | undefined {
  if (value === undefined) {
    return row.callsWithoutUsage === row.calls
      ? `The provider reported no usage for these ${row.calls} calls.`
      : missing;
  }

  return row.callsWithoutUsage === 0
    ? undefined
    : `${row.callsWithoutUsage} of ${row.calls} calls reported no usage, so this count is a floor.`;
}

function usdNote(row: Omit<ProducerSpend, "source">): string | undefined {
  const gaps: string[] = [];

  if (row.unpricedCalls > 0) gaps.push(`${row.unpricedCalls} carried no models.dev rate`);

  if (row.callsWithoutUsage > 0) gaps.push(`${row.callsWithoutUsage} reported no usage to price`);

  if (gaps.length === 0) return undefined;
  const missing = `Of ${row.calls} calls, ${gaps.join(" and ")}.`;

  return row.usd === undefined ? `${missing} Unpriced.` : `${missing} This figure is a floor.`;
}

/** From the one label map, so a producer added to `SPEND_SOURCES` gets its name. */
const sourceList = (sources: readonly SpendSource[]): string =>
  sources.map((source) => SPEND_SOURCE_LABEL[source]).join(", ");

function Stat({ label, value, size = "normal" }: { label: string; value: string; size?: "normal" | "small" }) {
  return (
    <div>
      <dt className="t-meta p-text-3 uppercase">{label}</dt>
      <dd><Num className={size === "small" ? "t-meta p-text-2" : "t-body p-text"}>{value}</Num></dd>
    </div>
  );
}


export function CacheBlock({ cacheHit }: { cacheHit: CacheHitStats }) {
  return (
    <section>
      <BlockHeader
        icon={LightningIcon}
        title="Prompt cache"
        note={countOf(cacheHit.samples, "sampled step")
          + (cacheHit.warms > 0 ? ` · warmed ${cacheHit.warms}` : "")}
      />
      {cacheHit.samples === 0 ? (
        <p className="t-body p-text-3">
          No step in the window reported both an input count and a cache-read count, so there is no
          hit rate.
        </p>
      ) : (
        <>
          <dl className="mb-3">
            <dt className="t-meta p-text-3 uppercase">EMA</dt>
            <dd><Num className="t-page-title p-text">{fmtPct(cacheHit.ema, 1)}</Num></dd>
          </dl>
          <dl className="grid grid-cols-4 gap-x-3 gap-y-1">
            <Stat label="Last" value={fmtPct(cacheHit.last, 1)} />
            <Stat label="Mean" value={fmtPct(cacheHit.mean, 1)} />
            <Stat label="p95" value={fmtPct(cacheHit.p95, 1)} size="small" />
            <Stat label="p99" value={fmtPct(cacheHit.p99, 1)} size="small" />
          </dl>
          <p className="t-meta p-text-3 mt-2">
            Cached input over total input, per step. Cached tokens are a subset of the billed input.
            The EMA weights recent steps at α={cacheHit.emaAlpha}. The mean, p95 and p99 cover the
            {" "}{countOf(cacheHit.samples, "retained step")}
            {cacheHit.warms > 0
              ? `, and exclude the ${cacheHit.warms} idle refresh${cacheHit.warms === 1 ? "" : "es"} that kept the prefix warm`
              : ""}.
          </p>
        </>
      )}
    </section>
  );
}


/** `elapsedMs` is 0 when no turn was in flight, so zero renders as an em dash, not 0 ms. */
export function LogBlock({ log }: { log: readonly ActivityLogEntry[] }) {
  const rows: React.ReactNode[] = [];

  for (let i = log.length - 1; i >= 0; i -= 1) {
    const row = log[i];

    rows.push(<LogRow key={`${String(row.createdAt)}:${String(i)}`} row={row} />);
  }

  return (
    <section>
      <BlockHeader
        icon={ClockCounterClockwiseIcon}
        title="Activity log"
        note={log.length === 0 ? undefined
          : `${countOf(log.length, "row")} · newest first`}
      />
      {log.length === 0 ? (
        <p className="t-body p-text-3">
          Nothing has been logged yet. The first turn starts the log.
        </p>
      ) : (
        // A list that scrolls on its own takes the focus, so a keyboard can scroll it too.
        <Surface look="panel" as="ol" tabIndex={0} aria-label="Activity log, newest first" className="max-h-72 overflow-y-auto m-0 list-none p-0">
          {rows}
        </Surface>
      )}
    </section>
  );
}

function LogRow({ row }: { row: ActivityLogEntry }) {
  const outsideTurn = row.elapsedMs === 0;

  return (
    <li className="flex items-baseline gap-2 px-2 py-1 border-b p-border last:border-0">
      <Num className="t-meta p-text-3 shrink-0">
        {new Date(row.createdAt).toLocaleTimeString()}
      </Num>
      <span className="t-meta t-mono p-text shrink-0">{row.event}</span>
      {row.detail === null ? null : (
        <span className="t-meta p-text-3 min-w-0 flex-1 truncate" title={row.detail}>
          {row.detail}
        </span>
      )}
      <Num
        className={`t-meta shrink-0 ${row.detail === null ? "ml-auto" : ""}  ${outsideTurn ? "p-text-3" : "p-text-2"}`}
        title={outsideTurn
          ? "Written outside a turn, so there is no elapsed time to report."
          : "Milliseconds into the turn that wrote this row."}
      >{outsideTurn ? "—" : `${String(row.elapsedMs)} ms`}</Num>
    </li>
  );
}
