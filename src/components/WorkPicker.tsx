import { useMemo, useState } from 'react';
import { normalizeTitle, toHiragana } from '../domain/titleMatch';
import type { Work } from '../domain/types';

const norm = (s: string) => toHiragana(normalizeTitle(s));

/** 作品を検索して1つ選ぶ（移動先の選択） */
export function WorkPicker({ works, value, onChange }: { works: readonly Work[]; value: string; onChange: (id: string) => void }) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const key = norm(q);
    return works
      .filter((w) => !key || norm(`${w.title}${w.titleKana ?? ''}${w.aliases ?? ''}`).includes(key))
      .sort((a, b) => (a.titleKana ?? a.title).localeCompare(b.titleKana ?? b.title, 'ja'))
      .slice(0, 100);
  }, [works, q]);

  return (
    <div>
      <input type="search" placeholder="作品名で検索" aria-label="作品名で検索" value={q} onChange={(e) => setQ(e.target.value)} />
      <select size={6} className="picker" value={value} onChange={(e) => onChange(e.target.value)} aria-label="作品">
        {shown.map((w) => <option key={w.id} value={w.id}>{w.title}</option>)}
      </select>
      {shown.length === 0 && <p className="panel-text">該当する作品がありません。</p>}
    </div>
  );
}
