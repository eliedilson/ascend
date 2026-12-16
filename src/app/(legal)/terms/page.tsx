import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_UPDATED, MIN_AGE, legalInfo } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for using ASCEND.",
};
export const dynamic = "force-dynamic";

export default function TermsPage() {
  const { operator, email, country } = legalInfo();
  const who = operator ?? "the operator of this site";
  return (
    <article>
      <p className="eyebrow">Legal</p>
      <h1 className="mt-3">Terms of use</h1>
      <p>Last updated {LEGAL_UPDATED}.</p>

      <p>
        These terms are an agreement between you and{" "}
        <strong data-legal="operator">{who}</strong> (“we”), who runs ASCEND. By
        creating an account or using ASCEND you agree to them. If you do not
        agree, do not use ASCEND.
      </p>

      <h2 id="account">1. Your account</h2>
      <ul>
        <li>You must be at least {MIN_AGE} years old.</li>
        <li>
          One person, one account. Give accurate information and keep your
          password to yourself. You are responsible for what happens under your
          account.
        </li>
        <li>
          You can delete your account at any time from{" "}
          <Link href="/profile#delete">Profile → Delete account</Link>.
        </li>
      </ul>

      <h2 id="not-advice">2. ASCEND is not professional advice</h2>
      <p>
        ASCEND helps you set goals and keep to them. It is not a doctor,
        therapist, financial adviser, lawyer or religious authority, and neither
        is its AI coach.
      </p>
      <ul>
        <li>
          <strong>Health and body:</strong> talk to a qualified professional
          before starting a demanding exercise or diet plan, especially if you
          have a medical condition. Stop if something hurts.
        </li>
        <li>
          <strong>Money:</strong> nothing in ASCEND is financial, investment or
          tax advice. Decisions about your money are yours. ASCEND never
          recommends borrowing to fund a lifestyle or spending beyond your
          means.
        </li>
        <li>
          <strong>Mind and heart:</strong> ASCEND is not a crisis service. If
          you are in danger or thinking about harming yourself, contact your
          local emergency number or a crisis line now.
        </li>
        <li>
          <strong>AI answers</strong> are generated automatically and can be
          wrong or unsuitable for you. Use your own judgement.
        </li>
      </ul>

      <h2 id="conduct">3. How to behave</h2>
      <p>You agree not to:</p>
      <ul>
        <li>
          harass, threaten, bully or demean anyone, or post hateful, sexual or
          violent content;
        </li>
        <li>
          post anything illegal, or that infringes someone else’s rights or
          privacy;
        </li>
        <li>
          fake proof, or approve proof you know is false. Honest verification is
          the point of ASCEND;
        </li>
        <li>
          promote gambling, get-rich-quick schemes, pyramid or multi-level
          recruiting, or anything that encourages others into debt;
        </li>
        <li>send spam or advertising, or impersonate anyone;</li>
        <li>
          try to access other people’s data, break or overload the service, or
          use automated tools to collect data from it.
        </li>
      </ul>
      <p>
        You can report content from the flag beside it. We may remove content,
        hide accounts from the community, or suspend or close accounts that
        break these rules.
      </p>

      <h2 id="content">4. Your content</h2>
      <p>
        What you create in ASCEND stays yours. You give us permission to store
        it and show it to the people you chose (only you, your squad, or
        everyone) for as long as it is in ASCEND, solely to run the service. You
        are responsible for having the right to post it. How personal data is
        handled is described in the <Link href="/privacy">Privacy policy</Link>.
      </p>

      <h2 id="third-parties">5. Connected services</h2>
      <p>
        If you connect Strava, Fitbit or Open Library, or sign in with Google,
        your use of those services is governed by their own terms. ASCEND is not
        affiliated with or endorsed by them.
      </p>

      <h2 id="price">6. Price</h2>
      <p>
        ASCEND is currently free. If paid features are introduced, you will be
        told the price first and nothing will be charged without your agreement.
      </p>

      <h2 id="availability">7. Availability and changes</h2>
      <p>
        We work to keep ASCEND running and your data safe, but it is provided
        “as is”, without a guarantee that it will always be available or free of
        errors. Features can change or be withdrawn. If ASCEND is ever closed,
        we will try to give reasonable notice.
      </p>

      <h2 id="liability">8. Responsibility</h2>
      <p>
        To the extent the law allows, we are not liable for indirect or
        consequential losses, or for decisions you make on the basis of content
        in ASCEND, including AI answers and other members’ posts. Nothing in
        these terms limits liability that cannot be limited by law, or removes
        rights you have as a consumer where you live.
      </p>

      <h2 id="ending">9. Ending</h2>
      <p>
        You can stop using ASCEND and delete your account at any time. We may
        suspend or close an account that breaks these terms or puts others at
        risk.
      </p>

      <h2 id="changes">10. Changes to these terms</h2>
      <p>
        If these terms change in a way that matters, members are told in the app
        before the change takes effect. Continuing to use ASCEND after that
        means you accept the new terms.
      </p>

      <h2 id="law">11. Law and contact</h2>
      <p>
        {country ? (
          <>
            These terms are governed by the law of{" "}
            <span data-legal="country">{country}</span>, without taking away any
            protection the law of your own country gives you as a consumer.
          </>
        ) : (
          <>
            These terms are governed by the law of the country where the
            operator is established, without taking away any protection the law
            of your own country gives you as a consumer.
          </>
        )}{" "}
        Questions:{" "}
        {email ? (
          <a href={`mailto:${email}`} data-legal="email">
            {email}
          </a>
        ) : (
          <span data-legal="email">
            use the contact details on the site you signed up from
          </span>
        )}
        .
      </p>
    </article>
  );
}
