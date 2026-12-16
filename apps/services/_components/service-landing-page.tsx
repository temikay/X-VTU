
type ServiceLandingPageProps = {
  title: string;
  introduction: string;
  benefits: string[];
  howItWorks: string[];
};

export default function ServiceLandingPage({
  title,
  introduction,
  benefits,
  howItWorks,
}: ServiceLandingPageProps) {
  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: '48px 24px' }}>
      <header>
        <a href="/">← X-VTU Home</a>

        <h1>{title}</h1>

        <p>{introduction}</p>

        <p>
          X-VTU gives independent vendors one platform to manage their VTU
          transactions and serve their customers.
        </p>

        <a href="/register">Become an X-VTU vendor →</a>
      </header>

      <section style={{ marginTop: 40 }}>
        <h2>Benefits of using X-VTU</h2>
        <ul>
          {benefits.map((benefit) => (
            <li key={benefit} style={{ marginBottom: 12 }}>
              {benefit}
            </li>
          ))}
        </ul>
      </section>

      <section style={{ marginTop: 40 }}>
        <h2>How it works</h2>
        <ol>
          {howItWorks.map((step) => (
            <li key={step} style={{ marginBottom: 12 }}>
              {step}
            </li>
          ))}
        </ol>
      </section>

      <section style={{ marginTop: 40 }}>
        <h2>Start selling with X-VTU</h2>
        <p>
          Apply for a vendor account, wait for approval, activate your
          membership and fund your vendor wallet to start processing
          transactions.
        </p>
        <a href="/register">Apply for vendor registration →</a>
      </section>

      <footer style={{ marginTop: 64 }}>
        <a href="/">Home</a>
        {' · '}
        <a href="/services">All services</a>
        {' · '}
        <a href="/register">Vendor registration</a>
      </footer>
    </main>
  );
}
