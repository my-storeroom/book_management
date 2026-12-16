/**
 * 「巻数・巻名」から並び替え用の数値を取り出す。
 *   '1巻' → 1 / '2.5巻' → 2.5 / '第３巻' → 3 / '3巻 特装版' → 3
 *   '2年生編7' → 7 / '特装版 3' → 3 / '短編集'・'2年生編' → null
 */
export function extractVolumeNumber(label: string | null): number | null {
  if (!label) return null;
  const t = label.normalize('NFKC').trim();

  // 先頭が「数字（＋巻など）」：全体が数字、または数字のあとに巻・話・号などが続く
  const lead = /^第?(\d+(?:\.\d+)?)\s*(?:巻|話|号|章|集)?(?:$|\s)/.exec(t) ?? /^第?(\d+(?:\.\d+)?)\s*(?:巻|話|号|章|集)/.exec(t);
  if (lead) return Number.parseFloat(lead[1]);

  // 末尾が数字：「2年生編7」「特装版 3」
  const tail = /(?:^|[^\d.])(\d+(?:\.\d+)?)\s*(?:巻|話|号)?$/.exec(t);
  return tail ? Number.parseFloat(tail[1]) : null;
}
