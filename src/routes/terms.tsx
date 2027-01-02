import { createFileRoute } from "@tanstack/react-router"

// Starter terms. The owner should have these reviewed by a lawyer before launch.
export const Route = createFileRoute("/terms")({
  component: TermsPage,
})

function TermsPage() {
  const { viewer } = Route.useRouteContext()
  const { storeName, compliance, supportEmail } = viewer.store
  return (
    <article className="mx-auto max-w-[44rem] px-4 py-8 text-[15px] leading-relaxed text-foreground">
      <h1 className="text-3xl font-semibold tracking-tight text-foreground">Terms &amp; Research-Use Policy</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated {new Date().getFullYear()}</p>

      <Section title="Research use only">
        <p>{compliance.disclaimer}</p>
        <p>
          Products sold by {storeName} are intended solely for laboratory, in-vitro research and identification by qualified
          professionals. They are not drugs, foods, cosmetics, or dietary supplements, and must not be used in humans or animals.
        </p>
      </Section>

      <Section title="Eligibility">
        <p>
          You must be at least {compliance.minAge} years old and purchasing for legitimate research purposes. By creating an account or
          placing an order you confirm both, and that you will handle, store, and dispose of products under applicable laws and
          safety standards.
        </p>
      </Section>

      <Section title="Accounts">
        <p>
          Accounts are personal. Keep your password private and tell us right away about any unauthorized use. We may suspend or
          close accounts that break these terms. Pricing shown in your account is for your account only.
        </p>
      </Section>

      <Section title="Orders and payment">
        <p>
          Placing an order is an offer to buy. Orders are held as awaiting payment until we receive your Zelle or Venmo payment,
          and may be cancelled if payment isn't received in a reasonable time. Prices and availability can change without notice.
        </p>
      </Section>

      <Section title="Shipping, returns and refunds">
        <p>
          Shipping timelines are estimates. Because of the nature of these products, returns are not accepted once shipped unless
          the item arrived damaged or incorrect. Contact us within 7 days of delivery for any problem with an order.
        </p>
      </Section>

      <Section title="Your responsibility">
        <p>
          You are responsible for knowing and following all laws that apply to buying and using these products where you live.
          {` ${storeName}`} is not liable for misuse of any product. To the fullest extent the law allows, our liability is limited to
          the amount you paid for the product in question.
        </p>
      </Section>

      <Section title="Privacy">
        <p>
          We use your name, contact details and address only to manage your account and fulfill your orders. We don't sell your
          information.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions? Email <a className="text-primary underline" href={`mailto:${supportEmail}`}>{supportEmail}</a>.
        </p>
      </Section>
    </article>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <div className="mt-2 flex flex-col gap-3">{children}</div>
    </section>
  )
}
