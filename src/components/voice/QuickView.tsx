import { useEffect, useRef } from 'react';
import { format, parseISO } from 'date-fns';
import { KIND_LABEL } from '@/components/voice/kinds';
import { ArrowLeft, ChevronRight, Download, X } from '@/components/icons';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import type { VoicePoint } from '@/services/voice/store';

/** How far a finger goes sideways before it means "the next one". */
const SWIPE_PX = 60;

interface QuickViewProps {
  title: string;
  texts: VoicePoint[];
  /** The text on the screen, by its id: new texts can arrive while one is read. */
  current: string;
  isNew: (text: VoicePoint) => boolean;
  exporting: boolean;
  onShow: (id: string) => void;
  onExport: (text: VoicePoint) => void;
  onClose: () => void;
}

/**
 * Reads the texts one after the other in large letters, without making a PDF:
 * the whole screen on a phone, a wide sheet on a computer. Next and Back, a
 * swipe or the arrow keys go through them; Escape or a tap beside it closes.
 */
export function QuickView({ title, texts, current, isNew, exporting, onShow, onExport, onClose }: QuickViewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const at = texts.findIndex((t) => t.id === current);
  const text = texts[at];

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    page.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      el?.close();
      document.body.style.overflow = '';
    };
  }, []);

  // Each text is read from its top.
  useEffect(() => {
    // In braces: newer browsers return a promise here, which React would call.
    page.current?.scrollTo(0, 0);
  }, [current]);

  const go = (step: number) => {
    const next = texts[at + step];
    if (next) onShow(next.id);
  };

  // On the window: a button that was just disabled (Next, on the last text)
  // drops the focus, and the dialog itself would not hear the keys any more.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <dialog
      ref={dialog}
      aria-label="Quick view"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === dialog.current && onClose()}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-raised text-ink-900 motion-safe:animate-[dialog-in_0.18s_ease-out] backdrop:bg-[#0f172a]/60 backdrop:backdrop-blur-sm sm:m-auto sm:h-[min(44rem,calc(100dvh-3rem))] sm:w-[calc(100%-3rem)] sm:max-w-3xl sm:rounded-3xl sm:border sm:border-slate-200 sm:shadow-xl"
    >
      <div className="flex h-full flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
        <header className="flex items-center gap-3 border-b border-slate-200 py-2 pl-4 pr-2 sm:pl-6 sm:pr-3">
          <p dir="auto" className="min-w-0 flex-1 truncate text-start text-base font-semibold">
            {title}
          </p>
          <span aria-live="polite" className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-ink-500">
            {at + 1} / {texts.length}
          </span>
          <button
            type="button"
            aria-label="Close quick view"
            title="Close"
            onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-xl text-ink-500 hover:bg-slate-100 hover:text-ink-900"
          >
            <X width={20} height={20} />
          </button>
        </header>

        <div
          ref={page}
          tabIndex={-1}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-5 py-6 outline-none sm:px-10 sm:py-8"
          onTouchStart={(e) => {
            touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
          }}
          onTouchEnd={(e) => {
            const from = touch.current;
            touch.current = null;
            if (!from) return;
            const x = e.changedTouches[0].clientX - from.x;
            const y = e.changedTouches[0].clientY - from.y;
            // Mostly sideways: a finger that scrolls a long text stays on it.
            if (Math.abs(x) > SWIPE_PX && Math.abs(x) > 2 * Math.abs(y)) go(x < 0 ? 1 : -1);
          }}
        >
          {/* `my-auto` puts a short text in the middle; a long one starts at the top. */}
          <p dir="auto" className="my-auto whitespace-pre-wrap text-xl leading-loose [overflow-wrap:anywhere] sm:text-2xl sm:leading-loose">
            {text?.body}
          </p>
        </div>

        {text && (
          <footer className="border-t border-slate-200 px-4 pb-4 pt-3 sm:px-6">
            <div className="flex min-h-11 items-center gap-2">
              <span className="text-sm text-ink-500">{format(parseISO(text.day), 'd MMM yyyy')}</span>
              {isNew(text) && <Badge tone="info">New</Badge>}
              {text.kind && <Badge>{KIND_LABEL[text.kind].en}</Badge>}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="ml-auto max-lg:h-11"
                leftIcon={<Download width={15} height={15} />}
                loading={exporting}
                title="This text as a PDF"
                onClick={() => onExport(text)}
              >
                PDF
              </Button>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" fullWidth disabled={at === 0} leftIcon={<ArrowLeft width={18} height={18} />} onClick={() => go(-1)}>
                Back
              </Button>
              <Button type="button" fullWidth disabled={at === texts.length - 1} onClick={() => go(1)}>
                Next <ChevronRight width={18} height={18} />
              </Button>
            </div>
          </footer>
        )}
      </div>
    </dialog>
  );
}
