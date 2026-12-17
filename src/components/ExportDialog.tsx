"use client";

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDownToLine, X } from 'lucide-react';
import { fileStem } from '../lib/fileName';

export interface ExportRequest {
  partId?: string;
  title: string;
  name: string;
}

export function ExportDialog({ request, available, pending, onClose, onExport }: {
  request: ExportRequest;
  available: boolean;
  pending: boolean;
  onClose: () => void;
  onExport: (name: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(request.name);
  const [error, setError] = useState('');
  const extension = request.partId ? 'stl' : 'zip';
  const safe = fileStem(name, '');

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    input.current?.focus();
    input.current?.select();
    return () => element?.close();
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!safe || pending || !available) return;
    setError('');
    try { await onExport(safe); }
    catch { setError('Файл не удалось сформировать. Попробуйте повторить сохранение.'); }
  };

  return <dialog ref={dialog} className="help-modal export-dialog" aria-labelledby="export-title" onCancel={event => {
    event.preventDefault();
    if (!pending) onClose();
  }} onClick={event => { if (event.target === event.currentTarget && !pending) onClose(); }}>
    <form onSubmit={submit}>
      <button type="button" className="modal-close" onClick={onClose} disabled={pending} aria-label="Закрыть"><X size={19} /></button>
      <span className="modal-icon"><ArrowDownToLine size={20} /></span>
      <h2 id="export-title">{request.partId ? 'Сохранить деталь' : 'Сохранить архив'}</h2>
      <p className="export-detail">{request.title}</p>
      <label className="field-label" htmlFor="export-file-name">Имя файла</label>
      <div className="file-name-field">
        <input ref={input} id="export-file-name" className="text-input" type="text" maxLength={100} value={name} disabled={pending} onChange={event => setName(event.target.value)} autoComplete="off" required />
        <span aria-hidden="true">.{extension}</span>
      </div>
      <p className="export-name-preview" aria-live="polite">{safe ? `${safe}.${extension}` : 'Введите имя для сохранения.'}</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="export-actions">
        <button type="button" className="tool-button" onClick={onClose} disabled={pending}>Отмена</button>
        <button type="submit" className="modal-confirm" disabled={!safe || pending || !available}>
          <ArrowDownToLine size={15} /> {pending ? 'Подготавливаем файл…' : `Скачать ${extension.toUpperCase()}`}
        </button>
      </div>
    </form>
  </dialog>;
}