import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  api,
  copyText,
  formatBytes,
  formatDateTime,
  imageDownloadUrl,
  triggerDownload,
} from '../api.js';
import { useToast } from '../context.jsx';
import { Empty, Field, Icon, Modal, Notice, PageHead, Spinner } from '../components/ui.jsx';

const SORTS = [
  { id: 'newest', label: 'Newest first' },
  { id: 'oldest', label: 'Oldest first' },
  { id: 'downloads', label: 'Most downloaded' },
];

export default function Gallery() {
  const toast = useToast();
  const [images, setImages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('newest');
  const [scannable, setScannable] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selected, setSelected] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.gallery({ q, sort, scannable, from, to });
      setImages(data.images || []);
    } catch (requestError) {
      setError(requestError.message || 'Could not load your gallery.');
    } finally {
      setLoading(false);
    }
  }, [q, sort, scannable, from, to]);

  useEffect(() => {
    const timer = window.setTimeout(load, q ? 300 : 0);
    return () => window.clearTimeout(timer);
  }, [load, q]);

  const activeFilters = useMemo(
    () => Boolean(q || scannable || from || to) || sort !== 'newest',
    [q, scannable, from, to, sort],
  );

  const resetFilters = () => {
    setQ('');
    setSort('newest');
    setScannable('');
    setFrom('');
    setTo('');
  };

  const download = (image, format, hd = false) => {
    triggerDownload(imageDownloadUrl(image, { format, hd }));
    toast(`${hd ? 'HD ' : ''}${format.toUpperCase()} download started.`, 'success');
  };

  const copy = async (value) => {
    const ok = await copyText(value);
    toast(ok ? 'Destination link copied.' : 'Copy is unavailable here.', ok ? 'success' : 'error');
  };

  const remove = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.deleteImage(pendingDelete.id);
      setImages((current) => current.filter((item) => item.id !== pendingDelete.id));
      if (selected?.id === pendingDelete.id) setSelected(null);
      toast('Image deleted from your gallery.', 'success');
      setPendingDelete(null);
    } catch (requestError) {
      toast(requestError.message || 'Delete failed.', 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="container">
      <PageHead eyebrow="My gallery" title="Your hidden QR artwork">
        Every render you created while signed in, with creation dates, scan status and download history.
      </PageHead>

      <div className="card card-pad" style={{ marginBottom: 18 }}>
        <div className="filters">
          <Field label="Search" htmlFor="gallery-search">
            <input
              id="gallery-search"
              className="input"
              type="search"
              placeholder="Search by URL or title"
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
          </Field>
          <Field label="Sort" htmlFor="gallery-sort">
            <select id="gallery-sort" className="select" value={sort} onChange={(event) => setSort(event.target.value)}>
              {SORTS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Scan status" htmlFor="gallery-scannable">
            <select
              id="gallery-scannable"
              className="select"
              value={scannable}
              onChange={(event) => setScannable(event.target.value)}
            >
              <option value="">All images</option>
              <option value="yes">Verified scannable</option>
              <option value="no">Not verified</option>
            </select>
          </Field>
          <Field label="Created from" htmlFor="gallery-from">
            <input
              id="gallery-from"
              className="input"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </Field>
          <Field label="Created to" htmlFor="gallery-to">
            <input
              id="gallery-to"
              className="input"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </Field>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={resetFilters} disabled={!activeFilters}>
              <Icon name="close" size={15} /> Clear
            </button>
          </div>
        </div>
      </div>

      {error ? <Notice tone="error">{error}</Notice> : null}

      {loading ? (
        <div className="empty">
          <Spinner label="Loading gallery…" />
        </div>
      ) : images.length === 0 ? (
        <Empty
          icon="gallery"
          title={activeFilters ? 'No images match those filters' : 'Your gallery is empty'}
          description={
            activeFilters
              ? 'Try clearing the search or widening the date range.'
              : 'Generate your first hidden QR artwork and it will be saved here automatically.'
          }
          action={
            <Link className="btn btn-primary" to="/create">
              <Icon name="sparkles" size={16} /> Create hidden QR
            </Link>
          }
        />
      ) : (
        <>
          <div className="row" style={{ marginBottom: 12, justifyContent: 'space-between' }}>
            <span className="hint" style={{ margin: 0 }}>
              {images.length} image{images.length === 1 ? '' : 's'}
            </span>
            <Link className="btn btn-outline btn-sm" to="/create">
              <Icon name="sparkles" size={15} /> New hidden QR
            </Link>
          </div>
          <div className="gallery-grid">
            {images.map((image) => (
              <article className="gallery-card" key={image.id}>
                <button
                  type="button"
                  className="gallery-thumb"
                  onClick={() => setSelected(image)}
                  aria-label={`Open ${image.title}`}
                >
                  <img src={image.imageUrl} alt={`Hidden QR artwork for ${image.url}`} loading="lazy" />
                  <span className={`badge ${image.scannable ? 'badge-success' : 'badge-warn'}`}>
                    {image.scannable ? 'Scannable' : 'Unverified'}
                  </span>
                </button>
                <div className="gallery-meta">
                  <span className="gallery-url truncate" title={image.url}>
                    {image.url}
                  </span>
                  <span className="hint" style={{ margin: 0 }}>
                    {formatDateTime(image.createdAt)} · {image.width}×{image.height} · {formatBytes(image.sizeBytes)}
                  </span>
                  <span className="hint" style={{ margin: 0 }}>
                    {image.downloads} download{image.downloads === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="gallery-actions">
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => download(image, 'png')}>
                    <Icon name="download" size={14} /> PNG
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => download(image, 'jpg')}>
                    <Icon name="download" size={14} /> JPG
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => copy(image.url)}
                    aria-label="Copy destination link"
                  >
                    <Icon name="copy" size={14} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setPendingDelete(image)}
                    aria-label="Delete image"
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {selected ? (
        <Modal
          title={selected.title || 'Hidden QR artwork'}
          onClose={() => setSelected(null)}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPendingDelete(selected)}>
                <Icon name="trash" size={15} /> Delete
              </button>
              <button type="button" className="btn btn-outline" onClick={() => download(selected, 'jpg')}>
                JPG
              </button>
              <button type="button" className="btn btn-primary" onClick={() => download(selected, 'png', true)}>
                <Icon name="download" size={15} /> HD PNG
              </button>
            </>
          }
        >
          <div className="stack">
            <div className="preview-stage">
              <img src={selected.imageUrl} alt={`Hidden QR artwork for ${selected.url}`} />
            </div>
            <div className="stack" style={{ gap: 8 }}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <span className="stat-label">Destination</span>
                <button type="button" className="link-btn" onClick={() => copy(selected.url)}>
                  Copy link
                </button>
              </div>
              <span className="mono truncate">{selected.url}</span>
              <div className="row">
                <span className={`badge ${selected.scannable ? 'badge-success' : 'badge-warn'}`}>
                  {selected.scannable ? `Verified · decoded` : 'Not verified'}
                </span>
                <span className="badge badge-muted">{selected.settings?.ecc || 'H'} ECC</span>
                <span className="badge badge-muted">{selected.attempts} blend pass{selected.attempts === 1 ? '' : 'es'}</span>
                <span className="badge badge-muted">{formatDateTime(selected.createdAt)}</span>
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn btn-outline btn-sm" onClick={() => download(selected, 'png')}>
                <Icon name="download" size={15} /> PNG
              </button>
              <a className="btn btn-outline btn-sm" href={selected.imageUrl} target="_blank" rel="noreferrer">
                <Icon name="external" size={15} /> Full size
              </a>
              {selected.sourceUrl ? (
                <a className="btn btn-ghost btn-sm" href={selected.sourceUrl} download>
                  <Icon name="image" size={15} /> Original
                </a>
              ) : null}
            </div>
          </div>
        </Modal>
      ) : null}

      {pendingDelete ? (
        <Modal
          title="Delete this artwork?"
          onClose={() => (deleting ? null : setPendingDelete(null))}
          actions={
            <>
              <button type="button" className="btn btn-ghost" onClick={() => setPendingDelete(null)} disabled={deleting}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={remove} disabled={deleting}>
                {deleting ? <Spinner label="Deleting…" /> : 'Delete permanently'}
              </button>
            </>
          }
        >
          <p className="hint" style={{ margin: 0 }}>
            The image file and its record are removed from your account. This cannot be undone.
          </p>
        </Modal>
      ) : null}
    </div>
  );
}
