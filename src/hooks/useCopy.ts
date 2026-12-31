import { useRef, useState } from 'react';

/**
 * Copies a link shown in an input. When the browser refuses the clipboard, the
 * input is selected instead, to copy by hand, and the state says `failed`.
 */
export function useCopy(text: string) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const inputRef = useRef<HTMLInputElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
      setTimeout(() => setState('idle'), 1500);
    } catch {
      inputRef.current?.select();
      setState('failed');
    }
  };

  return { state, copy, inputRef };
}
