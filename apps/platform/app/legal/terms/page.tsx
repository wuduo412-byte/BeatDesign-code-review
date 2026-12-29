import Link from "next/link";
import { APP_NAME } from "@/lib/config";

export const metadata = {
  title: `${APP_NAME} — Terms of Service`,
};

export default function TermsPage() {
  return (
    <article>
      <h1 className="font-display text-[32px] font-black uppercase tracking-[-0.01em]">
        Terms of Service
      </h1>
      <p className="mt-2 text-[13px] text-[var(--faint)]">
        Effective date: July 10, 2026
      </p>

      <p className="mt-6 text-[14px] leading-relaxed text-[var(--sub)]">
        These Terms of Service (the &quot;Terms&quot;) are a binding agreement
        between you and {APP_NAME}
        {" (company name pending LLC formation) "}
        (&quot;we&quot;, &quot;us&quot;, or the &quot;Service&quot;). They govern
        your access to and use of our AI image and video generation platform.
        Please read them carefully.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        1. Acceptance of these Terms
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        By creating an account, clicking to sign up, or otherwise using the
        Service, you agree to be bound by these Terms, our{" "}
        <Link
          href="/legal/privacy"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          Privacy Policy
        </Link>
        , and our{" "}
        <Link
          href="/legal/aup"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          Acceptable Use Policy
        </Link>
        . If you do not agree, do not create an account or use the Service.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        2. Eligibility
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        You must be at least 18 years old to use the Service. We do not permit
        accounts for minors under any circumstances. By creating an account you
        represent that you are 18 or older and legally capable of entering into
        this agreement. If we learn that an account belongs to someone under
        18, we will terminate it.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        3. The Service
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        {APP_NAME} lets you generate images and videos from text prompts and
        reference media using artificial-intelligence models operated by
        third-party providers. Generation is paid for with credits, which you
        obtain through a subscription plan or one-time top-up purchases. The
        credit cost of every generation is shown to you before you spend, and
        credits are only deducted when a generation is submitted.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        4. Subscriptions, billing, and credits
      </h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--sub)]">
        <li>
          <strong className="text-[var(--ink)]">Auto-renewal.</strong> Monthly
          and annual subscription plans renew automatically at the end of each
          billing period until you cancel. You will be charged the
          then-current plan price at each renewal.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Cancellation.</strong> You may
          cancel at any time through the billing portal in your account
          settings. Cancellation takes effect at the end of your current
          billing period; you keep access and any remaining credits until
          then.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Price changes.</strong> We may
          change subscription prices with at least 30 days&apos; advance
          notice. Price changes apply from your next renewal; if you do not
          agree, cancel before the change takes effect.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Top-ups.</strong> Credit
          top-up packs are one-time purchases and do not renew.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Credits do not expire.</strong>{" "}
          Every credit grant — subscription or top-up — stays in your balance
          and does not expire while your account is active and in good
          standing. Credits are not redeemable for cash and have no cash value.
        </li>
        <li>
          <strong className="text-[var(--ink)]">
            Failed generations are refunded.
          </strong>{" "}
          If a generation fails on our side or the provider&apos;s side, the
          credits spent on it are automatically refunded to your balance.
        </li>
        <li>
          <strong className="text-[var(--ink)]">
            Failed renewal payments.
          </strong>{" "}
          If a subscription renewal payment fails, generation is paused on
          your account until the payment is resolved. You can update your
          payment method through the billing portal at any time.
        </li>
      </ul>

      <h2 className="mt-10 font-display text-[19px] font-bold">5. Refunds</h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        All purchases are final and non-refundable except where a refund is
        required by applicable law. If a payment is refunded, disputed, or
        charged back for any reason, we may revoke the credits that were
        granted for that payment, including by reducing your balance to zero
        if those credits were already spent. Initiating a chargeback instead
        of contacting support may result in suspension or termination of your
        account.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        6. Your content
      </h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-[var(--sub)]">
        <li>
          <strong className="text-[var(--ink)]">Inputs.</strong> You own the
          prompts and reference media you submit. You are responsible for
          having the rights to everything you upload.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Outputs.</strong> To the
          extent permitted by the underlying model providers and applicable
          law, you own the images and videos you generate. Some model
          providers impose their own terms on outputs; your rights are subject
          to those terms.
        </li>
        <li>
          <strong className="text-[var(--ink)]">License to us.</strong> You
          grant us a limited, non-exclusive license to host, store, process,
          and transmit your inputs and outputs solely as needed to operate the
          Service (for example, sending your prompt and reference media to a
          model provider and storing your results). We do not use your content
          to train AI models and we do not sell it.
        </li>
        <li>
          <strong className="text-[var(--ink)]">Removal.</strong> We may
          remove or disable access to any content that violates our{" "}
          <Link
            href="/legal/aup"
            className="text-[var(--brand)] underline underline-offset-2"
          >
            Acceptable Use Policy
          </Link>{" "}
          or applicable law.
        </li>
      </ul>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        7. Acceptable use
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        Your use of the Service is governed by our{" "}
        <Link
          href="/legal/aup"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          Acceptable Use Policy
        </Link>
        , which is incorporated into these Terms by reference. Violations of
        the Acceptable Use Policy may result in content removal, suspension,
        or termination of your account without refund of remaining credits or
        subscription fees.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        8. Third-party model providers
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        Generations are executed by third-party model providers, including
        fal.ai and the creators of the individual models offered in the
        Service. We do not control these providers. Model availability,
        capability, pricing, and behavior may change at any time, and we may
        add or remove models from the Service without notice. A specific model
        being available today is not a promise that it will remain available.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        9. Copyright and DMCA
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        We respect intellectual-property rights and expect you to do the same.
        If you believe content on the Service infringes your copyright, send a
        takedown notice via our{" "}
        <Link
          href="/legal/report"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          report form
        </Link>{" "}
        (/legal/report) including: a
        description of the copyrighted work, the location of the allegedly
        infringing content, your contact information, a good-faith statement
        that the use is unauthorized, and a statement under penalty of perjury
        that the notice is accurate and that you are the rights holder or
        authorized to act for them. We will review notices promptly, remove
        infringing content, and terminate the accounts of repeat infringers.
      </p>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        <strong className="text-[var(--ink)]">Designated Copyright Agent.</strong>{" "}
        Notices of alleged infringement must be sent to our designated
        copyright agent: [Company name — pending LLC formation], Attn:
        Copyright Agent, [mailing address — pending], United States,
        copyright@ (our support address).
      </p>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        <strong className="text-[var(--ink)]">Counter-notification.</strong>{" "}
        If your content was removed by mistake or misidentification, you may
        send us a counter-notice that includes your name and contact
        information, identification of the removed material and the location
        where it appeared before removal, a statement under penalty of perjury
        that you have a good-faith belief the material was removed as a result
        of mistake or misidentification, and your consent to the jurisdiction
        of the federal court for the judicial district in which you reside (or,
        if you are outside the United States, the courts located in Delaware).
        Unless the original claimant files a court action to keep the content
        down, we may restore the removed content in 10–14 business days.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        10. Disclaimers
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        THE SERVICE IS PROVIDED &quot;AS IS&quot; AND &quot;AS
        AVAILABLE&quot; WITHOUT WARRANTIES OF ANY KIND, EXPRESS OR IMPLIED,
        INCLUDING WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
        PURPOSE, AND NON-INFRINGEMENT. AI-generated outputs are produced by
        statistical models: they may be inaccurate, incomplete, or offensive,
        may not match your prompt, and may unintentionally resemble existing
        works, people, or trademarks. We make no warranty that outputs are
        accurate, original, fit for any purpose, or safe to use commercially.
        You are responsible for reviewing outputs before relying on or
        publishing them.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        11. Limitation of liability
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        TO THE MAXIMUM EXTENT PERMITTED BY LAW, WE WILL NOT BE LIABLE FOR ANY
        INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR
        FOR LOST PROFITS, DATA, OR GOODWILL, ARISING FROM OR RELATED TO YOUR
        USE OF THE SERVICE. OUR TOTAL AGGREGATE LIABILITY FOR ALL CLAIMS
        RELATING TO THE SERVICE IS LIMITED TO THE GREATER OF (A) THE AMOUNTS
        YOU PAID US IN THE TWELVE (12) MONTHS BEFORE THE EVENT GIVING RISE TO
        THE CLAIM OR (B) ONE HUNDRED U.S. DOLLARS ($100). Some jurisdictions
        do not allow certain limitations, so parts of this section may not
        apply to you.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        12. Indemnification
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        You agree to indemnify and hold harmless {APP_NAME}
        {" (company name pending LLC formation)"}, its officers, and its
        service providers from
        any claims, damages, liabilities, and expenses (including reasonable
        attorneys&apos; fees) arising from your content, your use of the
        Service, or your violation of these Terms, the Acceptable Use Policy,
        or any third party&apos;s rights.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        13. Termination
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        You may stop using the Service and close your account at any time. We
        may suspend or terminate your account if you violate these Terms or
        the Acceptable Use Policy, if required by law, or if we discontinue
        the Service. On termination for violation, remaining credits are
        forfeited without refund. Sections of these Terms that by their nature
        should survive termination (including Sections 5, 6, and 10–15) will
        survive.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        14. Changes to these Terms
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        We may update these Terms from time to time. For material changes we
        will give you notice — for example by email or an in-app notice — at
        least 30 days before the change takes effect where practicable.
        Continued use of the Service after a change takes effect constitutes
        acceptance of the updated Terms. If you do not agree, stop using the
        Service and cancel your subscription.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">
        15. Governing law and disputes
      </h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        These Terms are governed by the laws of the State of Delaware, United
        States, without regard to conflict-of-law rules. Before filing any
        formal claim, you agree to first contact us via our monitored{" "}
        <Link
          href="/legal/report"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          report form
        </Link>{" "}
        and attempt in good faith to resolve the dispute informally
        for at least 30 days. Any dispute that cannot be resolved informally
        will be brought in the state or federal courts located in Delaware,
        and you consent to their jurisdiction.
      </p>

      <h2 className="mt-10 font-display text-[19px] font-bold">16. Contact</h2>
      <p className="mt-3 text-[14px] leading-relaxed text-[var(--sub)]">
        Questions about these Terms? Reach us via our monitored{" "}
        <Link
          href="/legal/report"
          className="text-[var(--brand)] underline underline-offset-2"
        >
          report form
        </Link>
        .
      </p>
    </article>
  );
}
