import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, useTheme, useToast } from '../context.jsx';
import { Icon } from './ui.jsx';

const LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/create', label: 'Create' },
  { to: '/scanner', label: 'Scanner' },
  { to: '/gallery', label: 'Gallery', auth: true },
  { to: '/dashboard', label: 'Dashboard', auth: true },
  { to: '/about', label: 'About' },
];

function Brand() {
  return (
    <Link className="brand" to="/" aria-label="HiddenArt QR home">
      <span className="brand-mark">
        <Icon name="qr" size={20} strokeWidth={1.9} />
      </span>
      <span>
        HiddenArt<span className="brand-accent"> QR</span>
      </span>
    </Link>
  );
}

export function Nav() {
  const { theme, toggle } = useTheme();
  const { user, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  const visible = LINKS.filter((link) => !link.auth || user);

  const handleLogout = async () => {
    await logout();
    toast('Signed out. See you soon.', 'success');
    navigate('/');
  };

  return (
    <header className="nav">
      <div className="container nav-inner">
        <Brand />
        <nav className="nav-links" aria-label="Main navigation">
          {visible.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.end}
              className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
            >
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="nav-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={toggle}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          </button>
          {user ? (
            <Link className="btn btn-outline btn-sm" to="/dashboard">
              <Icon name="user" size={15} />
              {user.name.split(' ')[0]}
            </Link>
          ) : (
            <Link className="btn btn-ghost btn-sm" to="/login">
              Sign in
            </Link>
          )}
          <Link className="btn btn-primary btn-sm" to="/create">
            Create QR
          </Link>
          <button
            type="button"
            className="icon-btn menu-btn"
            onClick={() => setOpen((value) => !value)}
            aria-expanded={open}
            aria-label="Toggle navigation menu"
          >
            <Icon name={open ? 'close' : 'menu'} size={18} />
          </button>
        </div>
      </div>
      <div className={`mobile-menu${open ? ' open' : ''}`}>
        {visible.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end={link.end}
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            {link.label}
          </NavLink>
        ))}
        <NavLink to="/contact">Contact</NavLink>
        {user ? (
          <button type="button" className="link-btn" style={{ padding: '11px 12px' }} onClick={handleLogout}>
            Sign out
          </button>
        ) : (
          <NavLink to="/login">Sign in</NavLink>
        )}
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Brand />
            <p className="muted" style={{ marginTop: 12, fontSize: '0.88rem', maxWidth: 300 }}>
              Turn any photo into artistic QR artwork. Blended into the image, verified for scanning, ready to share.
            </p>
          </div>
          <div>
            <h4>Product</h4>
            <div className="footer-links">
              <Link to="/create">Create Hidden QR</Link>
              <Link to="/scanner">QR Scanner</Link>
              <Link to="/gallery">My Gallery</Link>
              <Link to="/dashboard">Dashboard</Link>
            </div>
          </div>
          <div>
            <h4>Company</h4>
            <div className="footer-links">
              <Link to="/about">About Us</Link>
              <Link to="/contact">Contact Us</Link>
              <Link to="/register">Create account</Link>
              <Link to="/login">Sign in</Link>
            </div>
          </div>
          <div>
            <h4>Legal</h4>
            <div className="footer-links">
              <Link to="/privacy">Privacy Policy</Link>
              <Link to="/terms">Terms and Conditions</Link>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} HiddenArt QR. All rights reserved.</span>
          <span className="row" style={{ gap: 8 }}>
            <Icon name="shield" size={14} />
            Artistic blending keeps your artwork — we keep a scan check.
          </span>
        </div>
      </div>
    </footer>
  );
}

export function Layout({ children }) {
  return (
    <div className="app">
      <Nav />
      <main className="main">{children}</main>
      <Footer />
    </div>
  );
}

export function Protected({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="container" style={{ padding: '80px 24px', textAlign: 'center' }}>
        <span className="spinner" style={{ margin: '0 auto', borderTopColor: 'var(--primary)' }} />
        <p className="muted" style={{ marginTop: 12 }}>
          Checking your session…
        </p>
      </div>
    );
  }
  if (!user) {
    return (
      <div className="container">
        <div className="auth-wrap">
          <div className="auth-card center">
            <span className="feature-icon" style={{ margin: '0 auto 14px' }}>
              <Icon name="lock" size={22} />
            </span>
            <h1>Sign in required</h1>
            <p className="muted" style={{ margin: '10px 0 20px' }}>
              Create a free account to keep your artwork, download it later and track scans.
            </p>
            <div className="row" style={{ justifyContent: 'center' }}>
              <Link className="btn btn-primary" to={`/login?next=${encodeURIComponent(location.pathname)}`}>
                Sign in
              </Link>
              <Link className="btn btn-outline" to="/register">
                Create account
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }
  return children;
}
