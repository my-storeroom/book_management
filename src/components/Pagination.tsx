import { pageNumbers } from '../domain/worksView';

interface Props {
  page: number;
  last: number;
  onChange: (page: number) => void;
}

/** 先頭・前・次・最後尾は、狭い画面では記号、広い画面では文字で表示する（ページ番号が増えても、1行に収める） */
function Nav({ symbol, text, label, disabled, onClick }: { symbol: string; text: string; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button type="button" className="secondary pg-nav" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <span className="pg-sym" aria-hidden="true">{symbol}</span>
      <span className="pg-txt">{text}</span>
    </button>
  );
}

export function Pagination({ page, last, onChange }: Props) {
  if (last <= 1) return null;
  const nums = pageNumbers(page, last);
  return (
    <nav className="pagination" aria-label="ページ移動">
      <Nav symbol="«" text="先頭" label="先頭のページ" disabled={page <= 1} onClick={() => onChange(1)} />
      <Nav symbol="‹" text="前" label="前のページ" disabled={page <= 1} onClick={() => onChange(page - 1)} />
      {nums.map((n) => (
        <button
          key={n}
          type="button"
          className={n === page ? 'page-current' : 'secondary'}
          aria-current={n === page ? 'page' : undefined}
          onClick={() => onChange(n)}
        >
          {n}
        </button>
      ))}
      <Nav symbol="›" text="次" label="次のページ" disabled={page >= last} onClick={() => onChange(page + 1)} />
      <Nav symbol="»" text="最後尾" label="最後のページ" disabled={page >= last} onClick={() => onChange(last)} />
    </nav>
  );
}
