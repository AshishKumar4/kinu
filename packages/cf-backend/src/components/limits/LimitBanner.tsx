/**
 * One bar across the top of every page when one of a free account's limits is near its end (the owner's board, warn
 * A), until it is dismissed for that limit: its own slot above the page, not a Notice inside one.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CloudIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { calendarDay, shownBytes, type LimitReading, type LimitsReport } from "@kinu.run/core";
import { detachPromise } from "@kinu.run/core/obs";
import { getLimits, onLimitsChanged } from "@/lib/limits-api";
import { Surface } from "@/components/ui/Surface";
import { Button, buttonClass } from "@/components/ui/Button";
import { settingsPath } from "@/components/SettingsRail";
import { AllowWorkersAi, shownReadings, WORKERS_AI_IS_YOURS } from "./limit-words";
import { readStored, writeStored } from "@kinu.run/core/web/stored";

/** How often the bar reads the limits again while the app stays open, beside every focus of the window. */
const READ_EVERY_MS = 5 * 60_000;

const DISMISSED = "kinu.limit-banner.dismissed";

/** A dismissal holds for one limit at one stage (near, then reached) of one period: a new period or stage shows again. */
function dismissalKey(reading: LimitReading): string {
  return `${reading.id}:${String(reading.resetsAt ?? "fixed")}:${reading.reached ? "reached" : "near"}`;
}

function dismissed(): ReadonlySet<string> {
  const stored = readStored(DISMISSED);

  return new Set(stored === null ? [] : stored.split("\n"));
}

/** The bar's words for a limit near or at its end, as the board says them. */
function bannerText(reading: LimitReading): string {
  switch (reading.id) {
    case "workspaces":
      return reading.reached
        ? `You have all ${String(reading.limit)} free workspaces. They all keep working; remove one to start another.`
        : `You've used ${String(reading.used)} of your ${String(reading.limit)} free workspaces.`;
    case "computer_hours":
      return `You've used ${String(Math.floor(reading.used / 3600))} of this month's ${String(reading.limit / 3600)} computer hours. It starts again ${calendarDay(reading.resetsAt ?? Date.now())}.`;
    case "stored_bytes":
      return `Your storage is ${shownBytes(reading.used)} of ${shownBytes(reading.limit)}.`;
    case "computers_running":
      return "Your free computer is running.";
  }
}

/** The first near limit not yet dismissed. */
function shown(report: LimitsReport | null, hidden: ReadonlySet<string>): LimitReading | null {
  if (report === null) return null;

  return shownReadings(report).find((reading) => reading.near && !hidden.has(dismissalKey(reading))) ?? null;
}

/** The question's own dismissal: the turn it stops asks again where its answer would have gone. */
const ASK_DISMISSED = "own_workers_ai";

export function LimitBanner() {
  const [report, setReport] = useState<LimitsReport | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(dismissed);

  const read = useCallback(() => detachPromise(async () => {
    const [answer] = await Promise.allSettled([getLimits()]);

    // A read that failed shows nothing: the bar is a courtesy, and Settings › Usage says why it could not read.
    if (answer.status === "fulfilled") setReport(answer.value);
  }), []);

  useEffect(() => {
    read();
    const every = window.setInterval(read, READ_EVERY_MS);
    const onFocus = () => { read(); };

    const unlisten = onLimitsChanged(setReport);
    window.addEventListener("focus", onFocus);

    return () => {
      unlisten();
      window.clearInterval(every);
      window.removeEventListener("focus", onFocus);
    };
  }, [read]);

  const dismiss = (key: string) => {
    const next = new Set(hidden).add(key);

    writeStored(DISMISSED, [...next].join("\n"));
    setHidden(next);
  };

  if (report?.asksWorkersAi === true && !hidden.has(ASK_DISMISSED)) {
    return (
      <Surface look="wash" className="t-meta flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 p-text" data-workers-ai-ask="" role="status">
        <CloudIcon size={14} className="shrink-0 p-warning" />
        <span className="min-w-0 flex-1 basis-64">{WORKERS_AI_IS_YOURS}</span>
        <Link to={settingsPath("models")} className={buttonClass({ variant: "ghost", size: "sm" })}>Use another model</Link>
        <AllowWorkersAi />
        <Button variant="ghost" size="sm" icon={<XIcon size={14} />} aria-label="Dismiss" onClick={() => dismiss(ASK_DISMISSED)} />
      </Surface>
    );
  }

  const reading = shown(report, hidden);

  if (reading === null) return null;

  return (
    <Surface look="wash" className="t-meta flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 p-text" data-limit-banner={reading.id} role="status">
      <WarningIcon size={14} className={`shrink-0 ${reading.reached ? "p-danger" : "p-warning"}`} />
      <span className="min-w-0 flex-1">{bannerText(reading)}</span>
      <Link to={settingsPath("usage")} className="p-accent-fg underline underline-offset-2">See usage</Link>
      <Button variant="ghost" size="sm" icon={<XIcon size={14} />} aria-label="Dismiss" onClick={() => dismiss(dismissalKey(reading))} />
    </Surface>
  );
}
