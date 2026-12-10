import { Link } from 'react-router-dom';
import { Icon } from '../components/ui.jsx';

const FEATURES = [
  {
    icon: 'palette',
    title: 'Artistic blending',
    text: 'Modules are tinted, textured and feathered into the photo so the artwork stays the star instead of a floating square.',
  },
  {
    icon: 'sliders',
    title: 'Full control',
    text: 'Colour, size, position, opacity, grain, contrast, brightness and error-correction level — all adjustable before export.',
  },
  {
    icon: 'shield',
    title: 'Scan-verified output',
    text: 'Every render is decoded with a real QR reader. If the blend is too soft, contrast is escalated automatically until it reads.',
  },
  {
    icon: 'download',
    title: 'HD exports',
    text: 'Download PNG, JPG or a 2400 px HD render, plus the original photo, with filenames that describe the link.',
  },
  {
    icon: 'gallery',
    title: 'Gallery & history',
    text: 'Your artwork is stored per account with creation dates, download counts and one-click delete.',
  },
  {
    icon: 'scan',
    title: 'Built-in scanner',
    text: 'Test any result instantly with your camera or by uploading the image — see the decoded destination before you share.',
  },
];

const STEPS = [
  { n: '01', title: 'Paste your link', text: 'Any http or https URL is validated and previewed before you generate.' },
  { n: '02', title: 'Add your image', text: 'Drop a JPG, PNG or WebP, or start from a studio sample, then crop and zoom.' },
  { n: '03', title: 'Tune the blend', text: 'Choose position, ink colour, intensity and grain until it looks like art.' },
  { n: '04', title: 'Export & share', text: 'Generate, check the before/after, then download or share the result.' },
];

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="container hero-inner">
          <div className="fade-up">
            <span className="eyebrow">
              <span className="eyebrow-dot" />
              Artistic QR studio
            </span>
            <h1 className="hero-title">
              Hide Your QR.
              <br />
              <span className="gradient-text">Reveal Your Link.</span>
            </h1>
            <p className="hero-sub">
              Transform ordinary images into beautiful artistic QR codes that secretly connect people to your website.
            </p>
            <div className="hero-cta">
              <Link className="btn btn-primary btn-lg" to="/create">
                <Icon name="sparkles" size={18} />
                Create Hidden QR Image
              </Link>
              <Link className="btn btn-outline btn-lg" to="/scanner">
                <Icon name="scan" size={18} />
                Test the scanner
              </Link>
            </div>
            <div className="hero-points">
              <span>
                <Icon name="check" size={15} /> No sign-up to try
              </span>
              <span>
                <Icon name="check" size={15} /> PNG · JPG · HD
              </span>
              <span>
                <Icon name="check" size={15} /> Works on every phone camera
              </span>
            </div>
          </div>
          <div className="hero-art fade-up" style={{ animationDelay: '120ms' }}>
            <div className="art-frame">
              <img
                src="/demo/after.png"
                alt="Artistic sample artwork with a hidden QR code blended into the scene"
                onError={(event) => {
                  event.currentTarget.onerror = null;
                  event.currentTarget.src = '/api/samples/aurora';
                }}
              />
              <span className="art-badge">
                <Icon name="qr" size={14} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Hidden QR inside
              </span>
              <span className="art-tag">
                <Icon name="scan" size={14} /> Scan me — points to example.com
              </span>
            </div>
            <div className="floating-chip one">
              <Icon name="shield" size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              Decoded &amp; verified
            </div>
            <div className="floating-chip two">
              <Icon name="download" size={14} style={{ verticalAlign: '-2px', marginRight: 6 }} />
              2400 px HD export
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">Why HiddenArt</span>
            <h2 className="section-title">A QR code that behaves like artwork</h2>
            <p className="section-sub">
              Real image processing, not a sticker. We analyse the photo module by module, adapt the QR ink to local
              colour, and keep just enough contrast for a phone camera to read it.
            </p>
          </div>
          <div className="grid-3">
            {FEATURES.map((feature) => (
              <article className="feature-card" key={feature.title}>
                <span className="feature-icon">
                  <Icon name={feature.icon} size={21} />
                </span>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 10 }}>
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">How it works</span>
            <h2 className="section-title">Four steps to a hidden link</h2>
          </div>
          <div className="grid-2" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
            {STEPS.map((step) => (
              <div className="step-card" key={step.n}>
                <span className="step-num">STEP {step.n}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 10 }}>
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">Studio samples</span>
            <h2 className="section-title">Start with artwork you like</h2>
            <p className="section-sub">
              No photo handy? Pick a studio sample and jump straight into the blend controls — or upload your own.
            </p>
          </div>
          <div className="sample-strip">
            {[
              { id: 'aurora', name: 'Aurora Peaks' },
              { id: 'dunes', name: 'Neon Dunes' },
              { id: 'bloom', name: 'Studio Bloom' },
              { id: 'city', name: 'Midnight City' },
            ].map((sample) => (
              <figure key={sample.id}>
                <Link to={`/create?sample=${sample.id}`} aria-label={`Use ${sample.name} in the studio`}>
                  <img src={`/api/samples/${sample.id}/thumb`} alt={sample.name} loading="lazy" />
                </Link>
                <figcaption>{sample.name}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="cta-band">
            <h2>Ready to hide your first link?</h2>
            <p>
              Every render is checked by a real QR decoder before it reaches you. If a blend is too soft, the studio
              strengthens it automatically — so you always know whether the artwork actually scans.
            </p>
            <div className="row">
              <Link className="btn btn-primary btn-lg" to="/create">
                <Icon name="qr" size={18} />
                Create Hidden QR Image
              </Link>
              <Link className="btn btn-ghost" to="/about">
                How the blend works
                <Icon name="arrowRight" size={16} />
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
