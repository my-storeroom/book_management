import { useState, type ReactNode } from 'react';

interface Props {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** 指定すると、この文字を入力しないと実行できない（取り返しのつかない操作用） */
  requireText?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, message, confirmLabel, danger, requireText, onConfirm, onCancel }: Props) {
  const [typed, setTyped] = useState('');
  const ok = !requireText || typed.trim() === requireText;
  return (
    <div className="dialog-backdrop">
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <h2 id="confirm-title" className="dialog-title">{title}</h2>
        <div className="panel-text">{message}</div>
        {requireText && (
          <label className="field">
            <span>確認のため「{requireText}」と入力してください</span>
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
          </label>
        )}
        <div className="button-row">
          <button type="button" className={danger ? 'danger-solid' : undefined} disabled={!ok} onClick={onConfirm}>{confirmLabel}</button>
          <button type="button" className="secondary" onClick={onCancel}>キャンセル</button>
        </div>
      </div>
    </div>
  );
}
