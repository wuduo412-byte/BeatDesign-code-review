import { APP_NAME } from "@/lib/config";
import { ReportForm } from "@/components/app/report-form";

export const metadata = {
  title: `${APP_NAME} — Report content or abuse`,
};

export default function ReportPage() {
  return (
    <article>
      <h1 className="font-display text-[32px] font-black uppercase tracking-[-0.01em]">
        Report content or abuse
      </h1>
      <p className="mt-2 text-[13px] text-[var(--faint)]">
        Monitored channel — reviewed within 48 hours
      </p>

      <p className="mt-6 text-[14px] leading-relaxed text-[var(--sub)]">
        Use this form to report content on {APP_NAME} that violates our{" "}
        <a
          href="/legal/aup"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          Acceptable Use Policy
        </a>{" "}
        — including non-consensual intimate imagery, deepfakes of a real
        person, child-safety concerns, or copyright infringement. You do not
        need an account to file a report. Reports of content involving minors
        are prioritized ahead of everything else and reported to NCMEC as
        required by law.
      </p>

      <ReportForm />
    </article>
  );
}
