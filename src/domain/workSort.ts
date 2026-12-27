import { toHiragana } from './titleMatch';

const collator = new Intl.Collator('ja', { numeric: true });

/** 並び替えの基準：ふりがな（なければ作品タイトル）を、ひらがなにそろえたもの。漢字の字の順（Unicode順）にはしない */
export function workSortKey(w: { title: string; titleKana: string | null }): string {
  return toHiragana((w.titleKana ?? w.title).normalize('NFKC').toLowerCase());
}

/** 作品を、ふりがなの五十音順に並べる比較 */
export function compareWorks(a: { title: string; titleKana: string | null }, b: { title: string; titleKana: string | null }): number {
  return collator.compare(workSortKey(a), workSortKey(b));
}
