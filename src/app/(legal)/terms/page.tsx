import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import { MIN_AGE, legalInfo, legalUpdated } from "@/lib/legal";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Terms of use"),
    description: t("The rules for using ASCEND."),
  };
}
export const dynamic = "force-dynamic";

const b = (c: string) => <strong key={c}>{c}</strong>;
const to = (href: string) => {
  const link = (c: string) => (
    <Link key={href} href={href}>
      {c}
    </Link>
  );
  return link;
};

export default async function TermsPage() {
  const t = await getT();
  const { operator, email, country } = legalInfo();
  const who = operator ?? t("the operator of this site");
  const contact = () =>
    email ? (
      <a key="contact" href={`mailto:${email}`} data-legal="email">
        {email}
      </a>
    ) : (
      <span key="contact" data-legal="email">
        {t("use the contact details on the site you signed up from")}
      </span>
    );
  return (
    <article>
      <p className="eyebrow">{t("Legal")}</p>
      <h1 className="mt-3">{t("Terms of use")}</h1>
      <p>{t("Last updated {date}.", { date: legalUpdated(t) })}</p>

      <p>
        {t.rich(
          "These terms are an agreement between you and <operator></operator> (“we”), who runs ASCEND. By creating an account or using ASCEND you agree to them. If you do not agree, do not use ASCEND.",
          {
            operator: () => (
              <strong key="operator" data-legal="operator">
                {who}
              </strong>
            ),
          },
        )}
      </p>

      <h2 id="account">{t("1. Your account")}</h2>
      <ul>
        <li>{t("You must be at least {age} years old.", { age: MIN_AGE })}</li>
        <li>
          {t(
            "One person, one account. Give accurate information and keep your password to yourself. You are responsible for what happens under your account.",
          )}
        </li>
        <li>{t.rich("You can delete your account at any time from <a>Profile → Delete account</a>.", { a: to("/profile#delete") })}</li>
      </ul>

      <h2 id="not-advice">{t("2. ASCEND is not professional advice")}</h2>
      <p>
        {t(
          "ASCEND helps you set goals and keep to them. It is not a doctor, therapist, financial adviser, lawyer or religious authority, and neither is its AI coach.",
        )}
      </p>
      <ul>
        <li>
          {t.rich(
            "<b>Health and body:</b> talk to a qualified professional before starting a demanding exercise or diet plan, especially if you have a medical condition. Stop if something hurts.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Money:</b> nothing in ASCEND is financial, investment or tax advice. Decisions about your money are yours. ASCEND never recommends borrowing to fund a lifestyle or spending beyond your means.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Mind and heart:</b> ASCEND is not a crisis service. If you are in danger or thinking about harming yourself, contact your local emergency number or a crisis line now.",
            { b },
          )}
        </li>
        <li>{t.rich("<b>AI answers</b> are generated automatically and can be wrong or unsuitable for you. Use your own judgement.", { b })}</li>
      </ul>

      <h2 id="conduct">{t("3. How to behave")}</h2>
      <p>{t("You agree not to:")}</p>
      <ul>
        <li>{t("harass, threaten, bully or demean anyone, or post hateful, sexual or violent content;")}</li>
        <li>{t("post anything illegal, or that infringes someone else’s rights or privacy;")}</li>
        <li>{t("fake proof, or approve proof you know is false. Honest verification is the point of ASCEND;")}</li>
        <li>{t("promote gambling, get-rich-quick schemes, pyramid or multi-level recruiting, or anything that encourages others into debt;")}</li>
        <li>{t("send spam or advertising, or impersonate anyone;")}</li>
        <li>{t("try to access other people’s data, break or overload the service, or use automated tools to collect data from it.")}</li>
      </ul>
      <p>
        {t(
          "You can report content from the flag beside it. We may remove content, hide accounts from the community, or suspend or close accounts that break these rules.",
        )}
      </p>

      <h2 id="content">{t("4. Your content")}</h2>
      <p>
        {t.rich(
          "What you create in ASCEND stays yours. You give us permission to store it and show it to the people you chose (only you, your squad, or everyone) for as long as it is in ASCEND, solely to run the service. You are responsible for having the right to post it. How personal data is handled is described in the <a>Privacy policy</a>.",
          { a: to("/privacy") },
        )}
      </p>
      <p>{t("The same goes for books you add to the Library yourself: add only books you have the right to use, such as ones you bought without copy protection, wrote yourself, or that are in the public domain. They are stored for your own reading only and are never shown to anyone else.")}</p>

      <h2 id="third-parties">{t("5. Connected services")}</h2>
      <p>
        {t(
          "If you connect Strava, Fitbit or Open Library, or sign in with Google, your use of those services is governed by their own terms. ASCEND is not affiliated with or endorsed by them.",
        )}
      </p>

      <h2 id="price">{t("6. Price")}</h2>
      <p>
        {t("Challenges, proof, squads, XP and levels are free. Paid extras are optional: you are always told the price first and nothing is charged without your agreement.")}
      </p>

      <h3 id="premium">{t("Premium")}</h3>
      <ul>
        <li>{t("Premium is optional and is paid for by hand, outside the app, in the way shown on the premium page. You then upload the receipt.")}</li>
        <li>{t("Premium starts after a person has checked your receipt, which can take a little time. It covers the period stated for the plan you chose and does not renew by itself.")}</li>
        <li>{t("Premium never changes your XP, your levels or your rank. Those are earned only by what you do.")}</li>
        <li>{t.rich("For a refund, write to the operator: <contact></contact>.", { contact })}</li>
      </ul>

      <h2 id="availability">{t("7. Availability and changes")}</h2>
      <p>
        {t(
          "We work to keep ASCEND running and your data safe, but it is provided “as is”, without a guarantee that it will always be available or free of errors. Features can change or be withdrawn. If ASCEND is ever closed, we will try to give reasonable notice.",
        )}
      </p>

      <h2 id="liability">{t("8. Responsibility")}</h2>
      <p>
        {t(
          "To the extent the law allows, we are not liable for indirect or consequential losses, or for decisions you make on the basis of content in ASCEND, including AI answers and other members’ posts. Nothing in these terms limits liability that cannot be limited by law, or removes rights you have as a consumer where you live.",
        )}
      </p>

      <h2 id="ending">{t("9. Ending")}</h2>
      <p>
        {t("You can stop using ASCEND and delete your account at any time. We may suspend or close an account that breaks these terms or puts others at risk.")}
      </p>

      <h2 id="changes">{t("10. Changes to these terms")}</h2>
      <p>
        {t(
          "If these terms change in a way that matters, members are told in the app before the change takes effect. Continuing to use ASCEND after that means you accept the new terms.",
        )}
      </p>

      <h2 id="law">{t("11. Law and contact")}</h2>
      <p>
        {country
          ? t.rich(
              "These terms are governed by the law of <country></country>, without taking away any protection the law of your own country gives you as a consumer. Questions: <contact></contact>.",
              {
                country: () => (
                  <span key="country" data-legal="country">
                    {country}
                  </span>
                ),
                contact,
              },
            )
          : t.rich(
              "These terms are governed by the law of the country where the operator is established, without taking away any protection the law of your own country gives you as a consumer. Questions: <contact></contact>.",
              { contact },
            )}
      </p>
    </article>
  );
}
