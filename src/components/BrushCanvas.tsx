"use client";

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { applyBrushStrokes, BRUSH_TOOLS, type BrushOptions, type BrushPoint, type BrushStroke } from '../lib/brush';
import { Maximize2, Minimize2 } from 'lucide-react';

interface Props {
  src: string;
  strokes: BrushStroke[];
  brush: BrushOptions;
  onStroke: (stroke: BrushStroke) => void;
}

export function BrushCanvas({ src, strokes, brush, onStroke }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const base = useRef<ImageData | null>(null);
  const draft = useRef<BrushStroke | null>(null);
  const raf = useRef(0);
  const renderRef = useRef<() => void>(() => {});
  const [cursor, setCursor] = useState<{ x: number; y: number; size: number } | null>(null);
  const [before, setBefore] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const render = () => {
    const element = canvas.current, context = element?.getContext('2d'), image = base.current;
    if (!element || !context || !image) return;
    const data = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
    if (!before) {
      const gray = new Float32Array(image.width * image.height), alpha = new Float32Array(gray.length);
      for (let i = 0; i < gray.length; i++) { gray[i] = image.data[i * 4]; alpha[i] = image.data[i * 4 + 3] / 255; }
      const all = draft.current ? [...strokes, draft.current] : strokes;
      const edited = applyBrushStrokes(gray, image.width, image.height, all, alpha);
      for (let i = 0; i < edited.length; i++) {
        const v = Math.round(Math.max(0, Math.min(255, edited[i])));
        data.data[i * 4] = data.data[i * 4 + 1] = data.data[i * 4 + 2] = v;
        data.data[i * 4 + 3] = Math.round(alpha[i] * 255);
      }
    }
    context.putImageData(data, 0, 0);
  };

  renderRef.current = render;

  useEffect(() => {
    if (!src) return;
    let cancelled = false;
    const image = new Image();
    image.onload = () => {
      if (cancelled || !canvas.current) return;
      const element = canvas.current;
      element.width = image.naturalWidth; element.height = image.naturalHeight;
      const context = element.getContext('2d', { willReadFrequently: true });
      if (!context) return;
      context.drawImage(image, 0, 0);
      base.current = context.getImageData(0, 0, element.width, element.height);
      renderRef.current();
    };
    image.src = src;
    return () => { cancelled = true; };
    // The source is changed only by global processing/orientation, not by brush strokes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  useEffect(() => { render(); }, [strokes, before]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { cancelAnimationFrame(raf.current); }, []);

  const pointAt = (event: PointerEvent<HTMLCanvasElement>): BrushPoint | null => {
    const element = canvas.current;
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    const scale = Math.min(rect.width / element.width, rect.height / element.height);
    const w = element.width * scale, h = element.height * scale;
    const x = (event.clientX - rect.left - (rect.width - w) / 2) / w;
    const y = (event.clientY - rect.top - (rect.height - h) / 2) / h;
    setCursor({ x: event.clientX - rect.left, y: event.clientY - rect.top, size: Math.min(w, h) * brush.size / 100 });
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    return { x, y };
  };

  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const point = pointAt(event);
    if (!draft.current || !point) return;
    const points = draft.current.points;
    const previous = points[points.length - 1];
    if (Math.hypot(point.x - previous.x, point.y - previous.y) < 0.002) return;
    if (points.length < 1200) points.push(point);
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(render);
  };

  const end = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!draft.current) return;
    cancelAnimationFrame(raf.current);
    const stroke = draft.current;
    draft.current = null;
    setDrawing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    onStroke({ ...stroke, points: stroke.points.map(p => ({ ...p })) });
  };

  return <div className={`brush-canvas-wrap ${expanded ? 'expanded' : ''}`}>
    <canvas ref={canvas} className={`brush-canvas ${before ? 'before' : ''}`} aria-label="Холст кисти: рисуйте по изображению" role="img"
      onPointerDown={event => {
        if (before) return;
        const point = pointAt(event);
        if (!point) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        draft.current = { ...brush, points: [point] };
        setDrawing(true); render();
      }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      onPointerLeave={() => { if (!draft.current) setCursor(null); }} />
    {cursor && !before && <span aria-hidden="true" className={`brush-cursor ${drawing ? 'drawing' : ''}`} style={{ left: cursor.x, top: cursor.y, width: cursor.size, height: cursor.size }} />}
    {!src && <span className="brush-empty">Загрузите фото в разделе «Изображение»</span>}
    {src && <button type="button" className="brush-expand" onClick={() => setExpanded(value => !value)} aria-label={expanded ? 'Уменьшить холст' : 'Увеличить холст'} title={expanded ? 'Уменьшить холст' : 'Увеличить холст'}>{expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>}
    {src && <button type="button" className={`brush-compare ${before ? 'active' : ''}`} aria-pressed={before} onClick={() => setBefore(value => !value)}>{before ? 'До правок' : 'После правок'}</button>}
    <span className="brush-tool-hint">{BRUSH_TOOLS.find(tool => tool.id === brush.tool)?.label} · рисуйте мышью или пальцем</span>
  </div>;
}
