/** What everyone who has picked no theme wears, on every surface and signed out: the admin's to set. */
import { useState, type ReactNode } from "react";
import type { ThemeName } from "@kinu.run/core";
import { act, fetchPlatformLook, type Said } from "@/lib/control-api";
import { useLabelledStep } from "@/hooks/use-labelled-step";
import { ThemeChoices } from "@/components/account/ThemeChoices";
import { Notice } from "@/components/ui/Notice";
import { Panel, SectionHeader, useControlRead } from "./panels";

export function LookView(): ReactNode {
  const { load, reload } = useControlRead(fetchPlatformLook);

  return (
    <div className="space-y-3">
      <SectionHeader title="Default theme" hint="For everyone who has not picked one, signed out too. It reaches every place within five minutes." onRefresh={reload} />
      <Panel load={load}>{({ theme }) => <DefaultTheme now={theme} />}</Panel>
    </div>
  );
}

function DefaultTheme({ now }: { now: ThemeName }): ReactNode {
  const [theme, setTheme] = useState(now);
  const [said, setSaid] = useState<Said | null>(null);
  const step = useLabelledStep();
  const shown = step.error === null ? said : { done: false, text: step.error };

  const choose = (next: ThemeName): void => step.run(next, async () => {
    const answer = await act({ action: "platform.theme", theme: next });

    setSaid(answer);

    if (answer.done) setTheme(next);
  });

  return (
    <div className="space-y-3">
      <ThemeChoices label="Default theme" value={theme} disabled={step.busy !== null} onChange={choose} />
      {shown?.done === false && <Notice tone="danger">{shown.text}</Notice>}
    </div>
  );
}
