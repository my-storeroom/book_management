/**
 * 「巻数・巻名」から並び替え用の数値を取り出す。
 * 先頭が数字（全角可・小数可・「第」可）ならその値、それ以外は null。
 *   '1巻' → 1 / '2.5巻' → 2.5 / '第３巻' → 3 / '短編集' → null
 */
export function extractVolumeNumber(label: string | null): number | null {
  if (!label) return null;
  const normalized = label.normalize('NFKC').trim();
  const m = /^第?(\d+(?:\.\d+)?)/.exec(normalized);
  return m ? Number.parseFloat(m[1]) : null;
}
