"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDownToLine, Bookmark, Box, Cable, Check, ChevronLeft, ChevronRight, CircleHelp, Contrast, Image as ImageIcon, ImagePlus, Info,
  Layers3, Lightbulb, MousePointer2, Printer, Puzzle, RotateCcw, Sparkles, SunMedium, X, LampCeiling,
} from 'lucide-react';
import SceneView from './SceneView';
import { ExportDialog, type ExportRequest } from './components/ExportDialog';
import { PresetsSection } from './components/PresetsSection';
import { Segmented } from './components/ui';
import { BrushCanvas } from './components/BrushCanvas';
import { ZoomableImage } from './components/ZoomableImage';
import { BRUSH_DEFAULTS, transformStrokes, type BrushOptions, type BrushStroke } from './lib/brush';
import { getTextContours, loadFont, type TextContours } from './lib/fonts';
import { autoThreshold, tracePhoto } from './lib/photo';
import { brushPattern, disposeDesign, generateLamp, rasterizePattern, type LampDesign, type LithoSource, type PatternOptions } from './lib/wallGenerator';
import { lithoRange, perimeterEmitters, pointLedSources, stripLayout, tintLight } from './lib/litho';
import { fileStem, rememberFileName, savedFileName } from './lib/fileName';
import { download, downloadDataUrl, exportLamp, exportMountKit, exportPart, listParts, silhouetteSVG, type PrintPart } from './lib/stlExport';
import { ImageSection, JointsSection, LidSection, LightSection, PrintSection, ShadowSection, ShapeSection, SourceSection, type SectionContext } from './sections';
import {
  DEFAULT_LIGHT, DEFAULT_SETTINGS, normalizeSettings,
  type LightSettings, type Mode, type PhotoSource, type SectionId, type Settings, type View,
} from './types';

const SECTIONS: { id: SectionId; label: string; icon: ReactNode; view: View }[] = [
  { id: 'source', label: 'Изображение', icon: <ImageIcon size={16} />, view: 'shadow' },
  { id: 'image', label: 'Обработка', icon: <Contrast size={16} />, view: 'mask' },
  { id: 'shadow', label: 'Тень', icon: <SunMedium size={16} />, view: 'shadow' },
  { id: 'shape', label: 'Форма', icon: <Box size={16} />, view: 'model' },
  { id: 'joints', label: 'Крепления', icon: <Puzzle size={16} />, view: 'model' },
  { id: 'lid', label: 'Крышка', icon: <LampCeiling size={16} />, view: 'litho' },
  { id: 'light', label: 'Свет', icon: <Lightbulb size={16} />, view: 'shadow' },
  { id: 'print', label: 'Печать', icon: <Printer size={16} />, view: 'panels' },
  { id: 'presets', label: 'Пресеты', icon: <Bookmark size={16} />, view: 'shadow' },
];

const VIEWS: { id: View; label: string }[] = [
  { id: 'shadow', label: 'Стена' },
  { id: 'model', label: '3D-модель' },
  { id: 'panels', label: 'Развёртка' },
  { id: 'mask', label: 'Обработка' },
  { id: 'litho', label: 'Литография' },
];

function mergeSettings(previous: Settings, values: Partial<Settings>): Settings {
  let strokes = values.brushStrokes ?? previous.brushStrokes;
  if (values.flipX !== undefined && values.flipX !== previous.flipX) strokes = transformStrokes(strokes, 'flipX');
  if (values.flipY !== undefined && values.flipY !== previous.flipY) strokes = transformStrokes(strokes, 'flipY');
  if (values.imageRotation !== undefined && values.imageRotation !== previous.imageRotation) strokes = transformStrokes(strokes, 'rotate', (values.imageRotation - previous.imageRotation) / 90);
  return normalizeSettings({ ...previous, ...values, brushStrokes: strokes });
}

const EXAMPLES = {
  wolf: { url: '/images/example-stencil.jpg', name: 'Пример: волк' },
  cat: { url: '/images/example-cat.jpg', name: 'Пример: кот' },
};

const WIRE_ROUTE_LABELS: Record<Settings['wireRoute'], string> = {
  axial: 'внутренний канал стойки', clips: 'клипсы снаружи стойки',
  wall: 'скрытый периметр корпуса', side: 'боковой канал к LED',
};

function WiringSchematic({ settings }: { settings: Settings }) {
  const redPath = settings.wireRoute === 'wall'
    ? 'M24 77 H46 Q50 77 50 73 V67 H88 V22'
    : settings.wireRoute === 'clips'
      ? 'M24 77 H67 V67 Q67 63 72 63 V34 Q72 30 77 30 H88 V22'
      : settings.wireRoute === 'side'
        ? 'M24 77 H84 V65 Q84 61 89 61 V34 H121 V22'
        : 'M24 77 H88 V22';
  const bluePath = settings.wireRoute === 'wall'
    ? 'M24 83 H42 Q46 83 46 71 H93 V22'
    : settings.wireRoute === 'clips'
      ? 'M24 83 H62 V70 Q62 66 67 66 V38 Q67 34 73 34 H93 V22'
      : settings.wireRoute === 'side'
        ? 'M24 83 H90 V68 Q90 64 95 64 V39 H126 V22'
        : 'M24 83 H94 V22';
  const exit = settings.wireExit === 'bottom'
    ? { x: 24, y: 80, label: 'выход снизу', rotate: 0 }
    : settings.wireExit === 'left'
      ? { x: 24, y: 80, label: 'выход слева', rotate: -90 }
      : { x: 24, y: 80, label: 'выход справа', rotate: 90 };
  const ledX = settings.wireRoute === 'side' ? 123 : 91;
  return <aside className="wire-schematic-overlay" aria-label="Увеличенная схема проводки поверх симуляции света">
    <div className="wire-schematic-title"><Cable size={13} /> Проводка · {WIRE_ROUTE_LABELS[settings.wireRoute]}</div>
    <svg viewBox="0 0 192 104" role="img" aria-label={`Маршрут: ${WIRE_ROUTE_LABELS[settings.wireRoute]}, ${exit.label}`}>
      <rect x="77" y="55" width="52" height="26" rx="3" fill="#3a372f" stroke="#c8b38b" strokeWidth="1.2" />
      <rect x="87" y="24" width="8" height="32" rx="2" fill="#5e5443" stroke="#9b8a6d" strokeWidth="1" />
      <path d={redPath} fill="none" stroke="#fa6551" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d={bluePath} fill="none" stroke="#65adff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      {settings.stripCircuit && <>
        <path d="M52 77 V71 H125" fill="none" stroke="#fa6551" strokeWidth="1.4" strokeDasharray="2 2" />
        <path d="M48 83 V75 H125" fill="none" stroke="#65adff" strokeWidth="1.4" strokeDasharray="2 2" />
        <rect x="112" y="69" width="15" height="6" rx="1.5" fill={settings.stripColor} stroke="#fff6de" strokeWidth="0.7" />
      </>}
      {settings.wireRoute === 'clips' && [36, 44, 52].map(y => <ellipse key={y} cx="71" cy={y} rx="7" ry="2.2" fill="none" stroke="#edc77e" strokeWidth="1.4" />)}
      {settings.wireRoute === 'wall' && <path d="M36 73V67H88" fill="none" stroke="#e4bf79" strokeWidth="1.2" strokeDasharray="2 2" />}
      {settings.wireRoute === 'side' && <path d="M84 55H128" stroke="#e4bf79" strokeWidth="1.2" strokeDasharray="2 2" />}
      <circle cx={ledX} cy="18" r="6.5" fill="#fff0c4" stroke="#fff" strokeWidth="1" />
      <path d={`M${ledX - 3.5} 18h7m-3.5-3.5v7`} stroke="#343632" strokeWidth="1.4" />
      <path d={`M${exit.x} ${exit.y} l-4 3 m4 -3 l4 3`} stroke="#f2c271" strokeWidth="1.5" transform={`rotate(${exit.rotate} ${exit.x} ${exit.y})`} />
      <text x="135" y="72" fill="#b9c6b4" fontSize="7">Ø{settings.wireHole.toFixed(1)} мм</text>
      {settings.stripCircuit && <text x="135" y="82" fill="#e5c897" fontSize="6.5">+ лента (2-я цепь)</text>}
      <text x="10" y="99" fill="#aeb8aa" fontSize="7">+ красный · − синий · {exit.label}</text>
    </svg>
  </aside>;
}

export default function App() {
  const [mode, setMode] = useState<Mode>('photo');
  const [section, setSection] = useState<SectionId>('source');
  const [view, setView] = useState<View>('shadow');
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [light, setLightState] = useState<LightSettings>(DEFAULT_LIGHT);
  const [photo, setPhoto] = useState<PhotoSource | null>(null);
  const [design, setDesign] = useState<LampDesign | null>(null);
  const [maskPreview, setMaskPreview] = useState('');
  const [grayPreview, setGrayPreview] = useState('');
  const [basePreview, setBasePreview] = useState('');
  const [brush, setBrushState] = useState<BrushOptions>(BRUSH_DEFAULTS);
  const [brushRedo, setBrushRedo] = useState<BrushStroke[]>([]);
  const [brushNotice, setBrushNotice] = useState('');
  const [selectedPanel, setSelectedPanel] = useState(0);
  const [busy, setBusy] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [fileName, setFileName] = useState(savedFileName);
  const [exportRequest, setExportRequest] = useState<ExportRequest | null>(null);
  const [buildError, setBuildError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const [focusJointKey, setFocusJointKey] = useState(0);
  const [exploded, setExploded] = useState(false);
  const [showWiring, setShowWiring] = useState(false);
  const [showLightOverlay, setShowLightOverlay] = useState(false);
  const [lithoView, setLithoView] = useState<'lit' | 'depth'>('lit');
  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const loadSequence = useRef(0);
  const silhouetteRef = useRef<{ contours: TextContours; options: PatternOptions } | null>(null);
  const lithoRef = useRef<LithoSource | null>(null);
  const normalShadowRef = useRef<{ shadowWidth: number; lightHeight: number; panelHeight: number; baseHeight: number } | null>(null);
  const [lithoReady, setLithoReady] = useState(false);

  const toggleLargeShadow = useCallback(() => {
    setSettings(previous => {
      if (!previous.largeShadow) {
        normalShadowRef.current = {
          shadowWidth: previous.shadowWidth,
          lightHeight: previous.lightHeight,
          panelHeight: previous.panelHeight,
          baseHeight: previous.baseHeight,
        };
        return normalizeSettings({
          ...previous,
          largeShadow: true,
          shadowWidth: Math.max(1500, previous.shadowWidth),
          largeShadowMode: 'auto',
          largeShadowQuality: 'high',
        });
      }
      const saved = normalShadowRef.current;
      normalShadowRef.current = null;
      return normalizeSettings({
        ...previous,
        largeShadow: false,
        shadowWidth: saved ? Math.min(1200, saved.shadowWidth) : DEFAULT_SETTINGS.shadowWidth,
        lightHeight: saved ? Math.min(150, saved.lightHeight) : DEFAULT_SETTINGS.lightHeight,
        panelHeight: saved ? Math.min(146, saved.panelHeight) : DEFAULT_SETTINGS.panelHeight,
        baseHeight: saved ? saved.baseHeight : DEFAULT_SETTINGS.baseHeight,
      });
    });
  }, []);

  const update = useCallback(<K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings(previous => mergeSettings(previous, { [key]: value }));
  }, []);
  const patch = useCallback((values: Partial<Settings>) => {
    setSettings(previous => mergeSettings(previous, values));
  }, []);
  const setBrush = useCallback((values: Partial<BrushOptions>) => setBrushState(previous => ({ ...previous, ...values })), []);
  const onBrushStroke = useCallback((stroke: BrushStroke) => {
    if (settings.brushStrokes.length >= 64) { setBrushNotice('Достигнут лимит 64 мазка. Отмените или очистите правки.'); return; }
    setSettings(previous => ({ ...previous, brushStrokes: [...previous.brushStrokes, stroke] }));
    setBrushRedo([]); setBrushNotice('');
  }, [settings.brushStrokes.length]);
  const undoBrush = useCallback(() => {
    const last = settings.brushStrokes.at(-1);
    if (!last) return;
    setBrushRedo(stack => [...stack, last]);
    setSettings(previous => ({ ...previous, brushStrokes: previous.brushStrokes.slice(0, -1) }));
    setBrushNotice('');
  }, [settings.brushStrokes]);
  const redoBrush = useCallback(() => {
    const last = brushRedo.at(-1);
    if (!last) return;
    setSettings(previous => ({ ...previous, brushStrokes: [...previous.brushStrokes, last] }));
    setBrushRedo(stack => stack.slice(0, -1));
  }, [brushRedo]);
  const clearBrush = useCallback(() => { setSettings(previous => ({ ...previous, brushStrokes: [] })); setBrushRedo([]); setBrushNotice(''); }, []);
  const resetBrush = useCallback(() => { setSettings(previous => ({ ...previous, brushStrokes: [] })); setBrushRedo([]); setBrushNotice(''); }, []);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (section !== 'image' || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      if (event.shiftKey) redoBrush(); else undoBrush();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [section, mode, undoBrush, redoBrush]);
  const setLight = useCallback((values: Partial<LightSettings>) => setLightState(previous => ({ ...previous, ...values })), []);

  const loadExample = useCallback((kind: 'wolf' | 'cat') => {
    const sequence = ++loadSequence.current;
    const example = EXAMPLES[kind];
    const image = new Image();
    image.onload = () => {
      if (sequence !== loadSequence.current) return;
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
      setPhoto({ image, url: example.url, name: example.name, example: true });
      resetBrush();
      setUploadError('');
    };
    image.onerror = () => { if (sequence === loadSequence.current) setUploadError('Не удалось открыть пример. Выберите своё изображение.'); };
    image.src = example.url;
  }, [resetBrush]);

  useEffect(() => {
    loadExample('wolf');
    return () => {
      loadSequence.current++;
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, [loadExample]);

  useEffect(() => {
    if (!helpOpen) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setHelpOpen(false); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [helpOpen]);

  const chooseFile = useCallback((file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setUploadError('Выберите изображение в формате JPG, PNG или WEBP.'); return; }
    if (file.size > 15 * 1024 * 1024) { setUploadError('Файл слишком большой. Максимальный размер: 15 МБ.'); return; }
    const sequence = ++loadSequence.current;
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      if (sequence !== loadSequence.current) { URL.revokeObjectURL(url); return; }
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = url;
      setPhoto({ image, url, name: file.name, example: false });
      resetBrush();
      setUploadError('');
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      if (sequence === loadSequence.current) setUploadError('Не удалось прочитать файл. Попробуйте другое изображение.');
    };
    image.src = url;
  }, [resetBrush]);

  const removePhoto = useCallback(() => {
    loadSequence.current++;
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    objectUrlRef.current = null;
    setPhoto(null); setMaskPreview(''); setGrayPreview(''); setBasePreview(''); setUploadError(''); resetBrush();
  }, [resetBrush]);

  // Regenerate the lamp whenever the image or the geometry changes (light settings do not).
  useEffect(() => {
    let cancelled = false;
    if (mode === 'photo' && !photo) {
      setDesign(null); setBusy(false); setBuildError(''); setMaskPreview(''); setGrayPreview(''); setBasePreview('');
      return;
    }
    setBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        let contours: TextContours;
        let options: PatternOptions;
        let gray = '';
        let base = '';
        if (mode === 'photo' && photo) {
          const traced = tracePhoto(photo.image, settings, settings.largeShadow ? (settings.largeShadowQuality === 'high' ? 1250 : 950) : undefined);
          contours = traced;
          gray = traced.grayPreview;
          base = traced.basePreview;
          lithoRef.current = traced.litho;
          options = { fillRule: 'evenodd' };
        } else {
          const font = await loadFont(settings.fontId);
          if (cancelled) return;
          contours = getTextContours(font, settings.text.replace(/[\r\n\t]/g, ' '), 100, settings.spacing);
          // Font outlines may overlap, so text uses nonzero filling.
          options = { fillRule: 'nonzero', invert: settings.invert, outline: settings.mode === 'edges', lineWidth: settings.lineWidth };
        }
        if (cancelled) return;
        if (mode === 'photo') { setGrayPreview(gray); setBasePreview(base); }
        if (!contours.contours.length) {
          setDesign(null); setMaskPreview(''); silhouetteRef.current = null;
          setBuildError(mode === 'photo' ? 'Не найдено тёмных областей. Измените порог или инвертируйте изображение.' : 'Введите текст для создания светильника.');
          return;
        }
        const mapResolution = settings.largeShadow ? (settings.largeShadowQuality === 'high' ? 2200 : 1600) : 1200;
        let pattern = rasterizePattern(contours, { ...options, resolution: mapResolution });
        if (mode === 'text') {
          const brushed = brushPattern(pattern, settings.brushStrokes);
          pattern = brushed.pattern;
          base = brushed.basePreview;
          gray = brushed.grayPreview;
          if (brushed.contours) { contours = brushed.contours; options = { fillRule: 'evenodd' }; }
        }
        if (mode === 'text') {
          // Text lithophane: letters thick, background thin.
          const lithoGray = new Float32Array(pattern.width * pattern.height);
          for (let i = 0; i < lithoGray.length; i++) lithoGray[i] = 255 * (1 - pattern.coverage[i]);
          lithoRef.current = { width: pattern.width, height: pattern.height, gray: lithoGray };
        }
        setGrayPreview(gray);
        setBasePreview(base);
        const next = generateLamp(pattern, settings, settings.lithophane ? lithoRef.current : null);
        if (cancelled) { disposeDesign(next); return; }
        silhouetteRef.current = { contours, options };
        setMaskPreview(pattern.preview);
        setLithoReady(Boolean(lithoRef.current));
        setDesign(next);
        setBuildError('');
      } catch (error) {
        if (!cancelled) {
          console.error(error);
          setDesign(null);
          setBuildError(error instanceof Error ? error.message : 'Не удалось создать модель.');
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    }, 140);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [mode, photo, settings]);

  const lithoPreview = useMemo(() => {
    const surface = design?.lithoColorCanvas ?? design?.lithoCanvas;
    return surface ? tintLight(surface, light.color, light.brightness, design?.lithoColorCanvas ? 0.55 : 0) : '';
  }, [design, light.color, light.brightness]);
  const thicknessPreview = useMemo(() => design?.lithoThicknessCanvas?.toDataURL() ?? '', [design]);

  useEffect(() => () => { if (design) disposeDesign(design); }, [design]);
  useEffect(() => { setSelectedPanel(0); }, [settings.shape]);

  const goTo = (id: SectionId) => {
    setSection(id);
    const target = SECTIONS.find(entry => entry.id === id)!;
    setView(target.view);
    if (id !== 'joints') setExploded(false);
  };
  const sectionIndex = SECTIONS.findIndex(entry => entry.id === section);

  const parts = useMemo(() => design ? listParts(design) : [], [design]);
  const selectedPart = exportRequest?.partId ? parts.find(part => part.id === exportRequest.partId) : null;
  const canExport = Boolean(design && !busy && (!exportRequest?.partId || selectedPart));
  const downloadAll = () => setExportRequest({ title: 'Все детали STL и инструкция по сборке.', name: fileName });
  const downloadPart = (part: PrintPart) => setExportRequest({ partId: part.id, title: part.name, name: `${Array.from(fileName).slice(0, 55).join('')}-${fileStem(part.file)}` });
  const downloadMountKit = async () => {
    if (!design || busy || exporting) return;
    setExporting(true);
    try { await exportMountKit(design, fileName); }
    catch (error) { setBuildError(error instanceof Error ? error.message : 'Не удалось сохранить комплект крепления.'); }
    finally { setExporting(false); }
  };
  const confirmExport = async (name: string) => {
    if (!canExport || !design || !exportRequest || exporting) return;
    setExporting(true);
    try {
      if (selectedPart) exportPart(selectedPart, name);
      else {
        await exportLamp(design, name);
        setFileName(name);
        rememberFileName(name);
      }
      setExportRequest(null);
    } finally { setExporting(false); }
  };

  const ctx: SectionContext = {
    settings, update, patch, mode, setMode: next => { if (next !== mode) resetBrush(); setMode(next); }, photo, design, busy, light, setLight,
    inputRef, chooseFile, loadExample, removePhoto, uploadError,
    onAutoThreshold: () => { if (photo) update('threshold', autoThreshold(photo.image, settings)); },
    onDownloadGray: () => grayPreview && downloadDataUrl(grayPreview, 'chb-izobrazhenie.png'),
    onDownloadSilhouettePng: () => maskPreview && downloadDataUrl(maskPreview, 'siluet.png'),
    onDownloadSilhouetteSvg: () => {
      const data = silhouetteRef.current;
      if (!data) return;
      const svg = silhouetteSVG(data.contours, { fillRule: data.options.fillRule ?? 'evenodd', invert: data.options.invert, outline: data.options.outline, lineWidth: data.options.lineWidth });
      download(new Blob([svg], { type: 'image/svg+xml' }), 'siluet.svg');
    },
    hasGray: Boolean(grayPreview), hasSilhouette: Boolean(maskPreview),
    brush, setBrush, onBrushStroke, undoBrush, redoBrush, clearBrush, canRedo: brushRedo.length > 0, brushNotice,
    onShowModel: () => { setView('model'); setExploded(false); },
    onShowExploded: () => { setView('model'); setExploded(true); },
    showWiring, onShowWiring: () => { setShowWiring(value => !value); setView('shadow'); setExploded(false); },
    onFocusJoint: () => { setView('model'); setExploded(true); setFocusJointKey(v => v + 1); },
    onToggleLargeShadow: toggleLargeShadow,
    exporting, onDownloadAll: downloadAll, onDownloadPart: downloadPart, onDownloadMountKit: () => { void downloadMountKit(); },
  };

  const panelParts = parts.filter(part => part.id.startsWith('wall'));
  const activePanel = design?.panels[Math.min(selectedPanel, (design?.panels.length ?? 1) - 1)];
  const sizeLabel = settings.shape === 'round' ? `⌀ ${settings.diameter} мм` : `${settings.baseWidth} × ${settings.baseLength} мм`;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-row">
          <a className="brand" href="#top" aria-label="Генератор теневых светильников">
            <span className="brand-mark"><span /></span>
            <h1 className="brand-title">Генератор теневых светильников</h1>
          </a>
          <div className="top-actions">
            <button className="help-button" onClick={() => setHelpOpen(true)}><CircleHelp size={17} /> <span>Как это работает</span></button>
            <button className="download-button" onClick={downloadAll} disabled={!design || busy || exporting} aria-label="Скачать для печати">
              <ArrowDownToLine size={17} /> <span>{exporting ? 'Собираем…' : 'Скачать для печати'}</span>
            </button>
          </div>
        </div>
        <nav className="section-nav" aria-label="Разделы">
          {SECTIONS.map((entry, index) => (
            <button key={entry.id} className={section === entry.id ? 'active' : ''} onClick={() => goTo(entry.id)} aria-current={section === entry.id ? 'page' : undefined}>
              <span className="nav-index">{index + 1}</span>{entry.icon}<span>{entry.label}</span>
            </button>
          ))}
        </nav>
      </header>

      <main className={`editor ${view === 'mask' ? 'processing-editor' : ''}`} id="top">
        <section className="workspace" aria-label="Предпросмотр">
          <div className="workspace-header">
            <div className="status-chips">
              <span className="chip">{settings.shape === 'round' ? 'Круглый' : 'Прямоугольный'} · {sizeLabel}</span>
              <span className="chip"><span className="color-dot" style={{ background: light.color }} />{light.brightness}%</span>
            </div>
            <div className="view-tabs" role="tablist" aria-label="Режим предпросмотра">
              {VIEWS.map(entry => (
                <button key={entry.id} className={view === entry.id ? 'active' : ''} role="tab" aria-selected={view === entry.id} onClick={() => setView(entry.id)}>{entry.label}</button>
              ))}
            </div>
          </div>

          <div className={`preview-frame view-${view}`}>
            <SceneView design={design} view={view} resetKey={resetKey} focusJointKey={focusJointKey} light={light} exploded={exploded && view === 'model'} showWiring={showWiring && (view === 'model' || view === 'shadow')} />
            {(view === 'shadow' || view === 'model') && <>
              <div className="preview-caption"><span className="live-dot" /> {view === 'model' ? (exploded ? 'ДЕТАЛИ В РАЗБОРЕ' : 'КОНСТРУКЦИЯ СВЕТИЛЬНИКА') : 'СИМУЛЯЦИЯ НА СТЕНЕ'}</div>
              <div className="preview-tools">
                {(view === 'model' || view === 'shadow') && showWiring && <span className="wire-preview-badge"><span className="wire-key red" /> + <span className="wire-key dark" /> − СХЕМА ПРОВОДКИ</span>}
                {(view === 'model' || view === 'shadow') && <button className={`overlay-button ${showWiring ? 'active' : ''}`} onClick={() => setShowWiring(value => !value)} aria-pressed={showWiring}><Cable size={15} /> {showWiring ? 'Скрыть проводку' : 'Проводка'}</button>}
                {view === 'model' && <button className={`overlay-button ${exploded ? 'active' : ''}`} onClick={() => setExploded(value => !value)}><Layers3 size={15} /> {exploded ? 'Собрать' : 'Разнести детали'}</button>}
                <button className="reset-view" onClick={() => setResetKey(value => value + 1)} title="Вернуть исходный вид" aria-label="Вернуть исходный вид"><RotateCcw size={16} /></button>
              </div>
              {view === 'shadow' && showWiring && <WiringSchematic settings={settings} />}
              {view === 'shadow' && design && <div className="shadow-dimensions">{settings.shadowWidth} × {Math.round(design.shadowHeight)} мм</div>}
            </>}

            {view === 'mask' && (
              <div className="mask-stage">
                <div className={`stage-grid ${mode === 'photo' ? '' : 'text-brush'}`}>
                  {mode === 'photo' && photo && <figure><div className="stage-image"><ZoomableImage src={photo.url} alt="Исходное изображение" /></div><figcaption>1 · Исходное</figcaption></figure>}
                  <figure><div className="stage-image checker"><BrushCanvas src={basePreview} strokes={settings.brushStrokes} brush={brush} onStroke={onBrushStroke} /></div><figcaption>{mode === 'photo' ? '2 · Кисть и Ч/Б обработка' : '1 · Кисть и Ч/Б'}</figcaption></figure>
                  <figure><div className="stage-image">{maskPreview ? <ZoomableImage src={maskPreview} alt="Итоговый силуэт тени" /> : <span>—</span>}</div><figcaption>{mode === 'photo' ? '3 · Силуэт тени' : 'Силуэт тени'}</figcaption></figure>
                </div>
              </div>
            )}

            {view === 'litho' && (
              <div className="litho-stage">
                {settings.lithophane ? (() => {
                  const area = design?.lithoArea;
                  const range = lithoRange(settings);
                  const strip = stripLayout(settings);
                  const ratio = area ? area.x / area.y : (settings.shape === 'round' ? 1 : settings.baseWidth / settings.baseLength);
                  const overlay = showLightOverlay && lithoView === 'lit' && Boolean(area && lithoPreview);
                  const emitters = overlay && settings.lithoLight === 'strip' ? perimeterEmitters(settings) : [];
                  const pointLeds = overlay && settings.lithoLight === 'led' ? pointLedSources(settings) : [];
                  const picture = lithoView === 'lit' ? lithoPreview : thicknessPreview;
                  return (
                    <>
                      <div className={`litho-preview ${settings.shape}`} style={{ aspectRatio: ratio, width: `min(var(--litho-scale), 420px, calc(var(--litho-preview-maxh) * ${ratio}))` }}>
                        {lithoView === 'lit' && picture && <div className="litho-glow" style={{ background: light.color, opacity: Math.min(0.45, (light.brightness / 100) * 0.28) }} />}
                        {picture ? <img src={picture} alt={lithoView === 'lit' ? 'Литография на просвет' : 'Карта толщины крышки'} /> : <div className="litho-empty">Загрузите изображение</div>}
                        {overlay && area && (
                          <svg className="litho-overlay" viewBox={`${-area.x} ${-area.y} ${area.x * 2} ${area.y * 2}`} aria-hidden="true">
                            {settings.lithoLight === 'strip' ? (
                              <>
                                {strip.round
                                  ? <circle cx={0} cy={0} r={strip.ir - 0.6} fill="none" stroke="#fff6de" strokeOpacity={settings.lithoStripDensity === 'cob' ? 0.85 : 0.45} strokeWidth={settings.lithoStripDensity === 'cob' ? 2.2 : 1.1} strokeDasharray={settings.lithoStripDensity === 'cob' ? undefined : '3 2'} />
                                  : <rect x={-strip.ix + 0.6} y={-strip.iy + 0.6} width={(strip.ix - 0.6) * 2} height={(strip.iy - 0.6) * 2} rx={1} fill="none" stroke="#fff6de" strokeOpacity={settings.lithoStripDensity === 'cob' ? 0.85 : 0.45} strokeWidth={settings.lithoStripDensity === 'cob' ? 2.2 : 1.1} strokeDasharray={settings.lithoStripDensity === 'cob' ? undefined : '3 2'} />}
                                {settings.lithoStripDensity !== 'cob' && emitters.map((em, i) => (
                                  <circle key={i} cx={em.x} cy={-em.y} r={1.0} fill="#fffbe8" fillOpacity={0.9} />
                                ))}
                              </>
                            ) : (
                              pointLeds.map((led, i) => (
                                <g key={i}>
                                  <circle cx={led.x} cy={-led.y} r={4.5} fill="none" stroke="#fff6de" strokeOpacity={0.65} strokeWidth={0.9} strokeDasharray="2 1.5" />
                                  <circle cx={led.x} cy={-led.y} r={1.8} fill="#fffbe8" />
                                </g>
                              ))
                            )}
                          </svg>
                        )}
                        <div className="litho-ring" />
                      </div>
                      <div className="litho-info">
                        <h2>Литография на крышке</h2>
                        <span className="litho-quality">{settings.lithoColor ? 'CMY · ' : ''}768 px · {settings.lithoSmooth ? 'плотная сетка' : 'быстрая сетка'} · {settings.lithoDetail}% деталей</span>
                        <p>{lithoView === 'lit'
                          ? (settings.lithoSide === 'inner'
                              ? 'Лицевая сторона гладкая. Рисунок виден на просвет благодаря разной толщине пластика с изнанки.'
                              : 'Рельеф вынесен на внешнюю сторону — рисунок заметен на ощупь и при дневном свете, а изнутри подсвечивается.')
                          : 'Светлые участки на карте толще. Сплошной край и кольцо вокруг стойки поддерживают крышку.'}</p>
                        <Segmented label="Вид литографии" value={lithoView} onChange={setLithoView} options={[
                          { value: 'lit', label: 'На просвет' }, { value: 'depth', label: 'Карта толщины' },
                        ]} />
                        {picture && <button type="button" className="tool-button litho-download" onClick={() => downloadDataUrl(picture, lithoView === 'lit' ? 'litografiya.png' : 'litografiya-tolshchina.png')}><ArrowDownToLine size={14} /> Скачать превью PNG</button>}
                        {lithoView === 'depth' ? <div className="thickness-legend"><div /><span>{range.minT.toFixed(2)} мм</span><span>{range.maxT.toFixed(2)} мм</span></div> : <>
                          <p className="litho-detail">{settings.lithoLight === 'strip' ? `Лента ${strip.width} мм по контуру · около ${Math.ceil(strip.length / 10)} см` : `${settings.lithoLightCount} светодиодов внутри корпуса`}</p>
                          <button type="button" className={`overlay-button litho-toggle ${showLightOverlay ? 'active' : ''}`} aria-pressed={showLightOverlay} onClick={() => setShowLightOverlay(v => !v)}>
                            <Lightbulb size={14} /> {showLightOverlay ? 'Скрыть схему света' : 'Показать схему света'}
                          </button>
                        </>}
                      </div>
                    </>
                  );
                })() : (
                  <div className="litho-off">
                    <LampCeiling size={30} />
                    <h2>Литография выключена</h2>
                    <p>Включите «Сделать изображение литографией», чтобы крышка стала светящейся картиной.</p>
                    <button type="button" className="wide-button primary" onClick={() => update('lithophane', true)}><LampCeiling size={15} /> Включить литографию</button>
                  </div>
                )}
              </div>
            )}

            {view === 'panels' && (
              <div className="panels-stage">
                <div className="panels-heading"><div><p className="overline">МОДЕЛЬ ДЛЯ ПЕЧАТИ</p><h2>Развёртка {settings.shape === 'round' ? 'цилиндра' : 'стенок'}</h2><p>Каждая точка рассчитана по лучу от светодиода. По нижнему поясу показаны крепления{settings.assemblyMarks ? ', вырезы и цифры сборки' : ' и вырезы'}.</p></div><Layers3 size={21} /></div>
                {design ? <>
                  <div className={`panel-grid ${design.panels.length === 1 ? 'single' : ''}`}>
                    {design.panels.map((panel, index) => (
                      <button className={`panel-preview ${selectedPanel === index ? 'selected' : ''}`} key={panel.side} onClick={() => setSelectedPanel(index)} aria-pressed={selectedPanel === index}>
                        <div className="panel-art"><img src={panel.preview} alt={`Узор: ${panel.title.toLowerCase()}`} /></div>
                        <div className="panel-info"><span>{String(index + 1).padStart(2, '0')} <strong>{panel.title}</strong></span><small>{Math.round(panel.width)} × {Math.round(panel.height)} мм</small></div>
                      </button>
                    ))}
                  </div>
                  <div className="panel-download-row">
                    <p>{settings.shape === 'round' ? 'Цилиндр печатается вертикально, поясом на стол.' : 'Стенки печатаются плашмя. Пояс с окнами — у стены.'}</p>
                    <button onClick={() => activePanel && panelParts[selectedPanel] && downloadPart(panelParts[selectedPanel])} disabled={busy}><ArrowDownToLine size={15} /> Скачать STL</button>
                  </div>
                </> : <div className="mask-empty"><Layers3 size={30} /><p>Сначала загрузите изображение.</p></div>}
              </div>
            )}

            {!photo && mode === 'photo' && !busy && (view === 'shadow' || view === 'model') && (
              <div className="empty-overlay"><ImagePlus size={30} /><p>Загрузите изображение, чтобы создать светильник</p><button onClick={() => { goTo('source'); inputRef.current?.click(); }}>Выбрать файл</button></div>
            )}
            {busy && <div className="processing"><span /> Рассчитываем светильник</div>}
          </div>
          <div className="workspace-footer">
            <div><MousePointer2 size={15} /><span>{view === 'panels' ? 'Выберите стенку для отдельного скачивания' : view === 'mask' ? 'Настройте обработку в разделе «Обработка»' : view === 'litho' ? 'Предпросмотр приблизительный: яркость зависит от пластика и источника света' : 'Зажмите и двигайте, чтобы вращать · колёсико для масштаба'}</span></div>
            <span className="footer-status"><span className="status-dot" /> Обновляется автоматически</span>
          </div>
          {buildError && <div className="workspace-error" role="alert"><Info size={16} /> {buildError}</div>}
        </section>

        <aside className="editor-panel" aria-label="Настройки раздела">
          <div className="panel-inner" key={section}>
            <div className="panel-title">
              <span className="panel-step">Шаг {sectionIndex + 1} из {SECTIONS.length}</span>
              <h2>{SECTIONS[sectionIndex].icon}{SECTIONS[sectionIndex].label}</h2>
            </div>
            {section === 'source' && <SourceSection ctx={ctx} />}
            {section === 'image' && <ImageSection ctx={ctx} />}
            {section === 'shadow' && <ShadowSection ctx={ctx} />}
            {section === 'shape' && <ShapeSection ctx={ctx} />}
            {section === 'joints' && <JointsSection ctx={ctx} />}
            {section === 'lid' && <LidSection ctx={ctx} lithoReady={lithoReady} grayPreview={lithoPreview || grayPreview} />}
            {section === 'light' && <LightSection ctx={ctx} />}
            {section === 'print' && <PrintSection ctx={ctx} />}
            {section === 'presets' && <PresetsSection snapshot={{ settings, light, mode, fileName }} onApply={preset => {
              setSettings(normalizeSettings({ ...DEFAULT_SETTINGS, ...preset.settings, lightMount: preset.settings.lightMount ?? 'cylinder' }));
              setLightState({ ...DEFAULT_LIGHT, ...preset.light });
              setMode(preset.mode);
              setFileName(preset.fileName);
              rememberFileName(preset.fileName);
              setBuildError('');
            }} />}
          </div>
          <div className="panel-footer">
            <button onClick={() => goTo(SECTIONS[sectionIndex - 1].id)} disabled={sectionIndex === 0}><ChevronLeft size={16} /> {sectionIndex > 0 ? SECTIONS[sectionIndex - 1].label : 'Назад'}</button>
            <button className="next" onClick={() => goTo(SECTIONS[sectionIndex + 1].id)} disabled={sectionIndex === SECTIONS.length - 1}>{sectionIndex < SECTIONS.length - 1 ? SECTIONS[sectionIndex + 1].label : 'Далее'} <ChevronRight size={16} /></button>
          </div>
        </aside>
      </main>

      {exportRequest && <ExportDialog key={`${exportRequest.partId ?? 'all'}:${exportRequest.name}`} request={exportRequest} available={canExport} pending={exporting} onClose={() => setExportRequest(null)} onExport={confirmExport} />}
      {helpOpen && (
        <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setHelpOpen(false); }}>
          <div className="help-modal" role="dialog" aria-modal="true" aria-labelledby="help-title">
            <button className="modal-close" onClick={() => setHelpOpen(false)} aria-label="Закрыть"><X size={19} /></button>
            <span className="modal-icon"><Sparkles size={22} /></span>
            <h2 id="help-title">Как создаётся светильник</h2>
            <p>Светодиод стоит в центре, вокруг него — стенки. Для каждой точки стенки программа проводит луч от светодиода к стене и проверяет, должна ли там быть тень.</p>
            <div className="help-steps">
              {SECTIONS.map((entry, index) => (
                <div key={entry.id}><span>{String(index + 1).padStart(2, '0')}</span><p><strong>{entry.label}</strong><br />{[
                  'Загрузите фото, рисунок или введите текст.',
                  'Переведите изображение в Ч/Б, настройте тон, фон и контуры.',
                  'Задайте размер и положение тени на стене.',
                  'Выберите форму и настройте прочность стенок и ширину перемычек.',
                  'Настройте защёлки со скобами, магниты любого размера, направляющие и монтаж.',
                  'Включите крышку-литографию и настройте светодиодную ленту по контуру коробки.',
                  'Подберите цвет, яркость и тип светодиода, эффекты.',
                  'Задайте имя файла и скачайте STL или архив с инструкцией.',
                  'Сохраните любимые настройки и перенесите их через JSON.',
                ][index]}</p></div>
              ))}
            </div>
            <p className="help-caveat">Крепления рассчитаны под типичную точность FDM-печати. Перед печатью всего комплекта проверьте посадку на корпусе и одной стенке. Физическая сборка не тестировалась.</p>
            <button className="modal-confirm" onClick={() => setHelpOpen(false)}><Check size={16} /> Понятно</button>
          </div>
        </div>
      )}
    </div>
  );
}
