// Asks once before turning on Google Analytics (Firebase). Shown only when Firebase is set up.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { consent, initAnalytics } from '../lib/analytics';
import { getSite } from '../lib/site';

export default function CookieNotice() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (consent.get()) {
      initAnalytics(); // already answered: start analytics if they said yes
      return;
    }
    getSite().then((d) => setShow(Boolean(d.integrations?.firebase)));
  }, []);
  if (!show) return null;
  const answer = (v) => {
    consent.set(v);
    setShow(false);
  };
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 border-t bg-ink-900 text-sm text-white">
      <div className="container-x flex flex-wrap items-center gap-3 py-3">
        <p className="flex-1">
          We use Google Analytics cookies to see how the site is used and make it better. No names or emails are sent.{' '}
          <Link to="/page/privacy-policy" className="underline">Privacy policy</Link>
        </p>
        <button onClick={() => answer('no')} className="border border-white/40 px-4 py-1.5 hover:bg-white/10">Decline</button>
        <button onClick={() => answer('yes')} className="bg-brand-600 px-4 py-1.5 hover:bg-brand-700">Accept</button>
      </div>
    </div>
  );
}
