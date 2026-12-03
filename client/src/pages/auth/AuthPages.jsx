// Week 2 - Login, Register, Verify email, Forgot password, Reset password (S1)
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { authApi } from '../../api';
import { errorMessage } from '../../api/client';
import { useAuth, homeFor } from '../../context/AuthContext';
import { useToast } from '../../components/Toast';
import { Button, Input, Select } from '../../components/ui';
import Captcha, { captchaRequired } from '../../components/Captcha';
import { track } from '../../lib/analytics';

// Same box around every auth form
function AuthCard({ title, children, footer }) {
  return (
    <div className="mx-auto mt-6 max-w-md">
      <div className="card">
        <h1 className="mb-4 text-xl font-semibold">{title}</h1>
        {children}
      </div>
      {footer && <div className="mt-4 text-center text-sm text-gray-600">{footer}</div>}
    </div>
  );
}

// Same rule as the server: 8+ characters, one letter, one number
export const passwordProblem = (p) => {
  if (p.length < 8) return 'At least 8 characters';
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Use letters and numbers';
  return '';
};

export function Login() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const user = await login(form.email, form.password);
      track('login', { method: 'email', user_role: user.role });
      toast.success(`Welcome, ${user.name}`);
      // Go back to the page the user wanted, or to their home page
      navigate(location.state?.from || homeFor(user.role), { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Log in" footer={<>No account? <Link className="text-brand-700" to="/register">Sign up</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <Input label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Input label="Password" type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        <div className="text-right text-sm">
          <Link to="/forgot-password" className="text-brand-700">Forgot password?</Link>
        </div>
        <Button type="submit" className="w-full" loading={busy}>Log in</Button>
      </form>
    </AuthCard>
  );
}

export function Register() {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', role: 'buyer' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const pwError = form.password ? passwordProblem(form.password) : '';
  // Captcha (Cloudflare Turnstile): token from the widget; each token works once
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaReset, setCaptchaReset] = useState(0);

  const submit = async (e) => {
    e.preventDefault();
    if (pwError) return;
    if (!captchaToken && (await captchaRequired())) {
      toast.error('Please tick the captcha box first');
      return;
    }
    setBusy(true);
    try {
      const res = await authApi.register({ ...form, captchaToken });
      track('sign_up', { method: 'email', user_role: form.role });
      // Demo servers turn on auto-verify, so the account can log in at once
      setDone(res.data?.verified ? 'verified' : 'email');
    } catch (err) {
      toast.error(errorMessage(err));
      setCaptchaReset((n) => n + 1); // get a fresh captcha for the next try
    } finally {
      setBusy(false);
    }
  };

  if (done === 'verified') {
    return (
      <AuthCard title="Account created">
        <p className="text-sm text-gray-700">You can log in now.</p>
        <Link to="/login" className="mt-4 inline-block text-brand-700">Go to login</Link>
      </AuthCard>
    );
  }
  if (done) {
    return (
      <AuthCard title="Check your email">
        <p className="text-sm text-gray-700">We sent a link to <b>{form.email}</b>. Click it to verify your account, then log in.</p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Create account" footer={<>Have an account? <Link className="text-brand-700" to="/login">Log in</Link></>}>
      <form onSubmit={submit} className="space-y-4">
        <Select
          label="I want to"
          value={form.role}
          onChange={set('role')}
          options={[
            { value: 'buyer', label: 'Buy from shops' },
            { value: 'owner', label: 'Sell - open my shop' },
          ]}
        />
        <Input label="Full name" required value={form.name} onChange={set('name')} />
        <Input label="Email" type="email" required value={form.email} onChange={set('email')} />
        <Input label="Phone" value={form.phone} onChange={set('phone')} />
        <Input label="Password" type="password" required value={form.password} onChange={set('password')} error={pwError} />
        <Captcha onToken={setCaptchaToken} resetKey={captchaReset} />
        <Button type="submit" className="w-full" loading={busy}>Sign up</Button>
      </form>
    </AuthCard>
  );
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  const [state, setState] = useState({ status: 'loading', message: 'Checking your link...' });
  const sent = useRef(false); // StrictMode runs effects twice in development; send only once

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    authApi
      .verifyEmail(params.get('token'))
      .then((res) => setState({ status: 'ok', message: res.message }))
      .catch((err) => setState({ status: 'error', message: errorMessage(err) }));
  }, [params]);

  return (
    <AuthCard title="Email verification">
      <p className={state.status === 'error' ? 'text-red-600' : 'text-gray-700'}>{state.message}</p>
      {state.status === 'ok' && <Link to="/login" className="mt-4 inline-block text-brand-700">Go to login</Link>}
    </AuthCard>
  );
}

export function ForgotPassword() {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaReset, setCaptchaReset] = useState(0);

  const submit = async (e) => {
    e.preventDefault();
    if (!captchaToken && (await captchaRequired())) {
      toast.error('Please tick the captcha box first');
      return;
    }
    setBusy(true);
    try {
      const res = await authApi.forgotPassword(email, captchaToken);
      setMessage(res.message);
    } catch (err) {
      toast.error(errorMessage(err));
      setCaptchaReset((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Forgot password" footer={<Link className="text-brand-700" to="/login">Back to login</Link>}>
      {message ? (
        <p className="text-sm text-gray-700">{message}</p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Input label="Your email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <Captcha onToken={setCaptchaToken} resetKey={captchaReset} />
          <Button type="submit" className="w-full" loading={busy}>Send reset link</Button>
        </form>
      )}
    </AuthCard>
  );
}

export function ResetPassword() {
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const pwError = password ? passwordProblem(password) : '';
  const matchError = confirm && confirm !== password ? 'Passwords do not match' : '';

  const submit = async (e) => {
    e.preventDefault();
    if (pwError || matchError) return;
    setBusy(true);
    try {
      const res = await authApi.resetPassword(params.get('token'), password);
      toast.success(res.message);
      navigate('/login');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Set a new password">
      <form onSubmit={submit} className="space-y-4">
        <Input label="New password" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} error={pwError} />
        <Input label="Confirm password" type="password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} error={matchError} />
        <Button type="submit" className="w-full" loading={busy}>Save password</Button>
      </form>
    </AuthCard>
  );
}
