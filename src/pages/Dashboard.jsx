import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatBytes, formatDateTime } from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Field, Icon, Notice, PageHead, Spinner } from '../components/ui.jsx';

const TABS = [
  { id: 'overview', label: 'Overview', icon: 'dashboard' },
  { id: 'projects', label: 'Recent projects', icon: 'gallery' },
  { id: 'account', label: 'Account settings', icon: 'user' },
];

export default function Dashboard() {
  const { user, updateUser, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [form, setForm] = useState({ name: '', email: '', currentPassword: '', newPassword: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await api.dashboard();
      setData(payload);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Could not load your dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (user) setForm((current) => ({ ...current, name: user.name || '', email: user.email || '' }));
  }, [user]);

  const saveProfile = async (event) => {
    event.preventDefault();
    setFormError('');
    const payload = { name: form.name.trim(), email: form.email.trim() };
    if (form.newPassword) {
      payload.newPassword = form.newPassword;
      payload.currentPassword = form.currentPassword;
    }
    setSaving(true);
    try {
      const response = await api.updateProfile(payload);
      updateUser(response.user);
      toast('Profile updated.', 'success');
      setForm((current) => ({ ...current, currentPassword: '', newPassword: '' }));
    } catch (requestError) {
      setFormError(requestError.message || 'Could not save your profile.');
    } finally {
      setSaving(false);
    }
  };

  const signOut = async () => {
    await logout();
    toast('Signed out.');
    navigate('/');
  };

  const stats = data?.stats;
  const activity = data?.activity || [];
  const maxCount = Math.max(1, ...activity.map((day) => day.count));

  return (
    <div className="container">
      <PageHead eyebrow="Dashboard" title={`Welcome back${user?.name ? `, ${user.name.split(' ')[0]}` : ''}`}>
        Your generation activity, saved artwork and account controls in one place.
      </PageHead>

      <div className="tabs" role="tablist" aria-label="Dashboard sections">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`tab${tab === item.id ? ' active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            <Icon name={item.icon} size={15} /> {item.label}
          </button>
        ))}
      </div>

      {error ? <Notice tone="error">{error}</Notice> : null}

      {loading && !data ? (
        <div className="empty">
          <Spinner label="Loading dashboard…" />
        </div>
      ) : null}

      {tab === 'overview' && data ? (
        <>
          <div className="dash-grid">
            <article className="stat-card">
              <span className="stat-label">Total generated</span>
              <span className="stat-value">{stats.total}</span>
              <span className="stat-foot">Hidden QR images created</span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Verified scannable</span>
              <span className="stat-value">{stats.verified}</span>
              <span className="stat-foot">{stats.scannableRate}% decoded by the reader</span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Total downloads</span>
              <span className="stat-value">{stats.downloads}</span>
              <span className="stat-foot">PNG, JPG and HD exports</span>
            </article>
            <article className="stat-card">
              <span className="stat-label">Saved images</span>
              <span className="stat-value">{stats.saved}</span>
              <span className="stat-foot">{formatBytes(stats.bytes)} stored</span>
            </article>
          </div>

          <div className="grid-2" style={{ marginTop: 18, alignItems: 'start' }}>
            <section className="panel">
              <div className="panel-head">
                <h3>Activity · last 14 days</h3>
              </div>
              <div className="panel-body">
                <div className="activity" aria-label="Daily generation activity">
                  {activity.map((day) => (
                    <div
                      key={day.day}
                      className="activity-bar"
                      style={{ height: `${Math.max(6, (day.count / maxCount) * 100)}%` }}
                      title={`${day.day}: ${day.count} image${day.count === 1 ? '' : 's'}`}
                    >
                      <span>{day.count}</span>
                    </div>
                  ))}
                </div>
                <div className="activity-axis">
                  <span>{activity[0]?.day?.slice(5)}</span>
                  <span>{activity[activity.length - 1]?.day?.slice(5)}</span>
                </div>
              </div>
            </section>

            <section className="panel">
              <div className="panel-head">
                <h3>Top destinations</h3>
              </div>
              <div className="panel-body stack">
                {data.topLinks.length ? (
                  data.topLinks.map((link) => (
                    <div className="row" key={link.url} style={{ justifyContent: 'space-between', gap: 12 }}>
                      <span className="truncate mono" title={link.url} style={{ flex: 1 }}>
                        {link.url}
                      </span>
                      <span className="badge badge-muted">{link.c}</span>
                    </div>
                  ))
                ) : (
                  <p className="hint" style={{ margin: 0 }}>
                    No links yet — generate your first hidden QR to see it here.
                  </p>
                )}
                <Link className="btn btn-outline btn-sm" to="/create">
                  <Icon name="sparkles" size={15} /> Create another
                </Link>
              </div>
            </section>
          </div>
        </>
      ) : null}

      {tab === 'projects' ? (
        <section className="panel">
          <div className="panel-head">
            <h3>Recent projects</h3>
            <span className="spacer" />
            <Link className="btn btn-ghost btn-sm" to="/gallery">
              Open gallery <Icon name="arrowRight" size={15} />
            </Link>
          </div>
          <div className="panel-body">
            {data?.recent?.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Artwork</th>
                      <th>Destination</th>
                      <th>Created</th>
                      <th>Status</th>
                      <th>Downloads</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent.map((image) => (
                      <tr key={image.id}>
                        <td>
                          <img
                            src={image.imageUrl}
                            alt={`Artwork for ${image.url}`}
                            style={{ width: 64, height: 48, objectFit: 'cover', borderRadius: 8 }}
                            loading="lazy"
                          />
                        </td>
                        <td>
                          <span className="mono truncate" title={image.url} style={{ display: 'block', maxWidth: 240 }}>
                            {image.url}
                          </span>
                        </td>
                        <td>{formatDateTime(image.createdAt)}</td>
                        <td>
                          <span className={`badge ${image.scannable ? 'badge-success' : 'badge-warn'}`}>
                            {image.scannable ? 'Scannable' : 'Unverified'}
                          </span>
                        </td>
                        <td>{image.downloads}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="hint" style={{ margin: 0 }}>
                Nothing generated yet.{' '}
                <Link className="link-btn" to="/create">
                  Create your first hidden QR
                </Link>
                .
              </p>
            )}
          </div>
        </section>
      ) : null}

      {tab === 'account' ? (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <section className="panel">
            <div className="panel-head">
              <h3>Profile</h3>
            </div>
            <form className="panel-body stack" onSubmit={saveProfile}>
              {formError ? <Notice tone="error">{formError}</Notice> : null}
              <Field label="Full name" htmlFor="profile-name">
                <input
                  id="profile-name"
                  className="input"
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  required
                  minLength={2}
                  maxLength={80}
                />
              </Field>
              <Field label="Email address" htmlFor="profile-email">
                <input
                  id="profile-email"
                  className="input"
                  type="email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  required
                />
              </Field>
              <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '4px 0' }} />
              <Field label="Current password" htmlFor="profile-current" hint="Required only when setting a new password.">
                <input
                  id="profile-current"
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={form.currentPassword}
                  onChange={(event) => setForm({ ...form, currentPassword: event.target.value })}
                />
              </Field>
              <Field label="New password" htmlFor="profile-new" hint="At least 8 characters.">
                <input
                  id="profile-new"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={form.newPassword}
                  onChange={(event) => setForm({ ...form, newPassword: event.target.value })}
                />
              </Field>
              <div className="row">
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? <Spinner label="Saving…" /> : 'Save changes'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={signOut}>
                  <Icon name="logout" size={15} /> Sign out
                </button>
              </div>
            </form>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h3>Account details</h3>
            </div>
            <div className="panel-body stack">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="stat-label">Member since</span>
                <span>{formatDateTime(user?.createdAt)}</span>
              </div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="stat-label">Images stored</span>
                <span>{stats?.saved ?? 0}</span>
              </div>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="stat-label">Storage used</span>
                <span>{formatBytes(stats?.bytes ?? 0)}</span>
              </div>
              <Notice>
                Passwords are hashed with bcrypt and sessions use signed, http-only cookies. You can sign out of every
                session by changing your password.
              </Notice>
              <Link className="btn btn-outline btn-sm" to="/gallery">
                <Icon name="gallery" size={15} /> Manage saved images
              </Link>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
