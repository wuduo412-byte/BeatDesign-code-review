"use client";

import Link from "next/link";
import { SignOutButton } from "@/components/app/sign-out-button";
import { PastDueModal } from "@/components/app/past-due-modal";
import { UploadConsentHost } from "@/components/app/upload-consent";
import { usePathname } from "next/navigation";
import { CreditCard, LogOut, Settings, Shield, Zap } from "lucide-react";
import { ModelBadge } from "@/components/app/model-picker";
import { ProviderLogo } from "@/components/app/provider-logo";
import { APP_NAME } from "@/lib/config";
import { PLANS } from "@/lib/plans";
import {
  IMAGE_MODELS,
  MODELS,
  VIDEO_MODELS,
  modelDef,
  type ModelKey,
} from "@/lib/models";

type NavItem = {
  href: string;
  label: string;
  menu?: readonly ModelKey[]; // hover mega-menu of models
  isNew?: boolean; // Higgsfield-style NEW pill on the nav item
  soon?: boolean; // shipped-but-parked: shown, badged COMING SOON, not clickable
};

const NAV: NavItem[] = [
  { href: "/explore", label: "Explore" },
  { href: "/image", label: "Image", menu: IMAGE_MODELS },
  { href: "/video", label: "Video", menu: VIDEO_MODELS },
  { href: "/film", label: "Film Studio", soon: true },
  { href: "/ugc", label: "UGC Lab", soon: true },
  { href: "/flows", label: "Flows", isNew: true },
  { href: "/upscale", label: "Upscale" },
  { href: "/gallery", label: "Gallery" },
];

function ModelMenu({ href, models }: { href: string; models: readonly ModelKey[] }) {
  return (
    <div className="invisible absolute left-0 top-full hidden lg:block z-30 pt-2 opacity-0 transition-[opacity,visibility] duration-150 group-hover:visible group-hover:opacity-100">
      <div
        className="w-[380px] overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--popover)] p-1.5"
        style={{ boxShadow: "var(--shadow)" }}
      >
        {models.map((k) => {
          const m = MODELS[k];
          return (
            <Link
              key={k}
              href={`${href}?model=${k}`}
              className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 transition-colors hover:bg-[var(--inset)]"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-[#ece9e2]">
                <ProviderLogo logo={m.logo} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--ink)]">
                  <span className="whitespace-nowrap">{m.label}</span>
                  <ModelBadge badge={modelDef(k).badge} />
                </span>
                <span className="block truncate text-[12px] text-[var(--sub)]">
                  {m.tagline}
                </span>
              </span>
              <span className="shrink-0 whitespace-nowrap text-[12px] text-[var(--faint)]">
                {m.creditsPerUnit} cr/{m.unit === "second" ? "s" : "img"}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function ProfileMenu({
  email,
  isAdmin,
  balance = 0,
  plan = null,
}: {
  email: string | null;
  isAdmin: boolean;
  balance?: number;
  plan?: string | null;
}) {
  const initial = (email ?? "?").charAt(0).toUpperCase();
  const planLabel = plan
    ? `${plan.charAt(0).toUpperCase()}${plan.slice(1)} Plan`
    : "No subscription";
  const monthly =
    plan && PLANS[plan as keyof typeof PLANS]
      ? PLANS[plan as keyof typeof PLANS].creditsMonthly
      : 1000;
  const dots = 24;
  const filled = Math.max(
    0,
    Math.min(dots, Math.round((balance / Math.max(monthly, 1)) * dots)),
  );
  const item =
    "flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--inset)]";
  return (
    <div className="group relative">
      <button data-glass-action="menu"
        type="button"
        aria-haspopup="menu"
        title={email ?? undefined}
        className="grid size-9 place-items-center rounded-full border border-[var(--line-strong)] bg-[var(--secondary)] font-display text-[14px] font-extrabold text-[var(--brand)]"
      >
        {initial}
      </button>
      <div className="invisible absolute right-0 top-full z-30 pt-2 opacity-0 transition-[opacity,visibility] duration-150 group-hover:visible group-hover:opacity-100">
        <div
          className="w-64 overflow-hidden rounded-[var(--r-card)] border border-[var(--line)] bg-[var(--popover)] p-1.5"
          style={{ boxShadow: "var(--shadow)" }}
        >
          <div className="border-b border-[var(--line)] px-3 pb-2.5 pt-2">
            <p className="truncate text-[13px] font-medium text-[var(--ink)]">
              {email}
            </p>
            <p className="text-[12px] text-[var(--faint)]">{planLabel}</p>
          </div>
          <div className="border-b border-[var(--line)] px-3 py-2.5">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[13px] font-semibold">Credits</span>
              <span className="font-display text-[13px] font-bold text-[var(--ink)]">
                {balance.toLocaleString()}{" "}
                <span className="font-sans text-[12px] font-normal text-[var(--faint)]">
                  left
                </span>
              </span>
            </div>
            <div className="flex gap-[3px]">
              {Array.from({ length: dots }, (_, i) => (
                <span
                  key={i}
                  className={
                    "h-[7px] flex-1 rounded-full " +
                    (i < filled ? "bg-[var(--brand)]" : "bg-[var(--inset)]")
                  }
                />
              ))}
            </div>
            <Link
              href="/plans#topups"
              className="mt-2.5 flex items-center justify-between rounded-[10px] px-1 py-1 transition-colors hover:bg-[var(--inset)]"
            >
              <span className="flex items-center gap-2 text-[13px] font-medium">
                <Zap className="size-4 text-[var(--brand)]" />
                Top-up credits
              </span>
              <span className="rounded-full bg-[var(--brand)] px-3 py-1 text-[12px] font-bold text-[var(--brand-ink)]">
                Get
              </span>
            </Link>
          </div>
          <div className="pt-1.5">
            <Link href="/settings" className={item}>
              <Settings className="size-4 text-[var(--sub)]" />
              Settings
            </Link>
            {isAdmin && (
              <Link href="/admin" className={item}>
                <Shield className="size-4 text-[var(--sub)]" />
                Admin
              </Link>
            )}
            <a href="/api/billing/portal" className={item}>
              <CreditCard className="size-4 text-[var(--sub)]" />
              Manage subscription
            </a>
            <div className="mt-1 border-t border-[var(--line)] pt-1">
              <SignOutButton className={item} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// Full-width glass top bar: wordmark + nav (with hover model menus on
// Image/Video) left; balance, theme and the profile menu right.
export function AppBar({
  email,
  balance,
  showAccount = true,
  isAdmin = false,
  plan = null,
}: {
  email: string | null;
  balance: number;
  showAccount?: boolean;
  isAdmin?: boolean;
  plan?: string | null;
}) {
  const pathname = usePathname();
  // Inside Flows the canvas has its own floating toolbar — hover mega-menus
  // would overlap it, so they're disabled there.
  const onFlows = pathname.includes("/flows");

  return (
    <>
      {showAccount && <PastDueModal />}
      {showAccount && <UploadConsentHost />}
    <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[var(--glass)] backdrop-blur-xl backdrop-saturate-150">
      <div className="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3 lg:px-8">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-5 gap-y-2">
          <Link
            href="/explore"
            className="font-display text-[19px] font-black uppercase tracking-[-0.03em]"
          >
            {APP_NAME}
          </Link>
          {showAccount && (
            <nav aria-label="创作导航" className="flex min-w-0 flex-wrap items-center gap-0.5">
              {NAV.map((n) => {
                const active =
                  pathname === n.href || pathname.startsWith(n.href + "/");
                // Parked feature: rendered as a dead <span>, never a <Link>, so
                // there is no href to click, middle-click, or prefetch.
                const link = n.soon ? (
                  <span
                    aria-disabled="true"
                    title="Coming soon"
                    className="inline-flex cursor-default select-none items-center gap-1.5 rounded-[8px] px-[13px] py-2 text-[13px] font-semibold text-[var(--faint)]"
                  >
                    {n.label}
                    <span className="rounded-[5px] bg-[var(--inset)] px-1.5 py-0.5 font-display text-[9px] font-black uppercase leading-none tracking-[0.06em] text-[var(--faint)] ring-1 ring-[var(--line-strong)]">
                      Soon
                    </span>
                  </span>
                ) : (
                  <Link
                    href={n.href}
                    className={[
                      "inline-flex items-center gap-1.5 rounded-[8px] px-[13px] py-2 text-[13px] font-semibold transition-colors",
                      active
                        ? "bg-[var(--secondary)] text-[var(--ink)]"
                        : "text-[var(--sub)] hover:text-[var(--ink)]",
                    ].join(" ")}
                  >
                    {n.label}
                    {n.isNew && (
                      <span className="rounded-[5px] bg-[#c8f04c] px-1.5 py-0.5 font-display text-[9px] font-black uppercase leading-none tracking-[0.06em] text-[#1a2004]">
                        New
                      </span>
                    )}
                  </Link>
                );
                return n.menu && !onFlows ? (
                  <div key={n.href} className="group relative">
                    {link}
                    <ModelMenu href={n.href} models={n.menu} />
                  </div>
                ) : (
                  <div key={n.href}>{link}</div>
                );
              })}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-3">
          {showAccount && (
            <span className="relative">
              <Link
                href="/plans"
                className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand)] px-[18px] py-[9px] text-[13px] font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--brand-press)]"
              >
                <Zap className="size-3.5" />
                Upgrade
              </Link>
              <span className="pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-[5px] bg-[#e5487c] px-1.5 py-0.5 font-display text-[9px] font-bold tracking-[0.04em] text-white">
                40% OFF
              </span>
            </span>
          )}
          {showAccount && (
            <ProfileMenu email={email} isAdmin={isAdmin} balance={balance} plan={plan} />
          )}
        </div>
      </div>
    </header>
    </>
  );
}
