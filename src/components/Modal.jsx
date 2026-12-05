import { useEffect } from 'react';

// 共用的跳出視窗（點外面或按 Esc 關閉）
export default function Modal({ title, onClose, children, footer, width = 560 }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="modal-bg" role="dialog" aria-modal="true" aria-label={title} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card modal" style={{ width }}>
        <div className="row between">
          <div className="title">{title}</div>
          <button className="link" aria-label="關閉" onClick={onClose} style={{ fontSize: 22, textDecoration: 'none' }}>×</button>
        </div>
        <div className="stack" style={{ gap: 12 }}>{children}</div>
        {footer && <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>{footer}</div>}
      </div>
    </div>
  );
}
