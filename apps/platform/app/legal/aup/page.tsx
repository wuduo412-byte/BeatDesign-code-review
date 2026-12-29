import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export const metadata = {
  title: `${APP_NAME} — Acceptable Use Policy`,
};

export default function AupPage() {
  return (
    <article>
      <h1 className="font-display text-[32px] font-black uppercase tracking-[-0.01em]">
        Acceptable Use Policy
      </h1>
      <p className="mt-2 text-[13px] text-[var(--faint)]">
        Effective date: July 10, 2026
      </p>

      <p className="mt-6 text-[14px] leading-relaxed text-[var(--sub)]">
        This Acceptable Use Policy (&quot;AUP&quot;) sets hard limits on what
        may be created, uploaded, or done on {APP_NAME}. It is part of our{" "}
        <Link
          href="/legal/terms"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          Terms of Service
        </Link>
        . These rules are strict on purpose. If you are unsure whether
        something is allowed, assume it is not and ask us first via our
        monitored{" "}
        <a
          href="/legal/report"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          report form
        </a>
        .
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        Prohibited content and conduct
      </h2>

      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--sub)]">
        <li>
          <strong className="text-[var(--ink)]">
            Child sexual abuse material (CSAM) or any sexualized depiction of
            minors.
          </strong>{" "}
          Zero tolerance. This includes any content — real, generated, drawn,
          or stylized — that sexualizes anyone who is, or appears to be, under
          18. Violations result in an immediate permanent ban and are reported
          to the National Center for Missing &amp; Exploited Children (NCMEC)
          as required by law.
        </li>
        <li>
          <strong className="text-[var(--ink)]">
            NSFW and sexually explicit content.
          </strong>{" "}
          Pornography, explicit nudity, and depictions of sexual acts are not
          permitted on this platform at all, for any subject, generated or
          uploaded.
        </li>
        <li>
          <strong className="text-[var(--ink)]">
            Non-consensual intimate imagery.
          </strong>{" "}
          Creating, requesting, or uploading intimate or sexualized imagery of
          any real person without their consent is absolutely banned and is a
          federal crime in the United States.
        </li>
        <li>
          <strong className="text-[var(--ink)]">
            Deepfakes and impersonation.
          </strong>{" "}
          You may not generate the likeness of a real, identifiable person —
          their face, voice, or body — without their documented consent. This
          applies to celebrities, public figures, private individuals, and
          ex-partners alike. The only exceptions: yourself, or a person who
          gave you written consent that you can produce on request.
        </li>
        <li>
          <strong className="text-[var(--ink)]">
            Reference photos you do not have rights to.
          </strong>{" "}
          Every photo or video you upload as a reference must be: (a) of
          yourself, (b) of a person 18 or older who consented to its use here,
          or (c) content you own the rights to. Uploading someone&apos;s photo
          without their consent is a violation of this policy on its own, even
          before anything is generated.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Fraud and deception.</strong>{" "}
          No fake documents, fake IDs, forged records, or misleading synthetic
          media presented as real — including political disinformation, fake
          news footage, or fabricated evidence.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Violence and harm.</strong> No
          glorification of violence against real people, no threats, and no
          content created to harass, intimidate, or demean an individual.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Illegal activity.</strong> No
          content or conduct that violates any applicable law, and no use of
          the service to plan, facilitate, or promote illegal activity of any
          kind.
        </li>
        <li>
          <strong className="text-[var(--ink)]">
            Intellectual-property infringement.
          </strong>{" "}
          Do not generate content that you know infringes someone else&apos;s
          copyright or trademarks, and do not upload reference material you
          have no rights to use.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Platform abuse.</strong> No
          reselling access, no scraping, no circumventing rate limits, credit
          gating, or plan entitlements, and no sharing accounts.
        </li>
      </ul>

      <h2 className="mt-10 font-display text-[19px] font-bold">Enforcement</h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        We enforce this policy through automated prompt screening, the safety
        systems of our model providers, and human review of reports.
        Depending on severity, violations result in content removal, a
        warning, account suspension, or an immediate permanent ban. Severe
        categories — sexualized depictions of minors, non-consensual intimate
        imagery, and non-consensual deepfakes — result in an immediate
        permanent ban with no refund of remaining credits or subscription
        fees. We cooperate with law enforcement and will disclose account
        information in response to valid legal process or where the law
        requires us to report.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        Reporting violations
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        If you find content on {APP_NAME} that violates this policy — or
        intimate imagery of yourself that you did not consent to — report it
        via our{" "}
        <a
          href="/legal/report"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          report form
        </a>
        . We review reports within 48 hours and
        remove violating content, including removal of non-consensual
        intimate imagery in accordance with the TAKE IT DOWN Act. Reports of
        content involving minors are prioritized ahead of everything else and
        reported to NCMEC as required by law.
      </p>

      <p className="mt-6 text-[14px] leading-relaxed text-[var(--sub)]">
        See also our{" "}
        <Link
          href="/legal/terms"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link
          href="/legal/privacy"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          Privacy Policy
        </Link>
        .
      </p>
    </article>
  );
}
