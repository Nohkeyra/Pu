import { SafeArea } from 'capacitor-plugin-safe-area';

export interface Insets { top: number; bottom: number; left: number; right: number }

/** On a slow first start Android may not know its insets yet, so the phone is asked once more. */
export const SECOND_READ_MS = 2000;

/**
 * Hands the phone's safe-area insets to `apply`: when they are first known and each time they change.
 * Nothing is applied until the phone answers, so the CSS defaults are never replaced by made-up zeros.
 */
export function watchSafeAreaInsets(apply: (insets: Insets) => void): () => void {
  let active = true;
  let listener: { remove: () => unknown } | null = null;
  const use = (data?: { insets?: Insets }) => { if (active && data?.insets) apply(data.insets); };
  const failed = (error: unknown) => console.warn('SafeArea plugin error:', error);
  const read = () => { SafeArea.getSafeAreaInsets().then(use, failed); };

  read();
  const again = setTimeout(read, SECOND_READ_MS);
  Promise.resolve(SafeArea.addListener('safeAreaChanged', use)).then(handle => {
    if (active) listener = handle;
    else void handle.remove();
  }, failed);

  return () => {
    active = false;
    clearTimeout(again);
    void listener?.remove();
  };
}
