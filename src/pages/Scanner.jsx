import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { api, copyText } from '../api.js';
import { useToast } from '../context.jsx';
import { Icon, Notice, PageHead, Spinner } from '../components/ui.jsx';

const VIDEO_CONSTRAINTS = {
  audio: false,
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } },
};

export default function Scanner() {
  const toast = useToast();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastScanRef = useRef(0);

  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [fileName, setFileName] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  const handleDecoded = useCallback(
    (data) => {
      setResult({ found: true, data, url: /^https?:\/\//i.test(data) ? data : null });
      setConfirmed(false);
      setError('');
      stopCamera();
      toast('QR code detected.', 'success');
    },
    [stopCamera, toast],
  );

  const tick = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      rafRef.current = requestAnimationFrame(tick);
      return;
    }
    const now = performance.now();
    if (now - lastScanRef.current > 180) {
      lastScanRef.current = now;
      const width = video.videoWidth;
      const height = video.videoHeight;
      if (width && height) {
        const scale = Math.min(1, 720 / Math.max(width, height));
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' });
        if (found?.data) {
          handleDecoded(found.data);
          return;
        }
      }
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [handleDecoded]);

  const startCamera = async () => {
    setError('');
    setCameraError('');
    setResult(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'This browser does not expose a camera API. Use the image upload option, or open the site over HTTPS on a phone.',
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia(VIDEO_CONSTRAINTS);
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
      rafRef.current = requestAnimationFrame(tick);
    } catch (mediaError) {
      const denied = mediaError?.name === 'NotAllowedError' || mediaError?.name === 'SecurityError';
      setCameraError(
        denied
          ? 'Camera permission was blocked. Allow camera access in your browser settings, or scan an uploaded image instead.'
          : 'No usable camera was found. Upload a photo of the QR code instead.',
      );
      stopCamera();
    }
  };

  const scanFile = async (file) => {
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      setError('Upload a JPG, PNG or WebP image of the QR code.');
      return;
    }
    setBusy(true);
    setError('');
    setResult(null);
    setFileName(file.name);
    try {
      const form = new FormData();
      form.append('image', file);
      const data = await api.scan(form);
      if (!data.found) {
        setError('No QR code could be decoded in that image. Try a sharper, larger or less blurred photo.');
      } else {
        setResult(data);
        setConfirmed(false);
        toast('QR code decoded from the uploaded image.', 'success');
      }
    } catch (requestError) {
      setError(requestError.message || 'Could not read that image.');
    } finally {
      setBusy(false);
    }
  };

  const copyValue = async () => {
    if (!result) return;
    const ok = await copyText(result.data);
    toast(ok ? 'Decoded content copied.' : 'Copy is unavailable in this browser.', ok ? 'success' : 'error');
  };

  const openDestination = () => {
    if (!result?.url || !confirmed) return;
    window.open(result.url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="container">
      <PageHead eyebrow="Scanner" title="Scan a hidden QR image">
        Point your camera at an artwork or upload a screenshot to check where it really leads. Nothing is opened until
        you confirm the destination.
      </PageHead>

      <div className="scanner-grid">
        <section className="panel">
          <div className="panel-head">
            <h3>Live camera</h3>
            <span className="spacer" />
            <span className={`badge ${cameraOn ? 'badge-success' : 'badge-muted'}`}>
              {cameraOn ? 'Scanning' : 'Camera off'}
            </span>
          </div>
          <div className="panel-body stack">
            <div className="camera-stage">
              <video ref={videoRef} playsInline muted aria-label="Camera preview" />
              <canvas ref={canvasRef} className="sr-only" aria-hidden="true" />
              {cameraOn ? <span className="scan-frame" aria-hidden="true" /> : null}
              {!cameraOn ? (
                <div className="camera-placeholder">
                  <Icon name="scan" size={30} />
                  <strong>Camera is idle</strong>
                  <span>Use the rear camera for the best results.</span>
                </div>
              ) : null}
            </div>
            <div className="row">
              {cameraOn ? (
                <button type="button" className="btn btn-outline" onClick={stopCamera}>
                  <Icon name="close" size={16} /> Stop camera
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={startCamera}>
                  <Icon name="scan" size={16} /> Activate camera
                </button>
              )}
              <span className="hint">Camera access needs HTTPS or localhost.</span>
            </div>
            {cameraError ? <Notice tone="error">{cameraError}</Notice> : null}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h3>Scan an image file</h3>
          </div>
          <div className="panel-body stack">
            <label className="dropzone" style={{ cursor: 'pointer' }}>
              <span className="dropzone-icon">
                <Icon name="image" size={22} />
              </span>
              <strong>{fileName || 'Choose a QR image'}</strong>
              <span>JPG, PNG or WebP — up to 15 MB</span>
              <input
                className="sr-only"
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp"
                onChange={(event) => scanFile(event.target.files?.[0])}
              />
            </label>
            {busy ? <Spinner label="Decoding image…" /> : null}
            {error ? <Notice tone="error">{error}</Notice> : null}
            <Notice>
              Images are decoded on the server with a real QR reader, so exported artwork can be verified exactly as a
              phone would see it.
            </Notice>
          </div>
        </section>
      </div>

      {result ? (
        <section className="panel" style={{ marginTop: 18 }}>
          <div className="panel-head">
            <h3>Detected destination</h3>
            <span className="spacer" />
            <span className={`badge ${result.url ? 'badge-success' : 'badge-warn'}`}>
              {result.url ? 'Web link' : 'Non-URL content'}
            </span>
          </div>
          <div className="panel-body stack">
            <div className="scan-result">
              <Icon name="qr" size={20} style={{ flex: 'none', marginTop: 2 }} />
              <div style={{ minWidth: 0 }}>
                <span className="stat-label">Decoded content</span>
                <p className="scan-url mono">{result.data}</p>
              </div>
            </div>
            {result.url ? (
              <>
                <label className="row" style={{ gap: 10, alignItems: 'flex-start' }}>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)}
                    style={{ marginTop: 4 }}
                  />
                  <span className="hint" style={{ margin: 0 }}>
                    I confirm I want to visit <span className="mono">{result.url}</span>. HiddenArt QR does not verify
                    that this destination is safe.
                  </span>
                </label>
                <div className="row">
                  <button type="button" className="btn btn-primary" onClick={openDestination} disabled={!confirmed}>
                    <Icon name="external" size={16} /> Open destination
                  </button>
                  <button type="button" className="btn btn-outline" onClick={copyValue}>
                    <Icon name="copy" size={16} /> Copy content
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      setResult(null);
                      setConfirmed(false);
                    }}
                  >
                    Scan another
                  </button>
                </div>
              </>
            ) : (
              <div className="row">
                <button type="button" className="btn btn-outline" onClick={copyValue}>
                  <Icon name="copy" size={16} /> Copy content
                </button>
                <span className="hint">This code does not contain a web link, so there is nothing to open.</span>
              </div>
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
