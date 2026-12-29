import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export const metadata = {
  title: `${APP_NAME} — Privacy Policy`,
};

export default function PrivacyPage() {
  return (
    <article>
      <h1 className="font-display text-[32px] font-black uppercase tracking-[-0.01em]">
        Privacy Policy
      </h1>
      <p className="mt-2 text-[13px] text-[var(--faint)]">
        Effective date: July 10, 2026
      </p>

      <p className="mt-6 text-[14px] leading-relaxed text-[var(--sub)]">
        This Privacy Policy explains what information {APP_NAME}
        {" (company name pending LLC formation) "}collects, why we collect it,
        and the choices
        you have. The short version: we collect only what we need to run the
        service, we never train AI models on your content, and we never sell
        your data.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        1. Information we collect
      </h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--sub)]">
        <li>
          <strong className="text-[var(--ink)]">Account information.</strong>{" "}
          Your email address and basic profile data (plan, role, credit
          balance) created when you sign up.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Payment information.</strong>{" "}
          Payments are handled entirely by Stripe. We never see or store your
          card number; we keep only a Stripe customer reference, your plan,
          and billing-event records needed to grant credits correctly.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Your content.</strong>{" "}
          Reference media you upload and the images and videos you generate,
          stored in private storage accessible only to your account. Prompts
          and generation parameters are stored with your generation history.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Usage and ledger records.</strong>{" "}
          A credit ledger of every grant, spend, refund, and expiry, plus job
          records (model, status, cost) so your history and balance are
          accurate and auditable.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Basic logs.</strong> Standard
          technical logs (request timestamps, error events) used for security,
          debugging, and fraud prevention.
        </li>
      </ul>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        2. Why we collect it
      </h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--sub)]">
        <li>To provide the service: running generations, storing your results, showing your history and balance.</li>
        <li>To bill you correctly and grant the credits you paid for.</li>
        <li>To prevent fraud and abuse, including payment fraud and violations of our{" "}
          <Link
            href="/legal/aup"
            className="text-[var(--brand)] underline underline-offset-2"
          >
            Acceptable Use Policy
          </Link>
          .
        </li>
        <li>To comply with legal obligations, including accounting and mandatory reporting requirements.</li>
      </ul>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        3. Uploaded photos of people
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        We treat photos and videos of real people as sensitive data:
      </p>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--sub)]">
        <li>
          They are processed only to fulfill the generation request you
          explicitly submit — nothing else.
        </li>
        <li>They are never used to train AI models — ours or anyone else&apos;s.</li>
        <li>They are never sold or shared for advertising.</li>
        <li>
          We do not extract, derive, or store biometric identifiers or
          faceprints from uploaded media, and we do not use it for facial
          recognition. You are solely responsible for obtaining any consent
          required to upload and process another person&apos;s photo, likeness,
          or biometric characteristics.
        </li>
        <li>
          You can delete them at any time: deleting a generation or a saved
          reference removes the stored media from our storage.
        </li>
      </ul>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        Remember that uploading a photo of another person requires their
        consent — see the{" "}
        <Link
          href="/legal/aup"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          Acceptable Use Policy
        </Link>
        .
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        4. We do not train on your content
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        We do not train AI models on your prompts, uploads, or generated
        outputs. We send your content to model providers only to produce your
        result (inference), not for training. Where a provider offers a
        configuration to limit training or retention of submitted data, we
        enable it; however, these providers operate under their own terms, and
        we cannot guarantee a third party&apos;s independent data practices.
        The providers we use are listed in the Subprocessors section.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        5. Subprocessors
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        We use a small set of infrastructure providers to run the service:
      </p>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--sub)]">
        <li>
          <strong className="text-[var(--ink)]">Supabase</strong> —
          authentication, database, and private file storage.
        </li>
        <li>
          <strong className="text-[var(--ink)]">fal.ai</strong> — AI model
          inference. Your prompt and any reference media are transmitted to
          fal.ai for the sole purpose of processing your generation request.
          fal.ai processes this data under its own terms, which we do not
          control, solely to fulfill your generation request.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Stripe</strong> — payment
          processing. Stripe handles all card data under its own privacy
          policy.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Vercel</strong> — application
          hosting and request logs.
        </li>
      </ul>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        6. Retention
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        Your content (uploads and generated media) is kept until you delete it
        or close your account, at which point it is removed from storage.
        Credit-ledger and billing records are retained for as long as needed
        for accounting, tax, and fraud-prevention purposes, even after account
        closure, as permitted by law.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        7. Your rights
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        Depending on where you live (including under the GDPR and CCPA), you
        may have the right to access the personal data we hold about you,
        request its deletion, receive an export of it, or object to certain
        processing. We honor these requests for all users regardless of
        location: contact us via our{" "}
        <Link
          href="/legal/report"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          report form
        </Link>{" "}
        (/legal/report) and we will
        respond within the timeframe required by applicable law. We do not
        sell personal information, so there is nothing to opt out of selling.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">8. Cookies</h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        We use essential session cookies only — the ones required to keep you
        signed in and secure. We do not use advertising trackers or
        third-party analytics cookies.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">9. Children</h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        The service is for adults only. We do not permit users under 18 and do
        not knowingly collect data from anyone under 18. If we learn we hold
        data belonging to a minor, we will delete it and terminate the
        associated account.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        10. International transfers
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        Our infrastructure is located in the United States. If you use the
        service from outside the US, your data will be transferred to and
        processed on US infrastructure operated by the subprocessors listed
        above.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        11. Changes to this policy
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        We may update this Privacy Policy from time to time. For material
        changes we will notify you — for example by email or an in-app notice
        — before the change takes effect. The effective date at the top of
        this page always reflects the current version.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">12. Contact</h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        Privacy questions or requests? Reach us via our{" "}
        <Link
          href="/legal/report"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          report form
        </Link>{" "}
        (/legal/report).
      </p>
    </article>
  );
}
