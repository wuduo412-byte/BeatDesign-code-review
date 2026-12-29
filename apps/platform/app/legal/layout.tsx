import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export default function LegalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen text-[var(--ink)]">
      <div className="mx-auto max-w-[760px] px-5 py-14">
        <header className="mb-12 flex flex-wrap items-baseline justify-between gap-4">
          <Link
            href="/"
            className="font-display text-[15px] font-black uppercase tracking-[0.02em]"
          >
            {APP_NAME}
          </Link>
          <nav className="flex gap-5 text-[13px] text-[var(--sub)]">
            <Link href="/legal/terms" className="hover:text-[var(--ink)]">
              Terms of Service
            </Link>
            <Link href="/legal/privacy" className="hover:text-[var(--ink)]">
              Privacy Policy
            </Link>
            <Link href="/legal/aup" className="hover:text-[var(--ink)]">
              Acceptable Use
            </Link>
          </nav>
        </header>

        {children}

        <footer className="mt-16 border-t border-[var(--line)] pt-6 text-[13px] text-[var(--faint)]">
          © 2026 {APP_NAME} — All rights reserved.
        </footer>
      </div>
    </div>
  );
}
