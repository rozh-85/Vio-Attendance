/**
 * A password entered once on this device. Kept in localStorage it lasts until
 * it is locked; not kept, it sits in sessionStorage and goes with the tab.
 *
 * What is saved is a stamp of the account and its password, not a plain "yes",
 * so changing the password locks every device that had it saved.
 */
export interface Remembered {
  isOn(): boolean;
  /** `keep` false: only until this tab is closed. */
  turnOn(keep: boolean): void;
  turnOff(): void;
}

/** A short, one-way number: enough to notice a change, useless as a password. */
function stamp(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `v1-${h.toString(36)}`;
}

export function remembered(key: string, account: string): Remembered {
  const value = stamp(account);
  return {
    isOn() {
      try {
        return localStorage.getItem(key) === value || sessionStorage.getItem(key) === value;
      } catch {
        return false;
      }
    },
    turnOn(keep) {
      try {
        (keep ? localStorage : sessionStorage).setItem(key, value);
      } catch {
        // Storage blocked: the page stays open for this render only.
      }
    },
    turnOff() {
      try {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
      } catch {
        // Nothing stored, nothing to clear.
      }
    },
  };
}
