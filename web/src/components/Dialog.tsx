import { useEffect, useId, useRef, type ReactNode } from 'react';

/** 模态弹窗：role=dialog，名称取标题；Esc 关闭（可选）。 */
export function Dialog({ title, children, onClose, className, label }: { title: ReactNode; children: ReactNode; onClose?: () => void; className?: string; label?: string }) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('button.primary, button');
    el?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="mask" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${className ?? ''}`} role="dialog" aria-modal="true" aria-labelledby={label ? undefined : id} aria-label={label} ref={ref}>
        {typeof title === 'string' ? <h3 id={id}>{title}</h3> : <div id={id}>{title}</div>}
        {children}
      </div>
    </div>
  );
}
