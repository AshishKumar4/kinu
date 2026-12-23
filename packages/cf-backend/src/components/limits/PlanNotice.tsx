/** A model the person's Cloudflare plan cannot run, said where they meet it: setup's model step, or the turn it stopped. */
import type { ReactNode } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { CLOUDFLARE_PLANS_URL } from "@kinu.run/core";
import { buttonClass } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";

export function PlanNotice({ children, other }: { children: ReactNode; /** The way to a model that runs. */ other: ReactNode }) {
  return (
    <Notice tone="warning" className="my-1" data-plan-notice="">
      {children}
      <span className="mt-2 flex flex-wrap items-center gap-2">
        <a href={CLOUDFLARE_PLANS_URL} target="_blank" rel="noopener noreferrer" className={buttonClass({ size: "sm" })}>
          Upgrade Cloudflare<ArrowSquareOutIcon size={12} />
        </a>
        {other}
      </span>
    </Notice>
  );
}
