/** The themes as tiles, each a page in miniature: what a person picks for themselves, and an admin for everyone who has not. */
import type { ReactNode } from "react";
import { THEME_LABELS, THEME_NAMES, type ThemeName } from "@kinu.run/core";
import { Choices } from "@/components/ui/Choices";
import { ThemeSwatch } from "@/components/ui/ThemeSwatch";
import { useTheme } from "@/hooks/use-theme";

export function ThemeChoices({ label, value, disabled, onChange }: { label: string; value: ThemeName; disabled: boolean; onChange: (theme: ThemeName) => void }): ReactNode {
  const { mode } = useTheme();

  return (
    <Choices tiles label={label} marker="data-theme-choice" value={value} disabled={disabled} onChange={onChange}
      options={THEME_NAMES.map((theme) => ({
        id: theme,
        label: THEME_LABELS[theme],
        // The swatch shows what it is: no line describes it (design review 2026-10-20, F6).
        picture: <ThemeSwatch theme={theme} mode={mode} />,
        aside: value === theme ? <span className="t-meta p-accent-fg">In use</span> : undefined,
      }))} />
  );
}
