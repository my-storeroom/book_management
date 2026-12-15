/** 作品名の照合用に正規化する（全角半角・大文字小文字・空白の違いを無視） */
export function normalizeTitle(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

export function toHiragana(s: string): string {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

export interface WorkRef {
  id: string;
  title: string;
  aliases: string | null; // '|' 区切り
}

export interface ResolvedTitle {
  workTitle: string;
  volumeLabel: string | null;
  matchedWorkId: string | null;
}

const VOLUME_WORDS = /(版|編|集|外伝|特典|付き|同梱)$/;

/** 巻数・版などを表す語に見えるか */
export function looksLikeVolume(token: string): boolean {
  const t = token.normalize('NFKC');
  return (
    /^第?\d+(\.\d+)?(巻|話|号|章|集)?$/.test(t) ||
    /^(vol\.?|v|#)\s?\d+/i.test(t) ||
    /^(上|中|下|前編|後編|完結編)$/.test(t) ||
    VOLUME_WORDS.test(t)
  );
}

function names(w: WorkRef): string[] {
  return [w.title, ...(w.aliases ? w.aliases.split('|') : [])].map(normalizeTitle).filter(Boolean);
}

/**
 * 取得したタイトル全体から、作品名と巻数・巻名を分ける。
 *  1. 空白で区切った先頭部分が、既存の作品名・別名と一致すれば、その作品にする（最長一致）
 *  2. 一致しなければ、末尾が巻数・版などに見える場合だけ分ける
 *  3. 判定できなければ、タイトル全体を作品名にする（空白のないタイトルは分けない）
 * volumeHint は、APIが別に返した巻数（あれば、巻数・巻名の候補に使う）。
 */
export function resolveTitle(
  title: string,
  works: readonly WorkRef[],
  volumeHint: string | null = null,
): ResolvedTitle {
  const full = title.trim();
  const tokens = full.split(/[\s　]+/).filter(Boolean);
  const hint = volumeHint?.trim() || null;

  for (let k = tokens.length; k >= 1; k--) {
    const prefix = normalizeTitle(tokens.slice(0, k).join(' '));
    const hit = works.find((w) => names(w).includes(prefix));
    if (hit) {
      const rest = tokens.slice(k).join(' ');
      return { workTitle: hit.title, volumeLabel: rest || hint, matchedWorkId: hit.id };
    }
  }

  if (tokens.length >= 2 && looksLikeVolume(tokens[tokens.length - 1])) {
    let start = tokens.length - 1;
    while (start > 1 && looksLikeVolume(tokens[start - 1])) start -= 1;
    return {
      workTitle: tokens.slice(0, start).join(' '),
      volumeLabel: tokens.slice(start).join(' '),
      matchedWorkId: null,
    };
  }

  return { workTitle: full, volumeLabel: hint, matchedWorkId: null };
}
