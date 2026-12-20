import { useEffect, useRef } from 'react';

const STORE_KEY = 'bm.scroll';
const DETAIL_PREFIX = 'work:';
const MAX_DETAIL = 5; // 作品詳細は、直近5作品分（16-1）

type Entry = [string, number];

function read(): Entry[] {
  try { return JSON.parse(sessionStorage.getItem(STORE_KEY) ?? '[]') as Entry[]; } catch { return []; }
}

function save(key: string, y: number): void {
  try {
    const list = read().filter(([k]) => k !== key);
    list.push([key, y]); // 新しいものを末尾に
    const details = list.filter(([k]) => k.startsWith(DETAIL_PREFIX));
    const drop = new Set(details.slice(0, Math.max(0, details.length - MAX_DETAIL)).map(([k]) => k));
    sessionStorage.setItem(STORE_KEY, JSON.stringify(list.filter(([k]) => !drop.has(k))));
  } catch { /* 無視 */ }
}

/**
 * 画面を離れて戻ったときに、スクロール位置を復元する（16-1）。
 * ready：表示する内容がそろってから、位置を戻す。
 */
export function useScrollRestore(key: string, ready: boolean): void {
  const restored = useRef(false);

  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    const y = read().find(([k]) => k === key)?.[1];
    if (y) requestAnimationFrame(() => window.scrollTo(0, y));
  }, [ready, key]);

  useEffect(() => {
    let alive = true;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        if (alive && restored.current) save(key, window.scrollY);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      alive = false;
      window.removeEventListener('scroll', onScroll);
    };
  }, [key]);
}
