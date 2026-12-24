import { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from './ui/Button';

/**
 * Displays a QR code for a URL, with the link shown below and copy / open
 * shortcuts, so the link can be pasted into WhatsApp as well as scanned.
 */
export function QRPanel({ url, caption }: { url: string; caption?: string }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const linkRef = useRef<HTMLInputElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopyState('copied');
      setTimeout(() => setCopyState('idle'), 1500);
    } catch {
      // The browser refused the clipboard: select the link to copy by hand.
      linkRef.current?.select();
      setCopyState('failed');
    }
  };

  return (
    <div className="flex flex-col items-center text-center">
      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <QRCodeSVG value={url} size={232} level="M" marginSize={2} />
      </div>
      {caption && <p className="mt-4 max-w-xs text-sm text-ink-500">{caption}</p>}
      <input
        ref={linkRef}
        readOnly
        value={url}
        aria-label="Link"
        dir="ltr"
        onFocus={(e) => e.target.select()}
        className="mt-3 block w-full truncate rounded-lg bg-slate-100 px-3 py-2 font-mono text-xs text-ink-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
      />
      {copyState === 'failed' && (
        <p role="alert" className="mt-2 text-sm text-amber-700">
          Could not copy automatically. The link is selected — copy it by hand.
        </p>
      )}
      <div className="mt-3 flex w-full gap-2">
        <Button size="sm" fullWidth onClick={copy}>
          {copyState === 'copied' ? 'Copied!' : 'Copy link'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          fullWidth
          onClick={() => window.open(url, '_blank')}
        >
          Open
        </Button>
      </div>
    </div>
  );
}
