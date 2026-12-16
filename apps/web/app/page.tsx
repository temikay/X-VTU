import Icon from './vendor/_components/icons';
import InstallBanner from './pwa/install-banner';

const FEATURES = [
  { icon: 'airtime', tone: 'sky', title: 'Airtime & data', text: 'Sell airtime and data bundles on all major networks in seconds.' },
  { icon: 'zap', tone: 'gold', title: 'Electricity & cable TV', text: 'Pay power bills and renew TV subscriptions for your customers.' },
  { icon: 'fund', tone: 'mint', title: 'Secure wallet funding', text: 'Top up your wallet with Paystack and see your balance in real time.' },
  { icon: 'history', tone: 'violet', title: 'Clear records', text: 'Every transaction is tracked, and failed purchases are refunded to your wallet.' },
] as const;

export default function Home() {
  return (
    <main className="lp">
      <section className="lp-hero">
        <div className="lp-inner">
          <div className="lp-brand"><img src="/icons/icon-192.png" alt="" />X-VTU<span>.</span></div>
          <p className="lp-tag">Your Business. Your Customers. Your Network.</p>
          <h1>Grow your VTU business with confidence.</h1>
          <p className="lp-sub">
            A central platform for independent vendors to manage airtime, data, electricity and cable TV
            sales, wallet funding and business performance.
          </p>
          <div className="lp-cta">
            <a href="/register" className="lp-btn solid">Apply to become a vendor</a>
            <a href="/vendor/login" className="lp-btn ghost">Sign in</a>
          </div>
        </div>
      </section>

      <section className="lp-features" aria-label="What you can do">
        {FEATURES.map((f) => (
          <div className="lp-card" key={f.title}>
            <span className={`lp-ico ${f.tone}`}><Icon name={f.icon} size={22} /></span>
            <div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          </div>
        ))}
      </section>

      <div className="lp-install"><InstallBanner /></div>

      <footer className="lp-foot">© {new Date().getFullYear()} X-VTU. All rights reserved.</footer>
    </main>
  );
}