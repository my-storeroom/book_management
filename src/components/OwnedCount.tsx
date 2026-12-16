/** 「所有冊数/総冊数」を数字のみで表示する。所有が0冊のとき、0だけ色を変える（6-5） */
export function OwnedCount({ owned, total }: { owned: number; total: number }) {
  return (
    <span className="owned-count">
      <span className={owned === 0 ? 'count-zero' : undefined}>{owned}</span>/{total}
    </span>
  );
}
