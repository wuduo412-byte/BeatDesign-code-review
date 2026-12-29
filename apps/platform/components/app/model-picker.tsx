"use client";

import {GlassSelect} from "@/src/components/liquid-glass/glass-select";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { ProviderLogo } from "@/components/app/provider-logo";
import { compareAtCredits } from "@/lib/cost";
import { freeModelAllowed, isFreeTier, modelGate, planAllows } from "@/lib/plans";
import {
  IMAGE_MODELS,
  MODELS,
  VIDEO_MODELS,
  modelDef,
  type ModelKey,
  type ModelDef,
} from "@/lib/models";

// Marketing chip on a few top models (Higgsfield-style NEW/EXCLUSIVE pills).
export function ModelBadge({ badge }: { badge?: "new" | "exclusive" }) {
  if (!badge) return null;
  return (
    <span
      className={
        "shrink-0 rounded-[5px] px-1.5 py-0.5 font-display text-[9px] font-black uppercase leading-none tracking-[0.06em] " +
        (badge === "new"
          ? "bg-[#c8f04c] text-[#1a2004]"
          : "bg-[#e5487c] text-white")
      }
    >
      {badge}
    </span>
  );
}

// Proper model selector: a control that opens a panel listing each model with
// its tagline and credit price. Models above the user's tier stay visible but
// LOCKED — clicking one routes to /plans (upgrade), never selects.
//
// The panel is PORTALED to <body> and fixed-positioned from the trigger rect —
// the studios' left column is `overflow-y-auto`, which would otherwise clip a
// panel wide enough to show the full model name + badge + price.
export function ModelPicker({
  mode,
  value,
  onChange,
  disabled,
  plan = null,
  isAdmin = false,
  operatedModels,
}: {
  mode: "image" | "video";
  value: ModelKey;
  onChange: (m: ModelKey) => void;
  disabled?: boolean;
  plan?: string | null;
  isAdmin?: boolean;
  operatedModels?: Record<string, ModelDef>;
}) {
  const router = useRouter();
  const keys = operatedModels ? Object.keys(operatedModels) as ModelKey[] : (mode === "image" ? IMAGE_MODELS : VIDEO_MODELS).filter(
    (k) => (MODELS[k] as { enabled?: boolean }).enabled !== false,
  );
  const lookupModel = (k: ModelKey) => operatedModels?.[k] ?? modelDef(k);
  const current = lookupModel(value);

  function isLocked(k: ModelKey): boolean {
    if (isAdmin && !plan) return false; // admin without override sees all open
    // Free tier has a bespoke allow-list (a subset of image models + the three
    // sampler video models), not the paid rank gates.
    if (isFreeTier(plan)) return !freeModelAllowed(k, lookupModel(k));
    const gate = modelGate(lookupModel(k));
    return gate ? !planAllows(plan, gate) : false;
  }

  return <GlassSelect label="模型" value={value} placeholder={current.label} disabled={disabled}
    className="w-full px-3 py-2.5 text-sm" options={keys.map(k=>{
      const def=lookupModel(k);
      return {value:k,label:def.label,description:def.tagline,leading:<span className="size-6 shrink-0"><ProviderLogo logo={def.logo}/></span>,
        detail:isLocked(k)?<span className="inline-flex"><Lock size={14}/> PLUS</span>:<><ModelBadge badge={def.badge}/><s>{compareAtCredits(def.creditsPerUnit)}</s> {def.creditsPerUnit} cr/{def.unit==="second"?"s":"img"}</>};
    })} onValueChange={next=>{const k=next as ModelKey;if(isLocked(k))router.push('/plans');else onChange(k)}}/>;
}
