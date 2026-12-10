import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Field, Icon, Notice, Spinner } from '../components/ui.jsx';

function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <span className="brand-mark" style={{ marginBottom: 14 }}>
          <Icon name="qr" size={20} />
        </span>
        <h1 style={{ fontSize: 26, marginBottom: 6 }}>{title}</h1>
        <p className="hint" style={{ marginTop: 0, marginBottom: 18 }}>
          {subtitle}
        </p>
        {children}
        {footer ? <div className="auth-alt">{footer}</div> : null}
      </div>
    </div>
  );
}

function useNextPath() {
  const [params] = useSearchParams();
  const next = params.get('next');
  return next && next.startsWith('/') ? next : '/dashboard';
}

export function Login() {
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const next = useNextPath();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login({ email: form.email.trim(), password: form.password });
      toast('Welcome back.', 'success');
      navigate(next, { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Sign in"
      subtitle="Access your gallery, dashboard and saved artwork."
      footer={
        <>
          New here? <Link to="/register">Create an account</Link>
          <span className="muted"> · </span>
          <Link to="/create">Continue as guest</Link>
        </>
      }
    >
      <form className="stack" onSubmit={submit}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Field label="Email" htmlFor="login-email">
          <input
            id="login-email"
            className="input"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            required
          />
        </Field>
        <Field
          label="Password"
          htmlFor="login-password"
          right={
            <Link to="/forgot-password" className="link-btn" style={{ fontSize: 12 }}>
              Forgot password?
            </Link>
          }
        >
          <input
            id="login-password"
            className="input"
            type="password"
            autoComplete="current-password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            required
          />
        </Field>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? <Spinner label="Signing in…" /> : 'Sign in'}
        </button>
      </form>
    </AuthShell>
  );
}

export function Register() {
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('Those passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      toast('Account created. Your future artwork will be saved.', 'success');
      navigate('/dashboard', { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Keep a personal gallery of every hidden QR artwork you generate."
      footer={
        <>
          Already registered? <Link to="/login">Sign in</Link>
        </>
      }
    >
      <form className="stack" onSubmit={submit}>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Field label="Full name" htmlFor="register-name">
          <input
            id="register-name"
            className="input"
            autoComplete="name"
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            required
            minLength={2}
            maxLength={80}
          />
        </Field>
        <Field label="Email" htmlFor="register-email">
          <input
            id="register-email"
            className="input"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(event) => setForm({ ...form, email: event.target.value })}
            required
          />
        </Field>
        <Field label="Password" htmlFor="register-password" hint="Minimum 8 characters. Stored as a bcrypt hash.">
          <input
            id="register-password"
            className="input"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            required
            minLength={8}
          />
        </Field>
        <Field label="Confirm password" htmlFor="register-confirm">
          <input
            id="register-confirm"
            className="input"
            type="password"
            autoComplete="new-password"
            value={form.confirm}
            onChange={(event) => setForm({ ...form, confirm: event.target.value })}
            required
            minLength={8}
          />
        </Field>
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
          {busy ? <Spinner label="Creating account…" /> : 'Create account'}
        </button>
      </form>
    </AuthShell>
  );
}

export function Forgot() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api.forgot({ email: email.trim() });
      setSent(data);
    } catch (requestError) {
      setError(requestError.message || 'Could not start the reset.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Forgot password"
      subtitle="We'll create a single-use reset link that expires in 30 minutes."
      footer={
        <>
          <Link to="/login">Back to sign in</Link>
        </>
      }
    >
      {sent ? (
        <div className="stack">
          <Notice tone="success">
            If an account exists for that address, a reset link has been issued. Check your inbox.
          </Notice>
          {sent.resetUrl ? (
            <Notice>
              Email delivery is not configured on this deployment, so the reset link is shown here:{' '}
              <Link to={sent.resetUrl} className="link-btn">
                open reset page
              </Link>
            </Notice>
          ) : null}
          <Link className="btn btn-outline btn-block" to="/login">
            Return to sign in
          </Link>
        </div>
      ) : (
        <form className="stack" onSubmit={submit}>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field label="Email" htmlFor="forgot-email">
            <input
              id="forgot-email"
              className="input"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </Field>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <Spinner label="Sending…" /> : 'Send reset link'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export function Reset() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (form.password !== form.confirm) {
      setError('Those passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await api.resetPassword({ token, password: form.password });
      toast('Password updated. Please sign in.', 'success');
      navigate('/login', { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'Could not reset the password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Your reset link works once and expires after 30 minutes."
      footer={
        <>
          <Link to="/login">Back to sign in</Link>
        </>
      }
    >
      {!token ? (
        <Notice tone="error">
          This reset link is missing its token. Request a new one from the{' '}
          <Link to="/forgot-password" className="link-btn">
            forgot password
          </Link>{' '}
          page.
        </Notice>
      ) : (
        <form className="stack" onSubmit={submit}>
          {error ? <Notice tone="error">{error}</Notice> : null}
          <Field label="New password" htmlFor="reset-password" hint="Minimum 8 characters.">
            <input
              id="reset-password"
              className="input"
              type="password"
              autoComplete="new-password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              required
              minLength={8}
            />
          </Field>
          <Field label="Confirm new password" htmlFor="reset-confirm">
            <input
              id="reset-confirm"
              className="input"
              type="password"
              autoComplete="new-password"
              value={form.confirm}
              onChange={(event) => setForm({ ...form, confirm: event.target.value })}
              required
              minLength={8}
            />
          </Field>
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <Spinner label="Updating…" /> : 'Update password'}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
