import { useLayoutEffect, useRef, useState } from 'react';
import { accessSaves, exportCurrentProgress, loadSaveSlot, peekSaveSlot, saveCopy } from '../game/storage';
import type { GameState } from '../game/types';

type Props = {
  id: string;
  name: string;
  snapshot?: GameState;
  onOpen: (save:GameState) => void;
  onBack?: () => void;
  onExit?: () => void;
};

// Native modal makes the underlying simulation, library and menu inert.
export function SaveConflict({id,name,snapshot,onOpen,onBack,onExit}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [exported,setExported] = useState(false);
  const [latest] = useState(()=>peekSaveSlot(id));
  const when = (state: GameState) => {
    const minutes = Math.floor(state.hour * 60);
    return 'Day '+state.day+' at '+[Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':');
  };
  useLayoutEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  async function open(copy:boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const state = await accessSaves(()=>{
        if (copy && snapshot) {
          const saved = saveCopy(snapshot);
          if (!saved.result.ok) throw new Error('Cannot create a separate slot. Download your progress to keep a copy.');
          return loadSaveSlot(saved.result.colonyId) ?? saved.copy;
        }
        return loadSaveSlot(id);
      });
      if (!state) throw new Error('This save is no longer available. Save a copy or download your progress.');
      onOpen(state);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Cannot access browser storage. Download your progress first.');
      setBusy(false);
    }
  }
  function download() {
    if (!snapshot) return;
    try {
      const url=URL.createObjectURL(new Blob([exportCurrentProgress(snapshot)],{type:'application/json'}));
      const link=document.createElement('a');
      link.href=url;
      link.download='rimfront-progress.json';
      link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),10000);
      setExported(true);
    } catch { setError('Could not download progress. Check browser permissions.'); }
  }
  return <dialog ref={dialog} aria-labelledby="save-conflict-title" onCancel={e=>{
      e.preventDefault(); if (!busy) onBack?.();
    }} onKeyDown={e=>e.stopPropagation()}
    className="rim-panel fixed inset-0 m-auto max-h-[92dvh] w-[min(90vw,390px)] overflow-y-auto rounded-2xl p-5 text-[#F1EDE2] backdrop:bg-black/75">
    <h2 id="save-conflict-title" className="rim-display text-lg font-bold text-[#ffcb75]">
      {latest?'This save changed':'Save unavailable'}
    </h2>
    <p className="my-3 text-sm leading-5 break-words">
      {latest ? <>Another tab updated <strong>{name}</strong>. The latest save is from {when(latest)}.
        {snapshot && ' Loading it replaces this tab’s progress from '+when(snapshot)+'.'}</> :
        <>The slot for <strong>{name}</strong> may have been removed or damaged.</>}
      {snapshot && ' Save a copy to keep this version in a separate slot.'}
    </p>
    {error && <p role="alert" className="mb-3 text-sm text-[#ffbcb8]">{error}</p>}
    <div className="flex flex-col gap-2">
      {snapshot && <button disabled={busy} className="rim-btn-brass min-h-[48px] rounded-xl font-bold"
        onClick={()=>open(true)}>Save a copy</button>}
      {latest && <button disabled={busy} className="rim-btn-steel min-h-[48px] rounded-xl font-bold"
        onClick={()=>open(false)}>Load latest</button>}
      {snapshot && <button disabled={busy} className="min-h-[44px] text-sm" onClick={download}>Download my progress</button>}
      {onBack && <button disabled={busy} className="min-h-[44px]" onClick={onBack}>Back</button>}
      {exported && onExit && <>
        <p className="text-sm">Check that the file downloaded before leaving. This tab’s changes will be discarded.</p>
        <button disabled={busy} className="rim-btn-steel min-h-[44px] rounded-xl" onClick={onExit}>Leave without saving</button>
      </>}
    </div>
  </dialog>;
}
