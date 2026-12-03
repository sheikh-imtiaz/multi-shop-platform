// Cloudflare Turnstile captcha widget. Shows nothing when the server has no captcha key set.
// <Captcha onToken={setToken} resetKey={n} />  -> onToken('') when it expires or is reset
import { useEffect, useRef, useState } from 'react';
import { getSite } from '../lib/site';

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

function loadScript() {
  if (window.turnstile) return Promise.resolve();
  if (!loadScript.promise) {
    loadScript.promise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SCRIPT;
      s.async = true;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }
  return loadScript.promise;
}

export default function Captcha({ onToken, resetKey = 0 }) {
  const box = useRef(null);
  const widget = useRef(null);
  const [siteKey, setSiteKey] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getSite().then((d) => setSiteKey(d.integrations?.captchaSiteKey || ''));
  }, []);

  useEffect(() => {
    if (!siteKey || !box.current) return undefined;
    let cancelled = false;
    loadScript()
      .then(() => {
        if (cancelled || !box.current) return;
        widget.current = window.turnstile.render(box.current, {
          sitekey: siteKey,
          callback: (token) => onToken(token),
          'expired-callback': () => onToken(''),
          'error-callback': () => {
            onToken('');
            setError('Captcha could not load. Refresh the page and try again.');
          },
        });
      })
      .catch(() => setError('Captcha could not load. Check your connection.'));
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey]);

  // The parent changes resetKey after a failed submit: a token can be used only once
  useEffect(() => {
    if (resetKey && widget.current && window.turnstile) {
      window.turnstile.reset(widget.current);
      onToken('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  if (!siteKey) return null;
  return (
    <div>
      <div ref={box} />
      {error && <p className="mt-1 text-xs text-brand-600">{error}</p>}
    </div>
  );
}

// True when a captcha is required (so forms can wait for the token)
export async function captchaRequired() {
  const d = await getSite();
  return Boolean(d.integrations?.captchaSiteKey);
}
