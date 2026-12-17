"use client";

import { useEffect, useState } from 'react';
import { Maximize2, X } from 'lucide-react';

export function ZoomableImage({ src, alt }: { src: string; alt: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  return <>
    <button type="button" className="zoomable-image" onClick={() => setOpen(true)} aria-label={`Увеличить: ${alt}`} title="Открыть крупный просмотр">
      <img src={src} alt={alt} />
      <span><Maximize2 size={14} /> Увеличить</span>
    </button>
    {open && <div className="image-lightbox" role="dialog" aria-modal="true" aria-label={`Крупный просмотр: ${alt}`} onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <button type="button" className="image-lightbox-close" onClick={() => setOpen(false)} aria-label="Закрыть"><X size={19} /></button>
      <img src={src} alt={alt} />
      <p>{alt} · нажмите Escape, чтобы закрыть</p>
    </div>}
  </>;
}
