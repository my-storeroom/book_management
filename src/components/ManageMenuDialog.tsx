interface Props {
  onMerge: () => void;
  onSplit: () => void;
  onMove: () => void;
  onClose: () => void;
}

/** 歯車ボタンから開く、作品の整理（統合・分割・移動）のメニュー */
export function ManageMenuDialog({ onMerge, onSplit, onMove, onClose }: Props) {
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="manage-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="manage-title" className="dialog-title">作品の整理</h2>
        <div className="menu-list">
          <button type="button" className="menu-item" onClick={onMerge}>
            <strong>他の作品を統合</strong>
            <span>ほかの作品や書籍を、この作品にまとめます</span>
          </button>
          <button type="button" className="menu-item" onClick={onSplit}>
            <strong>作品を分割</strong>
            <span>一部の書籍を分けて、新しい作品にします</span>
          </button>
          <button type="button" className="menu-item" onClick={onMove}>
            <strong>書籍を移動</strong>
            <span>この作品の書籍を、別の作品へ移します</span>
          </button>
        </div>
        <div className="button-row">
          <button type="button" className="secondary" onClick={onClose}>閉じる</button>
        </div>
      </div>
    </div>
  );
}
