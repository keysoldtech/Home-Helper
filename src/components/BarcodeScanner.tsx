import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType, type Exception, type Result } from "@zxing/library";
import { useEffect, useRef, useState } from "react";

type Props = {
  /** Called with digits-only barcode (8–14 chars) when decode succeeds. */
  onDetected: (code: string) => void;
  onError?: (message: string) => void;
  /** Fires when the camera panel opens or closes (for disabling global keyboard wedge). */
  onOpenChange?: (open: boolean) => void;
};

function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

function normalizeBarcode(text: string): string | null {
  const digits = text.replace(/\D/g, "");
  if (digits.length >= 8 && digits.length <= 14) return digits;
  return null;
}

export function BarcodeScanner({ onDetected, onError, onOpenChange }: Props) {
  const [open, setOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const onDetectedRef = useLatest(onDetected);
  const onErrorRef = useLatest(onError);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const start = async () => {
      await new Promise((r) => setTimeout(r, 50));
      if (cancelled || !videoRef.current) return;

      const hints = new Map<DecodeHintType, BarcodeFormat[]>();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.ITF,
      ]);

      const reader = new BrowserMultiFormatReader(hints, {
        delayBetweenScanAttempts: 120,
        delayBetweenScanSuccess: 300,
      });

      try {
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result: Result | undefined, _err: Exception | undefined, ctrls) => {
            if (!result) return;
            const raw = result.getText();
            const code = normalizeBarcode(raw);
            if (code) {
              try {
                ctrls.stop();
              } catch {
                /* ignore */
              }
              controlsRef.current = null;
              setOpen(false);
              onDetectedRef.current(code);
            }
          },
        );
        if (cancelled) {
          controls.stop();
          return;
        }
        controlsRef.current = controls;
      } catch (e) {
        onErrorRef.current?.(e instanceof Error ? e.message : String(e));
        setOpen(false);
      }
    };

    void start();

    return () => {
      cancelled = true;
      try {
        controlsRef.current?.stop();
      } catch {
        /* ignore */
      }
      controlsRef.current = null;
      BrowserMultiFormatReader.releaseAllStreams();
    };
  }, [open]);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  return (
    <div className="barcode-scanner">
      {!open ? (
        <button type="button" className="btn-text btn-small" onClick={() => setOpen(true)}>
          Use camera
        </button>
      ) : (
        <div className="barcode-scanner__panel">
          <video
            ref={videoRef}
            className="barcode-scanner__video"
            muted
            playsInline
            aria-label="Camera preview for barcode scanning"
          />
          <div className="barcode-scanner__actions">
            <button type="button" className="btn-text btn-small" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
          <p className="muted small barcode-scanner__hint">
            Point at the product barcode. The camera stops after a successful read.
          </p>
        </div>
      )}
    </div>
  );
}
