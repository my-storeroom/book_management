import { useState } from 'react';

/** ブラウザを閉じるまで覚えておく、開閉などの状態（16-3） */
export function useSessionFlag(key: string, initial = false): [boolean, (v: boolean) => void] {
  const storageKey = `bm.flag.${key}`;
  const [value, setValue] = useState<boolean>(() => {
    try {
      const v = sessionStorage.getItem(storageKey);
      return v === null ? initial : v === '1';
    } catch { return initial; }
  });
  const set = (v: boolean) => {
    setValue(v);
    try { sessionStorage.setItem(storageKey, v ? '1' : '0'); } catch { /* 無視 */ }
  };
  return [value, set];
}
