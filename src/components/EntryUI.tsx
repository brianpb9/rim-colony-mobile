import React, { useId, useLayoutEffect, useRef } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import type { Pawn } from '../game/types';
import { CharacterPortraitSVG } from './CharacterPortraitSVG';

export function CrewPortraits({crew, size = 53, featured = false}: {crew: Pawn[]; size?: number; featured?: boolean}) {
  const faces = crew.slice(0,5);
  return <div className="entry-portraits" role="img" aria-label={faces.map(p => p.name).join(', ')}
    style={{'--portrait': size+'px', '--overlap': -Math.max(7, Math.round(16 - size/6))+'px'} as React.CSSProperties}>
    {faces.map((pawn,i) => {
      const hero = featured && faces.length === 3 && i === 1;
      return <span key={pawn.id} className={hero ? 'featured' : ''} aria-hidden="true">
        <CharacterPortraitSVG pawn={pawn} size={hero ? size + 10 : size} animate={false}/>
      </span>;
    })}
  </div>;
}

// Only the topmost surface handles browser Back. Delay registration until
// after React's strict-mode mount probe, which must never consume a real Back.
export function useEntryBack(enabled: boolean, onBack: () => void, stayOnBack = false) {
  const callback = useRef({onBack,stayOnBack});
  callback.current = {onBack,stayOnBack};
  const id = useId();
  useLayoutEffect(() => {
    if (!enabled) return;
    let live = true;
    let pushed = false;
    const last = history.state;
    const back = (e: PopStateEvent) => {
      if (!pushed || e.state?.rfEntry !== last?.rfEntry || e.state?.rfWizard !== last?.rfWizard) return;
      e.stopImmediatePropagation();
      pushed = false;
      if (callback.current.stayOnBack) push();
      callback.current.onBack();
    };
    function push() {
      if (!live) return;
      try {
        history.pushState({ rfEntry: id }, '');
        pushed = true;
        window.addEventListener('popstate', back, true);
      } catch { /* Embedded browser without history. The visible controls still work. */ }
    }
    queueMicrotask(push);
    return () => {
      live = false;
      window.removeEventListener('popstate', back, true);
      if (pushed && history.state?.rfEntry === id) history.back();
    };
  }, [enabled, id]);
}

type SheetProps = {title: string; onClose: () => void; onBack?: () => void; children: React.ReactNode};

export function EntrySheet({ title, onClose, onBack, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const heading = useId();
  useEntryBack(true, onBack ?? onClose, Boolean(onBack));
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = document.activeElement;
    dialog.showModal();
    const viewport = window.visualViewport;
    const fit = () => {
      if (!viewport || viewport.scale !== 1) return;
      dialog.style.setProperty('--view-height', viewport.height + 'px');
      dialog.style.setProperty('--view-bottom', Math.max(0, window.innerHeight - viewport.offsetTop - viewport.height) + 'px');
    };
    fit();
    viewport?.addEventListener('resize', fit);
    viewport?.addEventListener('scroll', fit);
    return () => {
      viewport?.removeEventListener('resize', fit);
      viewport?.removeEventListener('scroll', fit);
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({preventScroll:true});
    };
  }, []);
  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
    const dialog = ref.current!;
    (dialog.querySelector<HTMLElement>('[autofocus]') ?? dialog.querySelector('h2'))?.focus({preventScroll:true});
  }, [title]);
  return <dialog className="entry-sheet" ref={ref} aria-labelledby={heading}
    onKeyDown={e => {if (e.key === 'Escape') e.stopPropagation();}}
    onCancel={e => {e.preventDefault(); (onBack ?? onClose)();}}
    onClick={e => {if (e.target === e.currentTarget) onClose();}}>
    <header>
      {onBack && <button type="button" className="entry-icon" aria-label="Back" onClick={onBack}><ChevronLeft/></button>}
      <h2 id={heading} tabIndex={-1}>{title}</h2>
      <button type="button" className="entry-icon" aria-label="Close" onClick={onClose}><X/></button>
    </header>
    <div ref={scroll} className="entry-sheet-content">{children}</div>
  </dialog>;
}
