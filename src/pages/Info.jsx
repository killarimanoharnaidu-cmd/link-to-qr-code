import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useToast } from '../context.jsx';
import { Field, Icon, Notice, PageHead, Spinner } from '../components/ui.jsx';

export function About() {
  return (
    <div className="container">
      <PageHead eyebrow="About us" title="Art first, technology underneath">
        HiddenArt QR was built for people who want a beautiful image to carry a working link — without a black-and-white
        block stamped on top of their artwork.
      </PageHead>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="panel">
          <div className="panel-head">
            <h3>How the blend works</h3>
          </div>
          <div className="panel-body stack">
            <p style={{ margin: 0 }}>
              The destination URL is encoded with a standard QR encoder at your chosen error-correction level. Each QR
              module is then sampled from the underlying photo: its colour, brightness and grain are reused, so the
              pattern reads as texture instead of a graphic.
            </p>
            <p style={{ margin: 0 }}>
              A contrast guard measures the luminance difference between dark and light modules. If the difference is
              too low for a camera to resolve, the renderer strengthens the modules automatically, and every result is
              decoded again server-side before it is offered to you.
            </p>
            <Notice>
              Invisibility is never guaranteed. Photography, printing, screen brightness and camera quality all affect
              scanning, so every image is verified and the app always tells you whether it decoded.
            </Notice>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h3>Principles</h3>
          </div>
          <div className="panel-body stack">
            {[
              ['Real output only', 'Every preview and gallery item is a generated file that was decoded server-side.'],
              ['Your links stay yours', 'Destination URLs are validated, stored with your artwork and never rewritten.'],
              ['Privacy by default', 'Guests can generate without an account; saving requires sign-in.'],
              ['No hidden extras', 'Downloads are the exact pixels you previewed, with a separate HD render on demand.'],
            ].map(([title, text]) => (
              <div className="row" key={title} style={{ alignItems: 'flex-start', gap: 12 }}>
                <span className="badge badge-success" aria-hidden="true">
                  <Icon name="check" size={14} />
                </span>
                <div>
                  <strong style={{ display: 'block', marginBottom: 2 }}>{title}</strong>
                  <span className="hint">{text}</span>
                </div>
              </div>
            ))}
            <Link className="btn btn-primary btn-sm" to="/create">
              <Icon name="sparkles" size={15} /> Try the studio
            </Link>
          </div>
        </section>
      </div>

      <section className="panel" style={{ marginTop: 18 }}>
        <div className="panel-head">
          <h3>Built with</h3>
        </div>
        <div className="panel-body">
          <div className="chips">
            {['React', 'Express', 'Sharp', 'qrcode', 'jsQR', 'SQLite', 'bcrypt', 'JWT'].map((tool) => (
              <span className="chip" key={tool}>
                {tool}
              </span>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

export function Contact() {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.contact(form);
      setSent(true);
      setForm({ name: '', email: '', message: '' });
      toast('Message received. Thank you!', 'success');
    } catch (requestError) {
      setError(requestError.message || 'Could not send your message.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container">
      <PageHead eyebrow="Contact us" title="Questions, bugs or feature requests">
        Send a message and it is stored with the project. For anything about a specific image, include its link.
      </PageHead>

      <div className="contact-grid">
        <section className="panel">
          <div className="panel-head">
            <h3>Send a message</h3>
          </div>
          <form className="panel-body stack" onSubmit={submit}>
            {error ? <Notice tone="error">{error}</Notice> : null}
            {sent ? <Notice tone="success">Your message was saved. We read every one.</Notice> : null}
            <Field label="Your name" htmlFor="contact-name">
              <input
                id="contact-name"
                className="input"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
                minLength={2}
                maxLength={80}
              />
            </Field>
            <Field label="Email" htmlFor="contact-email">
              <input
                id="contact-email"
                className="input"
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                required
              />
            </Field>
            <Field label="Message" htmlFor="contact-message" hint="At least 10 characters.">
              <textarea
                id="contact-message"
                className="input textarea"
                value={form.message}
                onChange={(event) => setForm({ ...form, message: event.target.value })}
                required
                minLength={10}
                maxLength={4000}
              />
            </Field>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? <Spinner label="Sending…" /> : 'Send message'}
            </button>
          </form>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h3>Support</h3>
          </div>
          <div className="panel-body stack">
            <div>
              <strong style={{ display: 'block' }}>Scanning problems</strong>
              <span className="hint">
                Try the Bold blend profile, raise QR size above 30% and export HD. Printing needs more contrast than
                screens.
              </span>
            </div>
            <div>
              <strong style={{ display: 'block' }}>Uploads</strong>
              <span className="hint">
                JPG, PNG and WebP up to 12 MB, resized server-side to keep files fast and storage small.
              </span>
            </div>
            <div>
              <strong style={{ display: 'block' }}>Accounts</strong>
              <span className="hint">
                Guest generation is unlimited; saving needs a free account. Password reset links expire after 30
                minutes.
              </span>
            </div>
            <Link className="btn btn-outline btn-sm" to="/scanner">
              <Icon name="scan" size={15} /> Test a scan
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

function LegalPage({ eyebrow, title, intro, sections }) {
  return (
    <div className="container">
      <PageHead eyebrow={eyebrow} title={title}>
        {intro}
      </PageHead>
      <section className="panel">
        <div className="panel-body stack" style={{ gap: 18 }}>
          {sections.map((section) => (
            <div key={section.heading}>
              <h3 style={{ fontSize: 17, marginBottom: 6 }}>{section.heading}</h3>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} style={{ margin: '0 0 8px' }}>
                  {paragraph}
                </p>
              ))}
            </div>
          ))}
        </div>
      </section>
      <p className="hint" style={{ marginTop: 14 }}>
        Last updated 1 January 2026. See also our{' '}
        <Link className="link-btn" to="/terms">
          Terms
        </Link>{' '}
        and{' '}
        <Link className="link-btn" to="/privacy">
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
}

export function Privacy() {
  return (
    <LegalPage
      eyebrow="Privacy policy"
      title="What we store, and why"
      intro="HiddenArt QR keeps the data needed to generate, save and serve your artwork. No advertising or analytics trackers are included."
      sections={[
        {
          heading: 'Account data',
          paragraphs: [
            'When you register we store your name, email address, a bcrypt password hash and the account creation date. Plain-text passwords are never written to the database or logs.',
            'Sessions use a signed, http-only cookie containing your user id. Signing out clears it immediately.',
          ],
        },
        {
          heading: 'Images and destinations',
          paragraphs: [
            'Generated images are stored with their destination URL, the settings used to create them and their download count. Guests generate without an account; those results are not saved to a gallery.',
            'Uploaded source images are stored alongside the generated artwork so that before/after previews, re-renders and downloads stay available to the account that owns them.',
          ],
        },
        {
          heading: 'Third parties',
          paragraphs: [
            'Image processing happens on the server that hosts this application. The app does not send your images or links to external analytics or advertising services.',
          ],
        },
        {
          heading: 'Your controls',
          paragraphs: [
            'You can delete any saved image from the gallery, which removes both the generated file and its source. Deleting an account removes its images and records.',
            'Password reset links are single-use and expire after 30 minutes.',
          ],
        },
      ]}
    />
  );
}

export function Terms() {
  return (
    <LegalPage
      eyebrow="Terms & conditions"
      title="Using HiddenArt QR"
      intro="By generating artwork here you agree to use the service responsibly and lawfully."
      sections={[
        {
          heading: 'Acceptable use',
          paragraphs: [
            'You must own or have permission to use every image you upload. Do not create QR codes that point to malware, phishing pages, illegal content or material that infringes the rights of others.',
            'Destination URLs are validated before generation; unsafe schemes and private network addresses are rejected.',
          ],
        },
        {
          heading: 'Scannability',
          paragraphs: [
            'Each render is decoded server-side before it is offered. Even so, scanning depends on the device, print quality and viewing conditions. The service does not guarantee that every camera or scanner will resolve every image.',
            'Artistic blending can reduce contrast by design. Use higher error correction, a larger QR size or the Bold profile when reliability matters more than subtlety.',
          ],
        },
        {
          heading: 'Availability and liability',
          paragraphs: [
            'The service is provided as-is without warranties. Generated files are served for the lifetime of your account or until you delete them.',
            'You are responsible for the links you encode and for keeping your account credentials secure.',
          ],
        },
        {
          heading: 'Changes',
          paragraphs: [
            'Features may change as the application evolves. Material changes to these terms will be reflected on this page.',
          ],
        },
      ]}
    />
  );
}
