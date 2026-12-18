/** 作品名の照合用に正規化する（全角半角・大文字小文字・空白の違いを無視） */
export function normalizeTitle(s: string): string {
  // 末尾の「.」は書誌データの区切り（例：「作品名. 2年生編7」）なので無視する
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/[.。]+$/, '');
}

/** 作品名として使うとき、末尾の区切りの「.」を取り除く */
function stripTrailingDot(s: string): string {
  return s.replace(/[.．。]+$/, '');
}

/** 全角の数字と小数点を半角にする（「３年生編５」→「3年生編5」） */
export function halfWidthDigits(s: string): string {
  return s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/．/g, '.');
}

/** 「2年生編 7」→「2年生編7」（編・章・部・期・巻・話のあとの数字の前の空白を取る） */
export function compactVolumeLabel(s: string): string {
  return s.replace(/(編|章|部|期|巻|話)\s+(\d)/g, '$1$2');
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
    /^.+(編|章|部|期|巻|話)\d+(\.\d+)?$/.test(t) || // 「2年生編7」のように巻数が付いたもの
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
  // APIの巻数は、文庫の分類記号（例：「き-05-28」）などが入ることがあるため、巻数に見えるものだけ使う
  const hint = volumeHint && looksLikeVolume(volumeHint.trim()) ? volumeHint.trim() : null;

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
      workTitle: stripTrailingDot(tokens.slice(0, start).join(' ')),
      volumeLabel: tokens.slice(start).join(' '),
      matchedWorkId: null,
    };
  }

  return { workTitle: full, volumeLabel: hint, matchedWorkId: null };
}
