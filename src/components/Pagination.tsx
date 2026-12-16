import { pageNumbers } from '../domain/worksView';

interface Props {
  page: number;
  last: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, last, onChange }: Props) {
  if (last <= 1) return null;
  const nums = pageNumbers(page, last);
  return (
    <nav className="pagination" aria-label="ページ移動">
      <button type="button" className="secondary" disabled={page <= 1} onClick={() => onChange(1)}>先頭</button>
      <button type="button" className="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>前</button>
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
      <button type="button" className="secondary" disabled={page >= last} onClick={() => onChange(page + 1)}>次</button>
      <button type="button" className="secondary" disabled={page >= last} onClick={() => onChange(last)}>最後尾</button>
    </nav>
  );
}
