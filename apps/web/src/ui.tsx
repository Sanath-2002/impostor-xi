import { ArrowLeft, Goal, Settings2, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { ButtonHTMLAttributes, MouseEventHandler, ReactNode } from 'react';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' };

export function Button({ variant = 'primary', type = 'button', className = '', ...props }: ButtonProps) {
  return <button {...props} type={type} className={`button button--${variant} ${className}`} />;
}

export function Screen({ title, label, children }: { title: string; label?: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section className="screen">
      <header className="screen-heading">
        {label && <p className="eyebrow">{label}</p>}
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
      </header>
      {children}
    </section>
  );
}

export function Wordmark({ onClick }: { onClick?: MouseEventHandler<HTMLAnchorElement> } = {}) {
  return <a className="wordmark" href="/" aria-label="Impostor XI home" onClick={onClick}>
    <span className="wordmark-icon"><Goal size={19} aria-hidden /></span>
    <span>IMPOSTOR <span className="accent">XI</span></span>
  </a>;
}

export function BackLink({ href = '/', children = 'Home' }: { href?: string; children?: ReactNode }) {
  return <a className="button button--quiet" href={href}><ArrowLeft size={18} aria-hidden />{children}</a>;
}

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  return (
    <dialog ref={dialog} className="panel modal" aria-labelledby="modal-title" onCancel={(event) => {
      event.preventDefault();
      onClose();
    }}>
      <div className="modal-header">
        <h2 id="modal-title">{title}</h2>
        <Button variant="quiet" className="icon-button" aria-label="Close dialog" onClick={onClose}>
          <X size={20} aria-hidden />
        </Button>
      </div>
      {children}
    </dialog>
  );
}

export function SettingsButton({ onClick }: { onClick: () => void }) {
  return <Button variant="quiet" className="icon-button" aria-label="Settings" onClick={onClick}>
    <Settings2 size={20} aria-hidden />
  </Button>;
}
