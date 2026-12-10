import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  api,
  copyText,
  formatBytes,
  imageDownloadUrl,
  normalizeUrlInput,
  triggerDownload,
} from '../api.js';
import { useAuth, useToast } from '../context.jsx';
import { Field, Icon, Notice, RangeField, Spinner, useObjectUrl } from '../components/ui.jsx';

const DEFAULTS = {
  qrColor: '#0B1020',
  qrSize: 62,
  position: 'center',
  blend: 'balanced',
  intensity: 62,
  opacity: 92,
  contrast: 100,
  brightness: 100,
  ecc: 'H',
  grain: 12,
  margin: 6,
  exportWidth: 1200,
};

const BLENDS = [
  { id: 'soft', label: 'Airy' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'bold', label: 'Bold' },
  { id: 'duotone', label: 'Duotone' },
];

const POSITIONS = [
  'top-left', 'top-center', 'top-right',
  'middle-left', 'center', 'middle-right',
  'bottom-left', 'bottom-center', 'bottom-right',
];

const ECC = [
  { id: 'L', label: 'L · 7%' },
  { id: 'M', label: 'M · 15%' },
  { id: 'Q', label: 'Q · 25%' },
  { id: 'H', label: 'H · 30%' },
];

const EXPORTS = [900, 1200, 1600, 2400];

const STEPS = [
  { id: 1, label: 'Enter URL', icon: 'link' },
  { id: 2, label: 'Upload image', icon: 'image' },
  { id: 3, label: 'Customize', icon: 'sliders' },
  { id: 4, label: 'Generate & save', icon: 'sparkles' },
];

export default function Create() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();

  const [url, setUrl] = useState(searchParams.get('url') || '');
  const [settings, setSettings] = useState(DEFAULTS);
  const [file, setFile] = useState(null);
  const [sampleId, setSampleId] = useState(searchParams.get('sample') || null);
  const [samples, setSamples] = useState([]);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragOver, setDragOver] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState('');
  const [activeStep, setActiveStep] = useState(1);

  const fileUrl = useObjectUrl(file);
  const inputRef = useRef(null);
  const resultRef = useRef(null);
  const cropRef = useRef(null);
  const dragState = useRef(null);
  const sectionRefs = {
    1: useRef(null),
    2: useRef(null),
    3: useRef(null),
    4: useRef(null),
  };

  useEffect(() => {
    let active = true;
    api
      .samples()
      .then((data) => {
        if (active) setSamples(data.samples || []);
      })
      .catch(() => {
        if (active) setSamples([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const normalized = normalizeUrlInput(url);
  const activeSample = useMemo(() => samples.find((s) => s.id === sampleId) || null, [samples, sampleId]);
  const previewSrc = fileUrl || activeSample?.imageUrl || null;

  const update = useCallback((key, value) => {
    setSettings((current) => ({ ...current, [key]: value }));
  }, []);

  const goTo = (step) => {
    setActiveStep(step);
    const node = sectionRefs[step].current;
    if (node) node.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const acceptFile = (nextFile) => {
    if (!nextFile) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(nextFile.type)) {
      setError('Only JPG, JPEG, PNG and WebP images are supported.');
      return;
    }
    if (nextFile.size > 15 * 1024 * 1024) {
      setError('That image is larger than 15 MB. Please pick a smaller file.');
      return;
    }
    setError('');
    setFile(nextFile);
    setSampleId(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setResult(null);
    setActiveStep(2);
  };

  const onDrop = (event) => {
    event.preventDefault();
    setDragOver(false);
    const dropped = event.dataTransfer?.files?.[0];
    acceptFile(dropped);
  };

  const pickSample = (id) => {
    setSampleId(id);
    setFile(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setResult(null);
    setActiveStep(2);
  };

  const onPointerDown = (event) => {
    if (zoom <= 1) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragState.current = { x: event.clientX, y: event.clientY, pan };
  };

  const onPointerMove = (event) => {
    if (!dragState.current) return;
    const rect = cropRef.current?.getBoundingClientRect();
    if (!rect) return;
    const scale = Math.max(1, zoom - 1);
    const dx = (event.clientX - dragState.current.x) / (rect.width / 2) / scale;
    const dy = (event.clientY - dragState.current.y) / (rect.height / 2) / scale;
    setPan({
      x: Math.max(-1, Math.min(1, dragState.current.pan.x - dx)),
      y: Math.max(-1, Math.min(1, dragState.current.pan.y - dy)),
    });
  };

  const onPointerUp = () => {
    dragState.current = null;
  };

  const cropSettings = () => {
    const w = 1 / zoom;
    const h = 1 / zoom;
    return {
      x: Number(((1 - w) * (0.5 + 0.5 * pan.x)).toFixed(4)),
      y: Number(((1 - h) * (0.5 + 0.5 * pan.y)).toFixed(4)),
      w: Number(w.toFixed(4)),
      h: Number(h.toFixed(4)),
    };
  };

  const generate = async () => {
    const target = normalizeUrlInput(url);
    if (!target) {
      setError('Enter a valid http:// or https:// link with a real domain, for example https://example.com/launch');
      goTo(1);
      return;
    }
    if (!file && !sampleId) {
      setError('Upload an image or choose one of the studio samples first.');
      goTo(2);
      return;
    }
    setError('');
    setGenerating(true);
    try {
      const form = new FormData();
      form.append('url', target);
      form.append('settings', JSON.stringify({ ...settings, crop: cropSettings() }));
      if (file) form.append('image', file);
      else form.append('sampleId', sampleId);
      const data = await api.generate(form);
      setResult(data);
      setActiveStep(4);
      if (data.scannable) {
        toast('Hidden QR generated and verified by the decoder.', 'success');
      } else {
        toast('Generated, but the decoder could not read it. Try a larger QR or a bolder blend.', 'error');
      }
      window.setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    } catch (requestError) {
      setError(requestError.message || 'Generation failed. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  const download = async (format, hd) => {
    if (!result?.image) return;
    const key = `${format}${hd ? '-hd' : ''}`;
    setDownloading(key);
    try {
      triggerDownload(imageDownloadUrl(result.image, { format, hd }));
      toast(`${hd ? 'HD ' : ''}${format.toUpperCase()} download started.`, 'success');
    } finally {
      window.setTimeout(() => setDownloading(''), 900);
    }
  };

  const copyLink = async () => {
    if (!result?.image) return;
    const ok = await copyText(result.image.url);
    toast(ok ? 'Destination link copied.' : 'Could not copy the link.', ok ? 'success' : 'error');
  };

  const share = async () => {
    if (!result?.image) return;
    const data = {
      title: 'HiddenArt QR',
      text: `Scan this artwork to open ${result.image.url}`,
      url: result.image.url,
    };
    if (navigator.share) {
      try {
        await navigator.share(data);
        return;
      } catch {
        /* user cancelled or unsupported payload — fall back to copying */
      }
    }
    const ok = await copyText(result.image.url);
    toast(ok ? 'Link copied — share the image file with it.' : 'Sharing is not available here.', ok ? 'success' : 'error');
  };

  const qrBoxStyle = () => {
    const size = Math.min(92, Math.max(20, settings.qrSize));
    const margin = Math.min(40, Math.max(0, settings.margin));
    const [v, h] = settings.position.split('-');
    const vertical = { top: `calc(${margin}% * 0.6)`, middle: '50%', center: '50%', bottom: 'auto' }[v];
    const horizontal = { left: `calc(${margin}% * 0.6)`, center: '50%', right: 'auto' }[h];
    const style = {
      width: `${size}%`,
      height: `${size}%`,
      left: h === 'left' ? horizontal : h === 'right' ? 'auto' : horizontal,
      right: h === 'right' ? `calc(${margin}% * 0.6)` : 'auto',
      top: v === 'bottom' ? 'auto' : vertical,
      bottom: v === 'bottom' ? `calc(${margin}% * 0.6)` : 'auto',
      transform: `${h === 'center' ? 'translateX(-50%)' : ''} ${v === 'middle' || v === 'center' ? 'translateY(-50%)' : ''}`.trim(),
      border: '1.5px dashed rgba(163,230,53,.85)',
      background: 'rgba(163,230,53,.08)',
      boxShadow: '0 0 0 1px rgba(6,10,20,.35)',
    };
    return style;
  };

  return (
    <div className="container">
      <div className="page-head">
        <span className="eyebrow">
          <Icon name="sparkles" size={14} />
          Studio
        </span>
        <h1>Create a hidden QR image</h1>
        <p>
          Paste a link, choose artwork and blend a real, scannable QR code into it. Every render is decoded before you
          download it.
        </p>
      </div>

      <div className="studio-grid">
        <aside className="card steps-panel" aria-label="Steps">
          {STEPS.map((step) => (
            <button
              key={step.id}
              type="button"
              className={`step-item${activeStep === step.id ? ' active' : ''}${result && step.id === 4 ? ' done' : ''}`}
              onClick={() => goTo(step.id)}
            >
              <span className="step-index">
                {result && step.id === 4 ? <Icon name="check" size={13} /> : step.id}
              </span>
              <span>{step.label}</span>
            </button>
          ))}
          <div className="hint" style={{ padding: '10px 12px', borderTop: '1px solid var(--border)', marginTop: 6 }}>
            {user ? (
              <>
                <Icon name="user" size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                Signed in as {user.name.split(' ')[0]} — results are saved to your gallery.
              </>
            ) : (
              <>
                <Icon name="info" size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
                You can generate without an account. <Link to="/login" className="link-btn">Sign in</Link> to keep a
                gallery.
              </>
            )}
          </div>
        </aside>

        <div className="studio-main">
          {error ? <Notice tone="error">{error}</Notice> : null}

          {/* Step 1 */}
          <section className="panel" ref={sectionRefs[1]}>
            <div className="panel-head">
              <span className="step-index">1</span>
              <h3>Destination link</h3>
              <span className="spacer" />
              <span className="badge">http · https</span>
            </div>
            <div className="panel-body stack">
              <Field
                label="Website URL"
                htmlFor="url-input"
                hint="The exact URL is encoded in the QR code. Nothing is fetched from your server-side."
              >
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                  <input
                    id="url-input"
                    className="input"
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    placeholder="https://your-website.com/page"
                    value={url}
                    onChange={(event) => setUrl(event.target.value)}
                    onBlur={() => {
                      const next = normalizeUrlInput(url);
                      if (next && next !== url) setUrl(next);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => {
                      const next = normalizeUrlInput(url);
                      if (next) setUrl(next);
                    }}
                  >
                    Normalise
                  </button>
                </div>
              </Field>
              {url ? (
                normalized ? (
                  <div className="notice">
                    <Icon name="check" size={17} style={{ color: 'var(--accent)', marginTop: 2 }} />
                    <div>
                      <strong>Link ready.</strong> Scanners will open{' '}
                      <span className="mono" style={{ color: 'var(--secondary)' }}>
                        {normalized}
                      </span>
                    </div>
                  </div>
                ) : (
                  <Notice tone="error">That does not look like a public http(s) link. Check the address.</Notice>
                )
              ) : null}
              <div className="row">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => goTo(2)}>
                  Next: choose image
                  <Icon name="arrowRight" size={15} />
                </button>
              </div>
            </div>
          </section>

          {/* Step 2 */}
          <section className="panel" ref={sectionRefs[2]}>
            <div className="panel-head">
              <span className="step-index">2</span>
              <h3>Background artwork</h3>
              <span className="spacer" />
              <span className="badge">JPG · PNG · WebP · ≤ 15 MB</span>
            </div>
            <div className="panel-body stack">
              <div
                className={`dropzone${dragOver ? ' is-drag' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => inputRef.current?.click()}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    inputRef.current?.click();
                  }
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={onDrop}
              >
                <span className="dropzone-icon">
                  <Icon name="upload" size={24} />
                </span>
                <strong>{file ? file.name : 'Drop your image here or click to browse'}</strong>
                <span>{file ? formatBytes(file.size) : 'Use a photo with detail and texture for the best blend.'}</span>
                <input
                  ref={inputRef}
                  className="sr-only"
                  type="file"
                  accept="image/jpeg,image/jpg,image/png,image/webp"
                  onChange={(event) => acceptFile(event.target.files?.[0])}
                />
              </div>

              <div>
                <div className="label" style={{ marginBottom: 8 }}>
                  <span>Studio samples</span>
                  <span className="hint">Click to use</span>
                </div>
                <div className="sample-grid">
                  {samples.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      className={`sample-card${sampleId === sample.id ? ' active' : ''}`}
                      onClick={() => pickSample(sample.id)}
                      title={sample.description}
                    >
                      <img src={sample.thumbUrl} alt={sample.name} loading="lazy" />
                      <span>{sample.name}</span>
                    </button>
                  ))}
                  {!samples.length
                    ? [1, 2, 3, 4].map((n) => (
                        <div className="sample-card" key={n} aria-hidden="true" style={{ opacity: 0.35 }} />
                      ))
                    : null}
                </div>
              </div>

              {previewSrc ? (
                <div className="crop-wrap">
                  <div
                    className="crop-stage"
                    ref={cropRef}
                    onPointerDown={onPointerDown}
                    onPointerMove={onPointerMove}
                    onPointerUp={onPointerUp}
                    onPointerCancel={onPointerUp}
                    style={{ cursor: zoom > 1 ? 'grab' : 'default', touchAction: 'none' }}
                  >
                    <img
                      src={previewSrc}
                      alt="Selected artwork preview"
                      style={{
                        width: `${zoom * 100}%`,
                        height: `${zoom * 100}%`,
                        left: `${-pan.x * (zoom - 1) * 50}%`,
                        top: `${-pan.y * (zoom - 1) * 50}%`,
                        objectFit: 'cover',
                      }}
                    />
                    <div className="qr-overlay" style={qrBoxStyle()} aria-hidden="true" />
                    <span className="crop-guide" aria-hidden="true" />
                  </div>
                  <div className="form-row">
                    <RangeField
                      label="Crop zoom"
                      value={Math.round(zoom * 100)}
                      min={100}
                      max={250}
                      onChange={(value) => setZoom(value / 100)}
                      suffix="%"
                      hint={zoom > 1 ? 'Drag the image to reposition the crop.' : 'Increase zoom to crop in.'}
                    />
                    <Field label="Reset framing" hint="Crop is applied to the original photo on the server.">
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => {
                          setZoom(1);
                          setPan({ x: 0, y: 0 });
                        }}
                      >
                        Reset crop
                      </button>
                    </Field>
                  </div>
                </div>
              ) : null}

              <div className="row">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => goTo(3)}>
                  Next: customize
                  <Icon name="arrowRight" size={15} />
                </button>
              </div>
            </div>
          </section>

          {/* Step 3 */}
          <section className="panel" ref={sectionRefs[3]}>
            <div className="panel-head">
              <span className="step-index">3</span>
              <h3>Artistic QR customization</h3>
              <span className="spacer" />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setSettings(DEFAULTS);
                  toast('Design reset to the balanced preset.');
                }}
              >
                Reset design
              </button>
            </div>
            <div className="panel-body stack">
              <div className="form-row">
                <Field label="QR ink colour" htmlFor="qr-color" hint="The decoder only needs luminance contrast.">
                  <div className="color-input">
                    <input
                      id="qr-color"
                      type="color"
                      value={settings.qrColor}
                      onChange={(event) => update('qrColor', event.target.value)}
                      aria-label="QR colour picker"
                    />
                    <input
                      className="input"
                      value={settings.qrColor}
                      onChange={(event) => update('qrColor', event.target.value)}
                      aria-label="QR colour hex value"
                    />
                  </div>
                </Field>
                <Field label="Error correction" htmlFor="ecc" hint="Higher levels survive more damage and blending.">
                  <select
                    id="ecc"
                    className="select"
                    value={settings.ecc}
                    onChange={(event) => update('ecc', event.target.value)}
                  >
                    {ECC.map((level) => (
                      <option key={level.id} value={level.id}>
                        {level.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="form-row">
                <Field label="Blend style" hint="How strongly the modules take on the photo's own colours.">
                  <div className="chips">
                    {BLENDS.map((blend) => (
                      <button
                        key={blend.id}
                        type="button"
                        className={`chip${settings.blend === blend.id ? ' active' : ''}`}
                        onClick={() => update('blend', blend.id)}
                      >
                        {blend.label}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Position" hint="Nine anchors, plus a margin slider below.">
                  <div className="position-grid">
                    {POSITIONS.map((position) => (
                      <button
                        key={position}
                        type="button"
                        className={`pos-btn${settings.position === position ? ' active' : ''}`}
                        onClick={() => update('position', position)}
                        aria-label={`Place QR ${position.replace('-', ' ')}`}
                        title={position.replace('-', ' ')}
                      />
                    ))}
                  </div>
                </Field>
              </div>

              <div className="form-row">
                <RangeField
                  label="QR size"
                  value={settings.qrSize}
                  min={20}
                  max={92}
                  onChange={(value) => update('qrSize', value)}
                  hint="Larger codes scan more reliably on small screens."
                />
                <RangeField
                  label="Blend intensity"
                  value={settings.intensity}
                  min={0}
                  max={100}
                  onChange={(value) => update('intensity', value)}
                  hint="Higher values keep the code sharper but more visible."
                />
                <RangeField
                  label="QR opacity"
                  value={settings.opacity}
                  min={0}
                  max={100}
                  onChange={(value) => update('opacity', value)}
                />
                <RangeField
                  label="Edge margin"
                  value={settings.margin}
                  min={0}
                  max={40}
                  onChange={(value) => update('margin', value)}
                />
                <RangeField
                  label="Texture grain"
                  value={settings.grain}
                  min={0}
                  max={100}
                  onChange={(value) => update('grain', value)}
                  hint="Adds film grain so the code looks photographic."
                />
                <RangeField
                  label="Image brightness"
                  value={settings.brightness}
                  min={50}
                  max={200}
                  onChange={(value) => update('brightness', value)}
                />
                <RangeField
                  label="Image contrast"
                  value={settings.contrast}
                  min={50}
                  max={200}
                  onChange={(value) => update('contrast', value)}
                />
                <Field label="Export width" htmlFor="export-width" hint="The saved file is generated at this width.">
                  <select
                    id="export-width"
                    className="select"
                    value={settings.exportWidth}
                    onChange={(event) => update('exportWidth', Number(event.target.value))}
                  >
                    {EXPORTS.map((width) => (
                      <option key={width} value={width}>
                        {width} px{width === 1200 ? ' (recommended)' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <Notice>
                <strong>Scanning first.</strong> After generating we decode the file with a QR reader. If the blend is
                too soft we strengthen contrast automatically — up to three times — and tell you the result.
              </Notice>

              <div className="row">
                <button type="button" className="btn btn-outline btn-sm" onClick={() => goTo(4)}>
                  Next: generate
                  <Icon name="arrowRight" size={15} />
                </button>
              </div>
            </div>
          </section>

          {/* Step 4 */}
          <section className="panel" ref={sectionRefs[4]}>
            <div className="panel-head">
              <span className="step-index">4</span>
              <h3>Generate</h3>
              <span className="spacer" />
              <span className="badge">
                {settings.exportWidth} px · {settings.ecc} ECC
              </span>
            </div>
            <div className="panel-body stack">
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                onClick={generate}
                disabled={generating}
              >
                {generating ? <Spinner label="Blending & verifying…" /> : (
                  <>
                    <Icon name="sparkles" size={19} />
                    Generate Hidden QR
                  </>
                )}
              </button>
              <div className="row" style={{ justifyContent: 'center' }}>
                <span className="hint">
                  {normalized ? `Encodes ${normalized}` : 'Add a URL to enable generation'}
                </span>
                {!user ? (
                  <span className="hint">
                    · <Link to="/login" className="link-btn">Sign in</Link> to save to your gallery
                  </span>
                ) : null}
              </div>
            </div>
          </section>

          {/* Result */}
          <section ref={resultRef}>
            {result?.image ? (
              <div className="panel" style={{ marginTop: 4 }}>
                <div className="panel-head">
                  <h3>Your hidden QR artwork</h3>
                  <span className="spacer" />
                  {result.scannable ? (
                    <span className="result-badge badge-success">
                      <Icon name="check" size={14} /> Verified scannable
                    </span>
                  ) : (
                    <span className="result-badge badge-warn">
                      <Icon name="alert" size={14} /> Not decoded yet
                    </span>
                  )}
                </div>
                <div className="panel-body stack">
                  <div className="compare">
                    <div className="compare-pane">
                      <header>
                        <span>Before · original</span>
                        <span>{result.image.sourceUrl ? 'source' : '—'}</span>
                      </header>
                      {result.image.sourceUrl ? (
                        <img src={result.image.sourceUrl} alt="Original uploaded artwork" />
                      ) : (
                        <div className="crop-stage" style={{ aspectRatio: '4 / 3' }} />
                      )}
                    </div>
                    <div className="compare-pane">
                      <header>
                        <span>After · hidden QR</span>
                        <span>{result.image.width} px</span>
                      </header>
                      <img src={result.image.imageUrl} alt="Generated artwork with hidden QR code" />
                    </div>
                  </div>

                  <div className="row">
                    <span className="badge">
                      <Icon name="qr" size={13} /> {result.image.width}×{result.image.height}
                    </span>
                    <span className="badge">
                      <Icon name="layers" size={13} /> {result.attempts} blend pass{result.attempts === 1 ? '' : 'es'}
                    </span>
                    <span className="badge">
                      <Icon name="link" size={13} /> {result.image.url}
                    </span>
                    {result.image.saved ? (
                      <span className="badge">
                        <Icon name="gallery" size={13} /> Saved to gallery
                      </span>
                    ) : null}
                  </div>

                  {!result.scannable ? (
                    <Notice tone="error">
                      The decoder could not read this blend yet. Increase QR size, pick a bolder blend, or lower grain —
                      then regenerate. The image is still downloadable for reference.
                    </Notice>
                  ) : (
                    <Notice tone="success">
                      Decoded successfully as <span className="mono">{result.decodedUrl}</span>. Test it yourself with
                      the <Link to="/scanner" className="link-btn">scanner</Link>.
                    </Notice>
                  )}

                  <div className="download-grid">
                    <button type="button" className="dl-card" onClick={() => download('png', false)} disabled={downloading === 'png'}>
                      <Icon name="download" size={17} />
                      <strong>Download PNG</strong>
                      <span>Lossless, full size</span>
                    </button>
                    <button type="button" className="dl-card" onClick={() => download('jpg', false)} disabled={downloading === 'jpg'}>
                      <Icon name="download" size={17} />
                      <strong>Download JPG</strong>
                      <span>Smaller, photo friendly</span>
                    </button>
                    <button
                      type="button"
                      className="dl-card"
                      onClick={() => download('png', true)}
                      disabled={downloading === 'png-hd'}
                    >
                      <Icon name="layers" size={17} />
                      <strong>HD export</strong>
                      <span>Re-rendered at 2400 px</span>
                    </button>
                    <a
                      className="dl-card"
                      href={result.image.sourceUrl || '#'}
                      download
                      onClick={(event) => {
                        if (!result.image.sourceUrl) event.preventDefault();
                      }}
                    >
                      <Icon name="image" size={17} />
                      <strong>Original image</strong>
                      <span>Your source artwork</span>
                    </a>
                  </div>

                  <div className="row">
                    <button type="button" className="btn btn-outline btn-sm" onClick={copyLink}>
                      <Icon name="copy" size={15} /> Copy URL
                    </button>
                    <button type="button" className="btn btn-outline btn-sm" onClick={share}>
                      <Icon name="share" size={15} /> Share image
                    </button>
                    <a className="btn btn-outline btn-sm" href={result.image.imageUrl} target="_blank" rel="noreferrer">
                      <Icon name="external" size={15} /> Open full size
                    </a>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        goTo(3);
                        toast('Adjust the design, then generate again.');
                      }}
                    >
                      <Icon name="sliders" size={15} /> Adjust &amp; regenerate
                    </button>
                    {user ? (
                      <Link className="btn btn-ghost btn-sm" to="/gallery">
                        <Icon name="gallery" size={15} /> My gallery
                      </Link>
                    ) : (
                      <Link className="btn btn-ghost btn-sm" to="/register">
                        <Icon name="user" size={15} /> Create account to keep these
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="empty">
                <span className="feature-icon" style={{ marginBottom: 0 }}>
                  <Icon name="qr" size={22} />
                </span>
                <h3>Your result will appear here</h3>
                <p>
                  The generated artwork, before/after preview, scan verification and every download option show up in
                  this panel.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
