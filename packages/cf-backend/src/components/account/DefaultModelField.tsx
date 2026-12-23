import { useEffect, useState } from "react";
import { Loader } from "@/components/ui/Loader";
import { retargetedTier, specProvider, specWithoutAccount, WORKERS_AI_PROVIDER_ID, type ModelMenuResponse, type ProfileCatalogEnvelope } from "@kinu.run/core";
import { useLabelledStep } from "@/hooks/use-labelled-step";
import { ModelPicker } from "@/components/ModelPicker";
import { Button } from "@/components/ui/Button";
import { CardSlot } from "@/components/ui/CardSlot";
import { PlanNotice } from "@/components/limits/PlanNotice";
import { getProfileCatalog, listAvailableModels, testModel, updateProfileCatalog } from "@/lib/user-api";
import { lastValue, useAsyncResource } from "@/hooks/use-async-resource";
import { detachPromise } from "@kinu.run/core/obs";

/**
 * Whether the person's Cloudflare plan refuses `model`, tried once with one word as the model is chosen: Cloudflare says
 * which plan an account is on nowhere else. Tried again as they come back to the page, where they may have upgraded.
 */
function useStoppedByPlan(model: string | null): boolean {
  const [stopped, setStopped] = useState<string | null>(null);

  useEffect(() => {
    if (model === null || specProvider(model) !== WORKERS_AI_PROVIDER_ID) return undefined;
    const leaving = new AbortController();

    const ask = () => detachPromise(async () => {
      const [answer] = await Promise.allSettled([testModel(model, leaving.signal)]);

      // Any other failure is the picker's own test, or the first message, to say.
      if (leaving.signal.aborted || answer.status === "rejected") return;
      const refused = !answer.value.ok && answer.value.failure === "plan";

      setStopped(refused ? model : null);
      window.removeEventListener("focus", ask);

      if (refused) window.addEventListener("focus", ask, { signal: leaving.signal });
    });

    ask();

    return () => { leaving.abort(); };
  }, [model]);

  return model !== null && stopped === model;
}

/** @param onStopped Told whether the chosen model cannot run, so setup goes no further with it. */
export function DefaultModelField({ onStopped, onConnect }: { onStopped: (stopped: boolean) => void; onConnect: () => void }) {
  const catalog = useAsyncResource(getProfileCatalog);
  const menu = useAsyncResource(listAvailableModels);
  const { busy, error, run } = useLabelledStep();
  const saving = busy !== null;
  const reloadCatalog = catalog.reload;
  const reloadMenu = menu.reload;
  const publish = catalog.set;
  const stopped = useStoppedByPlan(lastValue(catalog.resource)?.catalog.tiers.default.model ?? null);

  useEffect(() => {
    onStopped(stopped);

    return () => { onStopped(false); };
  }, [stopped, onStopped]);

  const choose = (envelope: ProfileCatalogEnvelope, listing: ModelMenuResponse, model: string): void => {
    const declared = listing.models.find((entry) => entry.spec === specWithoutAccount(model))?.reasoningEfforts;
    const tiers = { ...envelope.catalog.tiers, default: retargetedTier(envelope.catalog.tiers.default, model, declared) };

    run("save", async () => publish(await updateProfileCatalog({ ...envelope.catalog, tiers }, envelope.version)));
  };

  const retry = () => { reloadCatalog(); reloadMenu(); };

  return (
    <CardSlot resource={catalog.resource} what="your default model" onRetry={retry}>
      {(envelope) => (
        <CardSlot resource={menu.resource} what="your connected models" onRetry={retry}>
          {(models) => (models.models.length === 0 ? (
            <p className="t-body p-text-3" data-default-model="none">
              No models yet. Connect a provider in the step before and its models show up here.
            </p>
          ) : (
            <div className="space-y-3" data-default-model={envelope.catalog.tiers.default.model}>
              {stopped && (
                <PlanNotice other={<Button variant="ghost" size="sm" onClick={onConnect}>Connect a provider</Button>}>
                  Your Cloudflare plan can&apos;t run this model. Pick another one below, connect ChatGPT, Claude or an API key, or upgrade
                  to Workers Paid ($5 a month, plus what you use).
                </PlanNotice>
              )}
              <ModelPicker models={models.models} failures={models.failures} accounts={models.accounts}
                value={envelope.catalog.tiers.default.model} onChange={(model) => choose(envelope, models, model)}
                label="Default model" className="w-full" disabled={saving} />
              <p className="t-meta p-text-3 flex items-center gap-2">
                {saving && <Loader size="sm" />}
                {saving ? "Saving…" : "Every new workspace starts on this model. You can change it per workspace, or later in settings."}
              </p>
              {error && <p className="t-meta p-danger">{error}</p>}
            </div>
          ))}
        </CardSlot>
      )}
    </CardSlot>
  );
}
