import type { Book, HistoryKind, Snapshot, Work, WorkStatus } from './types';

/** 同じISBNの書籍があるときの扱い（8-1） */
export type DupChoice = 'cancel' | 'both' | 'overwrite';

export interface Duplicate {
  book: Book; // 移動する書籍
  existing: Book; // 移動先にある、同じISBNの書籍
  /** existing が、同じ操作で移動する書籍の1冊である場合（この場合、上書きは選べない） */
  existingIsMoving: boolean;
}

/** 画面に依存しない、1回の操作（移動・統合・分割）の計画 */
export interface OperationPlan {
  kind: HistoryKind;
  summary: string;
  /** 操作後の作品（新規作成を含む）。変更のあったものだけ */
  works: Work[];
  /** 操作後の書籍。変更のあったものだけ */
  books: Book[];
  createdWorkIds: string[];
  /** 操作前の行（取り消し用） */
  before: { works: Work[]; books: Book[] };
}

const active = (b: Book) => !b.deletedAt;

function finalize(
  kind: HistoryKind,
  summary: string,
  snapshot: Snapshot,
  works: Work[],
  books: Book[],
  createdWorkIds: string[],
): OperationPlan {
  const byId = <T extends { id: string }>(rows: readonly T[], id: string) => rows.find((r) => r.id === id);
  return {
    kind, summary, works, books, createdWorkIds,
    before: {
      works: works.filter((w) => !createdWorkIds.includes(w.id)).map((w) => byId(snapshot.works, w.id)!),
      books: books.map((b) => byId(snapshot.books, b.id)!),
    },
  };
}

/** 移動先に同じISBNの書籍がある（または、同時に移動する書籍どうしでISBNが同じ）ものを探す */
export function findDuplicates(snapshot: Snapshot, moving: readonly Book[], targetWorkId: string): Duplicate[] {
  const targetBooks = snapshot.books.filter((b) => active(b) && b.workId === targetWorkId && b.isbn);
  const out: Duplicate[] = [];
  const seen = new Map<string, Book>();
  for (const book of moving) {
    if (!book.isbn || book.workId === targetWorkId) continue;
    const existing = targetBooks.find((t) => t.isbn === book.isbn);
    if (existing) {
      out.push({ book, existing, existingIsMoving: false });
      continue;
    }
    const prev = seen.get(book.isbn);
    if (prev) out.push({ book, existing: prev, existingIsMoving: true });
    else seen.set(book.isbn, book);
  }
  return out;
}

/** 上書きの結果。移動する書籍の情報で更新するが、移動する書籍の空欄は、既存の値を残す */
export function applyOverwrite(existing: Book, moving: Book): Book {
  const releaseDate = moving.releaseDate ?? existing.releaseDate;
  return {
    ...existing,
    title: moving.title,
    volumeLabel: moving.volumeLabel ?? existing.volumeLabel,
    volumeNumber: moving.volumeLabel ? moving.volumeNumber : existing.volumeNumber,
    releaseDate,
    prevReleaseDate: releaseDate !== existing.releaseDate && existing.releaseDate ? existing.releaseDate : existing.prevReleaseDate,
    ownState: moving.ownState ?? existing.ownState,
    note: moving.note ?? existing.note,
    coverUrl: moving.coverUrl ?? existing.coverUrl,
  };
}

/** 上書きで変わる項目（所有状態を含む）。確認画面に出す */
export function overwriteChanges(existing: Book, moving: Book): { label: string; from: string; to: string }[] {
  const after = applyOverwrite(existing, moving);
  const rows: [string, string | null, string | null][] = [
    ['書籍タイトル', existing.title, after.title],
    ['巻数・巻名', existing.volumeLabel, after.volumeLabel],
    ['発売日', existing.releaseDate, after.releaseDate],
    ['所有状態', existing.ownState ?? '未所有', after.ownState ?? '未所有'],
    ['メモ', existing.note, after.note],
  ];
  return rows
    .filter(([, from, to]) => (from ?? null) !== (to ?? null))
    .map(([label, from, to]) => ({ label, from: from || '-', to: to || '-' }));
}

interface MoveResult {
  moved: Book[];
  overwritten: Book[];
  trashed: Book[];
  cancelled: Book[];
}

/** 書籍をまとめて移動する。同じISBNがあるものは、decisions に従う（未決定ならエラー） */
function moveBooks(
  snapshot: Snapshot,
  books: readonly Book[],
  targetWorkId: string,
  decisions: Readonly<Record<string, DupChoice | undefined>>,
  now: string,
): MoveResult {
  const dups = new Map(findDuplicates(snapshot, books.filter(active), targetWorkId).map((d) => [d.book.id, d]));
  const res: MoveResult = { moved: [], overwritten: [], trashed: [], cancelled: [] };

  for (const book of books) {
    const dup = dups.get(book.id);
    if (!dup) {
      res.moved.push({ ...book, workId: targetWorkId });
      continue;
    }
    const choice = decisions[book.id];
    if (!choice) throw new Error('同じISBNの書籍の扱いが決まっていません。');
    if (choice === 'cancel') res.cancelled.push(book);
    else if (choice === 'both') res.moved.push({ ...book, workId: targetWorkId });
    else {
      if (dup.existingIsMoving) throw new Error('同時に移動する書籍どうしの重複は、上書きできません。');
      res.overwritten.push(applyOverwrite(dup.existing, book));
      // 上書きした側の書籍は、ゴミ箱へ（取り消し・復元できる）
      res.trashed.push({ ...book, workId: targetWorkId, deletedAt: now });
    }
  }
  return res;
}

// ---------------------------------------------------------------- 書籍の移動

export function planMove(
  snapshot: Snapshot,
  input: { bookIds: readonly string[]; toWorkId: string; decisions: Readonly<Record<string, DupChoice | undefined>> },
  now: string,
): OperationPlan {
  const target = snapshot.works.find((w) => w.id === input.toWorkId && !w.deletedAt && !w.mergedInto);
  if (!target) throw new Error('移動先の作品が見つかりません。');
  const books = snapshot.books.filter((b) => input.bookIds.includes(b.id) && b.workId !== target.id);
  if (books.length === 0) throw new Error('移動する書籍がありません。');

  const r = moveBooks(snapshot, books, target.id, input.decisions, now);
  const changed = [...r.moved, ...r.overwritten, ...r.trashed];
  if (changed.length === 0) throw new Error('移動する書籍がありません。');

  const from = [...new Set(books.map((b) => snapshot.works.find((w) => w.id === b.workId)?.title ?? '-'))].join('、');
  return finalize('移動', `「${from}」の${r.moved.length + r.trashed.length}冊を「${target.title}」へ移動`, snapshot, [], changed, []);
}

// ---------------------------------------------------------------- 作品の統合

export interface MergeFields {
  title: string;
  titleKana: string | null;
  author: string | null;
  publisher: string | null;
  status: WorkStatus;
  aliases: string | null;
  nextReleaseDate: string | null;
  nextReleaseVolume: string | null;
  releaseNote: string | null;
  note: string | null;
  releaseCheckedOn: string | null;
}

const join = (parts: (string | null)[]): string | null => {
  const list = parts.filter((p): p is string => Boolean(p && p.trim()));
  return list.length ? list.join('\n---\n') : null;
};

const maxDate = (dates: (string | null)[]): string | null =>
  dates.filter((d): d is string => Boolean(d)).sort().at(-1) ?? null;

/**
 * 統合後の作品情報の初期値（7-5）。
 *  - タイトル・ステータス：統合先のもの。作者・出版社：統合先が空欄なら、統合元のもの
 *  - 次回発売予定日：日付が遠い方（統合元の次回の巻が、統合先の次回の日付に発売される場合があるため）
 *  - メモ：統合先・統合元の内容を --- で区切って結合
 *  - 別名：すべての別名をまとめる。統合元のタイトルは、別名に自動では入れない
 */
export function defaultMergeFields(target: Work, sources: readonly Work[]): MergeFields {
  const all = [target, ...sources];
  const farthest = maxDate(all.map((w) => w.nextReleaseDate));
  const holder = farthest ? all.find((w) => w.nextReleaseDate === farthest) : undefined;
  const aliases = [...new Set(all.flatMap((w) => (w.aliases ? w.aliases.split('|').map((a) => a.trim()) : [])).filter(Boolean))];
  return {
    title: target.title,
    titleKana: target.titleKana,
    author: all.find((w) => w.author)?.author ?? null,
    publisher: all.find((w) => w.publisher)?.publisher ?? null,
    status: target.status,
    aliases: aliases.length ? aliases.join('|') : null,
    nextReleaseDate: farthest,
    nextReleaseVolume: holder ? holder.nextReleaseVolume : (all.find((w) => w.nextReleaseVolume)?.nextReleaseVolume ?? null),
    releaseNote: join(all.map((w) => w.releaseNote)),
    note: join(all.map((w) => w.note)),
    releaseCheckedOn: maxDate(all.map((w) => w.releaseCheckedOn)),
  };
}

export interface MergeInput {
  targetId: string;
  /** 作品ごと統合する作品 */
  sourceWorkIds: readonly string[];
  /** 作品は残して、書籍だけを統合先へ移す書籍 */
  bookIds: readonly string[];
  fields: MergeFields;
  decisions: Readonly<Record<string, DupChoice | undefined>>;
}

/** 統合で移動する書籍：選んだ作品のすべての書籍（削除済みを含む）＋個別に選んだ書籍 */
export function mergeMovingBooks(snapshot: Snapshot, sourceWorkIds: readonly string[], bookIds: readonly string[], targetId: string): Book[] {
  const ids = new Set(sourceWorkIds);
  const picked = new Set(bookIds);
  return snapshot.books.filter((b) => b.workId !== targetId && (ids.has(b.workId) || picked.has(b.id)));
}

export function planMerge(snapshot: Snapshot, input: MergeInput, now: string): OperationPlan {
  const target = snapshot.works.find((w) => w.id === input.targetId && !w.deletedAt && !w.mergedInto);
  if (!target) throw new Error('統合先の作品が見つかりません。');
  const sources = snapshot.works.filter((w) => input.sourceWorkIds.includes(w.id) && w.id !== target.id && !w.deletedAt && !w.mergedInto);
  const moving = mergeMovingBooks(snapshot, sources.map((w) => w.id), input.bookIds, target.id);
  if (sources.length === 0 && moving.length === 0) throw new Error('統合する作品または書籍を選んでください。');
  if (!input.fields.title.trim()) throw new Error('作品タイトルを入力してください。');

  const r = moveBooks(snapshot, moving, target.id, input.decisions, now);
  const books = [...r.moved, ...r.overwritten, ...r.trashed];

  // 統合元の作品：書籍がすべて移れば、一覧から隠す（取り消せる間は残す）。取り消した書籍が残る作品は、そのまま残す
  const stay = new Set(r.cancelled.filter(active).map((b) => b.workId));
  const hidden = sources.filter((w) => !stay.has(w.id)).map((w) => ({ ...w, mergedInto: target.id }));

  const f = input.fields;
  const merged: Work = {
    ...target,
    title: f.title.trim(), titleKana: f.titleKana, author: f.author, publisher: f.publisher, status: f.status,
    aliases: f.aliases, nextReleaseDate: f.nextReleaseDate, nextReleaseVolume: f.nextReleaseVolume,
    releaseNote: f.releaseNote, note: f.note, releaseCheckedOn: f.releaseCheckedOn,
  };

  const names = hidden.map((w) => `「${w.title}」`).join('、');
  const summary = hidden.length
    ? `${names}を「${merged.title}」に統合`
    : `${r.moved.length + r.trashed.length}冊を「${merged.title}」へ統合`;
  return finalize('統合', summary, snapshot, [merged, ...hidden], books, []);
}

// ---------------------------------------------------------------- 作品の分割

export interface SplitInput {
  workId: string;
  newWork: { title: string; titleKana: string | null; author: string | null; publisher: string | null; aliases: string | null; note: string | null };
  bookIds: readonly string[];
}

/**
 * 作品を分割する（7-6）。新しい作品は、次回発売予定日が未定、ステータスは「不明」、発売情報メモは空欄。
 * 書籍のISBN・所有状態・メモはそのまま。分割元の作品は変更しない。
 */
export function planSplit(snapshot: Snapshot, input: SplitInput, now: string, newId: () => string): OperationPlan {
  const source = snapshot.works.find((w) => w.id === input.workId && !w.deletedAt && !w.mergedInto);
  if (!source) throw new Error('分割する作品が見つかりません。');
  if (!input.newWork.title.trim()) throw new Error('新しい作品のタイトルを入力してください。');

  const own = snapshot.books.filter((b) => b.workId === source.id && active(b));
  const picked = own.filter((b) => input.bookIds.includes(b.id));
  if (picked.length === 0) throw new Error('新しい作品に移す書籍を選んでください。');
  if (picked.length === own.length) throw new Error('元の作品に、書籍を1冊以上残してください。');

  const w = input.newWork;
  const created: Work = {
    id: newId(), title: w.title.trim(), titleKana: w.titleKana, author: w.author, publisher: w.publisher,
    status: '不明', aliases: w.aliases, nextReleaseDate: null, nextReleaseVolume: null, releaseNote: null,
    note: w.note, coverUrl: picked.find((b) => b.coverUrl)?.coverUrl ?? null, releaseCheckedOn: null, mergedInto: null,
    createdAt: now, updatedAt: now, version: 1, deletedAt: null,
  };
  const books = picked.map((b) => ({ ...b, workId: created.id }));
  return finalize('分割', `「${source.title}」から${picked.length}冊を分けて、「${created.title}」を作成`, snapshot, [created], books, [created.id]);
}
