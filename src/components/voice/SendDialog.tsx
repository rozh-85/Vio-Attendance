import { useEffect, useRef } from 'react';
import { Send } from '@/components/icons';
import { Button } from '@/components/ui/Button';

/** "Yes" takes no tap this soon after "Send": a double tap must not answer the question. */
const DOUBLE_TAP_MS = 500;

interface SendDialogProps {
  title: string;
  note: string;
  yes: string;
  no: string;
  /** What is about to be sent: the box is behind the dialog. */
  text: string;
  sending: boolean;
  onYes: () => void;
  onNo: () => void;
}

/**
 * The question before a text goes, in the middle of the screen. The browser's
 * own dialog keeps the page behind it out of reach and closes on Escape. A tap
 * beside it does nothing, so the question is always answered with a button.
 */
export function SendDialog({ title, note, yes, no, text, sending, onYes, onNo }: SendDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const openedAt = useRef(0);

  useEffect(() => {
    const el = dialog.current;
    openedAt.current = Date.now();
    el?.showModal();
    // Away from the box, so a phone puts its keyboard down.
    heading.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      el?.close();
      document.body.style.overflow = '';
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="send-title"
      aria-describedby="send-note"
      onCancel={(e) => {
        e.preventDefault();
        if (!sending) onNo();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md motion-safe:animate-[dialog-in_0.18s_ease-out] overflow-y-auto overscroll-contain rounded-3xl border border-slate-200 bg-raised p-5 text-center text-ink-900 shadow-xl backdrop:bg-[#0f172a]/60 backdrop:backdrop-blur-sm sm:p-7"
    >
      <span className="mx-auto grid size-14 place-items-center rounded-full bg-brand-50 text-brand-600">
        <Send width={26} height={26} className="rtl:-scale-x-100" />
      </span>
      <h2 id="send-title" ref={heading} tabIndex={-1} className="mt-4 text-2xl font-bold leading-snug outline-none">
        {title}
      </h2>
      <p id="send-note" className="mt-1 text-base leading-relaxed text-ink-600">
        {note}
      </p>
      <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2">
        <p dir="auto" className="line-clamp-3 whitespace-pre-line text-base leading-loose text-ink-700 [overflow-wrap:anywhere]">
          {text}
        </p>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-3">
        <Button
          type="button"
          size="lg"
          fullWidth
          className="!h-14 !px-2 !text-lg"
          loading={sending}
          onClick={() => Date.now() - openedAt.current >= DOUBLE_TAP_MS && onYes()}
        >
          {yes}
        </Button>
        <Button type="button" size="lg" fullWidth variant="outline" className="!h-14 !px-2 !text-lg" disabled={sending} onClick={onNo}>
          {no}
        </Button>
      </div>
    </dialog>
  );
}
