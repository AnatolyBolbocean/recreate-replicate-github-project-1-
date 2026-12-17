"use client";

import { useEffect, useMemo, useState, type DragEvent, type RefObject } from 'react';
import {
  Activity, ArrowDownToLine, ArrowLeftRight, Box, Cable, Circle, Contrast, Download, Eye, Flame, FlipHorizontal2,
  FlipVertical2, Hash, Image as ImageIcon, ImagePlus, KeyRound, Layers3, Lightbulb, Maximize2, Move, Palette, Printer, Puzzle,
  Rainbow, RectangleHorizontal, RotateCcw, RotateCw, Ruler, ScanLine, Sun, Type, Wand2, X, Zap,
} from 'lucide-react';
import { FONT_OPTIONS } from './lib/fonts';
import { BRUSH_TOOLS, type BrushOptions, type BrushStroke } from './lib/brush';
import {
  MAGNET_PRESETS, assemblyMarks, batterySpec, fasteners, jointType, magnetSpec, maxFastenerCount, minimumLightHeight,
  minBoxHeightForMagnet, minBoxHeightForSnap, recommendLargeShadow, safeMarkDepth, snapStrain,
} from './lib/lampTypes';
import { lithoRange, stripLayout } from './lib/litho';
import { assemblySteps, formatPairs, listParts, type PrintPart } from './lib/stlExport';
import type { LampDesign } from './lib/wallGenerator';
import { JointDiagram } from './components/JointDiagram';
import { MountControls } from './components/MountControls';
import { StripCircuitPanel } from './components/StripCircuit';
import { COLOR_CHANNELS } from './lib/colorLitho';
import { Group, Note, Segmented, Slider, Swatches, Toggle } from './components/ui';
import {
  COLOR_PRESETS, DEFAULT_IMAGE, LED_TYPES, TEMPERATURE_PRESETS, WALL_PRESETS,
  type LightSettings, type Mode, type PhotoSource, type Settings,
} from './types';

export interface SectionContext {
  settings: Settings;
  update: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  patch: (values: Partial<Settings>) => void;
  mode: Mode;
  setMode: (mode: Mode) => void;
  photo: PhotoSource | null;
  design: LampDesign | null;
  busy: boolean;
  light: LightSettings;
  setLight: (values: Partial<LightSettings>) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  chooseFile: (file?: File) => void;
  loadExample: (kind: 'wolf' | 'cat') => void;
  removePhoto: () => void;
  uploadError: string;
  onAutoThreshold: () => void;
  onDownloadGray: () => void;
  onDownloadSilhouettePng: () => void;
  onDownloadSilhouetteSvg: () => void;
  hasGray: boolean;
  hasSilhouette: boolean;
  brush: BrushOptions;
  setBrush: (values: Partial<BrushOptions>) => void;
  onBrushStroke: (stroke: BrushStroke) => void;
  undoBrush: () => void;
  redoBrush: () => void;
  clearBrush: () => void;
  canRedo: boolean;
  brushNotice: string;
  onShowModel: () => void;
  onShowExploded: () => void;
  onFocusJoint: () => void;
  onToggleLargeShadow: () => void;
  showWiring: boolean;
  onShowWiring: () => void;
  exporting: boolean;
  onDownloadAll: () => void;
  onDownloadPart: (part: PrintPart) => void;
  onDownloadMountKit: () => void;
}

const mm = (value: number, digits = 0) => `${value.toFixed(digits)} мм`;

/* ---------------------------------- 1. Изображение ---------------------------------- */

export function SourceSection({ ctx }: { ctx: SectionContext }) {
  const { settings, update, mode, setMode, photo } = ctx;
  const [dragging, setDragging] = useState(false);
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    ctx.chooseFile(event.dataTransfer.files[0]);
  };
  return <>
    <Group number="01" title="Источник">
      <Segmented value={mode} onChange={setMode} options={[
        { value: 'photo', label: 'Фото или рисунок', icon: <ImageIcon size={15} /> },
        { value: 'text', label: 'Текст', icon: <Type size={15} /> },
      ]} />
    </Group>
    {mode === 'photo' ? (
      <Group number="02" title="Ваше изображение" hint="Лучше всего подходят контрастные рисунки и силуэты на светлом фоне.">
        <input ref={ctx.inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Загрузить фото"
          onChange={event => { ctx.chooseFile(event.target.files?.[0]); event.currentTarget.value = ''; }} />
        <div className={`upload-box ${dragging ? 'dragging' : ''} ${!photo ? 'upload-empty' : ''}`}
          onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
          {photo ? <>
            <img className="source-thumb" src={photo.url} alt="Загруженное изображение" />
            <div className="source-details">
              <div className="source-title" title={photo.name}>{photo.name}</div>
              <div className="source-meta">{photo.example ? 'Пример' : `${photo.image.naturalWidth} × ${photo.image.naturalHeight} px`}</div>
              <button className="text-action" onClick={() => ctx.inputRef.current?.click()}><ImagePlus size={14} /> Заменить</button>
            </div>
            <button className="remove-image" onClick={ctx.removePhoto} aria-label="Удалить изображение" title="Удалить изображение"><X size={15} /></button>
          </> : (
            <button className="empty-upload-button" onClick={() => ctx.inputRef.current?.click()}>
              <span className="upload-icon"><ImagePlus size={22} /></span>
              <strong>Загрузить изображение</strong>
              <span>или перетащите файл сюда</span>
            </button>
          )}
        </div>
        <div className="upload-subline"><span>JPG, PNG, WEBP · до 15 МБ</span></div>
        {ctx.uploadError && <p className="field-error" role="alert">{ctx.uploadError}</p>}
        <div className="example-row">
          <span>Примеры:</span>
          <button onClick={() => ctx.loadExample('wolf')}>Волк (рисунок)</button>
          <button onClick={() => ctx.loadExample('cat')}>Кот (фото)</button>
        </div>
      </Group>
    ) : (
      <Group number="02" title="Ваша надпись">
        <label className="field-label" htmlFor="shadow-text">Текст для проекции</label>
        <input id="shadow-text" className="text-input" value={settings.text} maxLength={32} onChange={event => update('text', event.target.value)} placeholder="Введите текст" />
        <label className="field-label" htmlFor="font-select">Шрифт</label>
        <div className="select-wrap">
          <select id="font-select" value={settings.fontId} onChange={event => update('fontId', event.target.value)}>
            {FONT_OPTIONS.map(font => <option key={font.id} value={font.id}>{font.label}</option>)}
          </select>
        </div>
        <Slider label="Интервал букв" value={settings.spacing} display={mm(settings.spacing)} min={-5} max={30} step={1} onChange={value => update('spacing', value)} />
      </Group>
    )}
  </>;
}

/* ---------------------------------- 2. Обработка ---------------------------------- */

export function ImageSection({ ctx }: { ctx: SectionContext }) {
  const { settings: s, update, patch, mode } = ctx;
  const photo = mode === 'photo';
  return <>
    <Group number="01" title="Режим" icon={<ScanLine size={15} />}
      hint={s.mode === 'edges' ? 'Контуры: тенью станут линии границ — получится графичный рисунок-обводка.' : 'Силуэт: всё тёмное станет тенью, светлое пропустит свет.'}>
      <Segmented value={s.mode} onChange={value => update('mode', value)} options={[
        { value: 'silhouette', label: photo ? 'Силуэт (Ч/Б)' : 'Заливка' },
        { value: 'edges', label: photo ? 'Контуры' : 'Обводка' },
      ]} />
      {photo && s.mode === 'silhouette' && (
        <div className="slider-with-action">
          <Slider label="Порог чёрного" value={s.threshold} display={`${Math.round(s.threshold / 255 * 100)}%`} min={15} max={245} step={1} onChange={value => update('threshold', value)} hint="Больше — больше чёрного в тени." />
          <button className="mini-button" onClick={ctx.onAutoThreshold} disabled={!ctx.photo}><Wand2 size={13} /> Авто</button>
        </div>
      )}
      {photo && s.mode === 'edges' && <Slider label="Чувствительность контуров" value={s.edgeSensitivity} display={`${s.edgeSensitivity}%`} min={5} max={100} step={1} onChange={value => update('edgeSensitivity', value)} />}
      {s.mode === 'edges' && <Slider label="Толщина линий" value={s.lineWidth} display={`${s.lineWidth}`} min={1} max={10} step={1} onChange={value => update('lineWidth', value)} />}
      <Toggle label="Инвертировать" description="Светлое станет тенью, тёмное — светом" checked={s.invert} onChange={value => update('invert', value)} icon={<ArrowLeftRight size={15} />} />
    </Group>

      <Group number="02" title="Локальная кисть" icon={<Wand2 size={15} />} hint="Рисуйте по холсту. Мазки меняют силуэт, STL и литографию; исходник остаётся нетронутым.">
        <Segmented label="Инструмент" value={ctx.brush.tool} columns={2} onChange={tool => ctx.setBrush({ tool })} options={BRUSH_TOOLS.map(tool => ({ value: tool.id, label: tool.label, hint: tool.hint }))} />
        <p className="size-caption">{BRUSH_TOOLS.find(tool => tool.id === ctx.brush.tool)?.hint}</p>
        <Slider label="Размер кисти" value={ctx.brush.size} display={`${ctx.brush.size}%`} min={1} max={30} step={1} onChange={size => ctx.setBrush({ size })} />
        <Slider label="Сила" value={ctx.brush.strength} display={`${ctx.brush.strength}%`} min={1} max={100} step={1} onChange={strength => ctx.setBrush({ strength })} />
        <Slider label="Мягкость края" value={100 - ctx.brush.hardness} display={`${100 - ctx.brush.hardness}%`} min={0} max={100} step={5} onChange={value => ctx.setBrush({ hardness: 100 - value })} />
        <div className="button-row brush-actions">
          <button type="button" className="tool-button" disabled={!s.brushStrokes.length} onClick={ctx.undoBrush}><RotateCcw size={14} /> Отменить</button>
          <button type="button" className="tool-button" disabled={!ctx.canRedo} onClick={ctx.redoBrush}><RotateCw size={14} /> Повторить</button>
          <button type="button" className="tool-button" disabled={!s.brushStrokes.length} onClick={ctx.clearBrush}><X size={14} /> Очистить</button>
        </div>
        <p className="size-caption" role="status">{ctx.brushNotice || `Мазков: ${s.brushStrokes.length} / 64 · Ctrl/⌘ Z — отменить, Shift + Ctrl/⌘ Z — повторить`}</p>
      </Group>
    {photo ? <>
      <Group number="03" title="Тон изображения" icon={<Contrast size={15} />} hint="Коррекция применяется до перевода в чёрно-белое.">
        <Slider label="Яркость" value={s.brightness} display={`${s.brightness > 0 ? '+' : ''}${s.brightness}`} min={-100} max={100} step={1} onChange={value => update('brightness', value)} />
        <Slider label="Контраст" value={s.contrast} display={`${s.contrast > 0 ? '+' : ''}${s.contrast}`} min={-100} max={100} step={1} onChange={value => update('contrast', value)} />
        <Slider label="Гамма (полутона)" value={s.gamma} display={s.gamma.toFixed(2)} min={0.3} max={3} step={0.05} onChange={value => update('gamma', value)} />
        <Slider label="Резкость" value={s.sharpen} display={`${s.sharpen}%`} min={0} max={100} step={5} onChange={value => update('sharpen', value)} />
      </Group>

      <Group number="04" title="Фон и детали" icon={<Layers3 size={15} />}>
        <Toggle label="Удалить фон" description="Убирает однотонный фон по краям изображения" checked={s.removeBackground} onChange={value => update('removeBackground', value)} />
        {s.removeBackground && <Slider label="Допуск фона" value={s.backgroundTolerance} display={`${s.backgroundTolerance}%`} min={5} max={90} step={1} onChange={value => update('backgroundTolerance', value)} />}
        <Slider label="Сглаживание контура" value={s.smoothing} display={s.smoothing === 0 ? 'выкл.' : `${s.smoothing} / 10`} min={0} max={10} step={1} onChange={value => update('smoothing', value)} hint="Больше — плавнее линии, меньше мелких деталей." />
      </Group>

      <Group number="05" title="Ориентация" icon={<RotateCw size={15} />}>
        <div className="button-row">
          <button className={`tool-button ${s.flipX ? 'active' : ''}`} onClick={() => update('flipX', !s.flipX)}><FlipHorizontal2 size={15} /> Отразить</button>
          <button className={`tool-button ${s.flipY ? 'active' : ''}`} onClick={() => update('flipY', !s.flipY)}><FlipVertical2 size={15} /> Перевернуть</button>
          <button className="tool-button" onClick={() => update('imageRotation', ((s.imageRotation + 90) % 360) as Settings['imageRotation'])}><RotateCw size={15} /> 90°</button>
        </div>
        <button className="reset-settings" onClick={() => patch(DEFAULT_IMAGE)}><RotateCcw size={14} /> Сбросить обработку</button>
      </Group>
    </> : <Note>Для текста доступны режим заливки или обводки и инверсия. Шрифт и интервал — в разделе «Изображение».</Note>}

    <Group number={photo ? '06' : '03'} title="Скачать результат" icon={<Download size={15} />}>
      <div className="button-row wrap">
        <button className="tool-button" onClick={ctx.onDownloadGray} disabled={!ctx.hasGray}><ArrowDownToLine size={14} /> {photo ? 'Ч/Б фото (PNG)' : 'Ч/Б текст (PNG)'}</button>
        <button className="tool-button" onClick={ctx.onDownloadSilhouettePng} disabled={!ctx.hasSilhouette}><ArrowDownToLine size={14} /> Силуэт (PNG)</button>
        <button className="tool-button" onClick={ctx.onDownloadSilhouetteSvg} disabled={!ctx.hasSilhouette}><ArrowDownToLine size={14} /> Силуэт (SVG)</button>
      </div>
    </Group>
  </>;
}

/* ---------------------------------- 3. Тень ---------------------------------- */

export function ShadowSection({ ctx }: { ctx: SectionContext }) {
  const { settings: s, update, patch, design, light, setLight } = ctx;
  const fidelity = design ? Math.round(design.fidelity * 100) : null;
  const aspect = design && design.settings.shadowWidth > 0 ? design.shadowHeight / design.settings.shadowWidth : 1;
  const targetHeight = Math.max(1, s.shadowWidth * aspect);
  const recommendation = recommendLargeShadow(s, s.shadowWidth, targetHeight);
  const panelSpan = s.shape === 'round' ? s.diameter : Math.max(s.baseWidth, s.baseLength);
  const wallGridBudget = s.largeShadow ? (s.largeShadowQuality === 'high' ? 900000 : 520000) : 420000;
  const wallGridDetail = Math.min(s.largeShadow && s.largeShadowQuality === 'high' ? 5.8 : 5, Math.sqrt(wallGridBudget / (panelSpan * s.panelHeight)));
  const wallPixelDetail = Math.min(s.largeShadow ? (s.largeShadowQuality === 'high' ? 2200 : 1600) : 1200, s.shadowWidth) / Math.max(1, s.shadowWidth / 1000);
  const actualScale = s.lightHeight / Math.max(1, s.lightHeight - s.panelHeight);
  const penumbraMm = light.ledSize * Math.max(0, actualScale - 1);
  const needsSharpLed = s.largeShadow && (light.ledSize > 1.0 || s.thickness > 1.8 || s.webBoost > 0.1);
  const minimumWall = s.wallJoint === 'magnet' ? magnetSpec(s).minThickness : s.wallJoint === 'bayonet' ? s.snapDepth + 1.3 : s.wallJoint === 'screw' ? 1.6 : 1.2;

  useEffect(() => {
    if (!s.largeShadow || s.largeShadowMode !== 'auto') return;
    if (Math.abs(s.lightHeight - recommendation.lightHeight) < 1 && Math.abs(s.panelHeight - recommendation.panelHeight) < 1) return;
    patch({ lightHeight: recommendation.lightHeight, panelHeight: recommendation.panelHeight });
  }, [s.largeShadow, s.largeShadowMode, s.shadowWidth, s.shiftX, s.shiftY, s.rotation, s.shape, s.baseWidth, s.baseLength, s.diameter, s.baseHeight, s.thickness, s.clearance, aspect, recommendation.lightHeight, recommendation.panelHeight, patch]);

  return <>
    <Group number="01" title="Размер тени на стене" icon={<Ruler size={15} />}>
      <button type="button" className={`wide-button large-shadow-btn ${s.largeShadow ? 'active' : 'primary'}`} aria-pressed={s.largeShadow} onClick={ctx.onToggleLargeShadow}>
        <Maximize2 size={15} /> {s.largeShadow ? 'Режим большой тени включён' : 'Режим большой тени'}
      </button>
      <p className="size-caption">
        {s.largeShadow
          ? 'Широкая проекция 0,8–8 м: повышенная сетка деталей, адаптированный расчёт света и подбор геометрии.'
          : 'Включите для широкой проекции на всю стену без потери чёткости и деталей.'}
      </p>
      {s.largeShadow && (
        <div className="preset-chips" role="group" aria-label="Быстрый размер большой тени">
          {[1500, 2500, 4000, 6000, 8000].map(w => (
            <button key={w} type="button" className={`preset-chip ${s.shadowWidth === w ? 'active' : ''}`} onClick={() => update('shadowWidth', w)}>
              {(w / 1000).toFixed(w % 1000 === 0 ? 0 : 1)} м
            </button>
          ))}
        </div>
      )}
      <Slider label={s.largeShadow ? 'Ширина большой тени' : 'Ширина тени'} value={s.shadowWidth} display={mm(s.shadowWidth)} min={s.largeShadow ? 800 : 250} max={s.largeShadow ? 8000 : 1200} step={s.largeShadow ? 50 : 10} onChange={value => update('shadowWidth', value)} hint={s.largeShadow ? `Высота проекции: около ${mm(targetHeight)} · карта ${s.largeShadowQuality === 'high' ? '2200' : '1600'} px (${Math.round(wallPixelDetail)} px/м), стенки ${wallGridDetail.toFixed(1)} яч./мм.` : undefined} />
      {design && <div className="size-caption">Высота с сохранением пропорций: {mm(design.shadowHeight)}</div>}
    </Group>
    {s.largeShadow && <Group number="02" title="Настройка большой тени" icon={<Maximize2 size={15} />} hint="Для широкой тени без размытия и обрезки увеличиваем дистанцию LED до стены, вылет стенок и плотность расчётной сетки.">
      <Segmented label="Режим подбора" value={s.largeShadowMode} columns={2} onChange={value => update('largeShadowMode', value)} options={[
        { value: 'auto', label: 'Автоматически', hint: 'Автоматически подбирает высоту LED и вылет панелей под ширину, сдвиг и поворот.' },
        { value: 'manual', label: 'Вручную', hint: 'Настройте высоту LED, вылет панелей, толщину и размер источника вручную.' },
      ]} />
      <Segmented label="Детализация проекции" value={s.largeShadowQuality} columns={2} onChange={value => update('largeShadowQuality', value)} options={[
        { value: 'high', label: 'Макс. качество', hint: 'Фото 1250 px, маска 2200 px, стена 3072 px, сетка стенок до 5.8 яч./мм.' },
        { value: 'balanced', label: 'Быстрее', hint: 'Фото 950 px, маска 1600 px, стена 2048 px — быстрее пересчёт.' },
      ]} />
      {s.largeShadowMode === 'auto' ? <>
        <div className="large-shadow-report">
          <b>Авто-расчёт оптики и стенок</b>
          <span>LED над стеной: {recommendation.lightHeight} мм · вылет стенок: {recommendation.panelHeight} мм</span>
          <span>Увеличение: ×{recommendation.scale.toFixed(1)} · полоса узора: {recommendation.patternBand.toFixed(0)} мм</span>
          <span>Охват на стене: {Math.round(recommendation.projectedSpan)} мм · полутень края: ±{penumbraMm.toFixed(1)} мм</span>
          <span>Стенки: {wallGridDetail.toFixed(1)} яч./мм · карта: {Math.round(wallPixelDetail)} пикс./м</span>
          {recommendation.projectedSpan < Math.max(s.shadowWidth, targetHeight) * 1.02 && <strong>Нужен запас: увеличьте размеры корпуса во вкладке «Форма» или уменьшите ширину.</strong>}
        </div>
        <button type="button" className="wide-button primary" onClick={() => patch({ lightHeight: recommendation.lightHeight, panelHeight: recommendation.panelHeight, largeShadowQuality: 'high' })}><Wand2 size={15} /> Пересчитать геометрию автоматически</button>
      </> : <>
        <Slider label="Высота LED от стены" value={s.lightHeight} display={mm(s.lightHeight)} min={s.baseHeight + 30} max={360} step={1} onChange={value => update('lightHeight', value)} hint="Больше высота — шире и плавнее ложится рисунок на стенки." />
        <Slider label="Вылет панелей от стены" value={s.panelHeight} display={mm(s.panelHeight)} min={s.baseHeight + 5} max={s.lightHeight - 4} step={1} onChange={value => update('panelHeight', value)} hint="Определяет, какая часть внешней тени уместится на стенках." />
        <Slider label="Толщина стенок (чёткость)" value={s.thickness} display={mm(s.thickness, 1)} min={+(minimumWall.toFixed(1))} max={5} step={0.1} onChange={value => update('thickness', value)} hint="Тоньше стенки — меньше паразитных засветов на широкой проекции." />
        <Slider label="Размер светодиода (полутень)" value={light.ledSize} display={mm(light.ledSize, 1)} min={0.2} max={12} step={0.1} onChange={value => setLight({ ledType: 'custom', ledSize: value })} hint={`Сейчас полутень на краю: ±${penumbraMm.toFixed(1)} мм (для резкого края ≤ 1 мм).`} />
        <div className="preset-chips" role="group" aria-label="Быстрый выбор диода">
          {LED_TYPES.filter(t => t.id !== 'custom').map(type => (
            <button key={type.id} type="button" className={`preset-chip ${light.ledType === type.id ? 'active' : ''}`} onClick={() => setLight({ ledType: type.id, ledSize: type.size })}>
              {type.label}
            </button>
          ))}
        </div>
        <button type="button" className="tool-button" onClick={() => patch({ lightHeight: recommendation.lightHeight, panelHeight: recommendation.panelHeight })}><Wand2 size={14} /> Подставить авто-расчёт ({recommendation.lightHeight} / {recommendation.panelHeight} мм)</button>
      </>}
      {needsSharpLed && (
        <button type="button" className="tool-button" onClick={() => {
          setLight({ ledType: 'smd0603', ledSize: 0.8 });
          patch({ thickness: Math.max(minimumWall, 1.6), webBoost: 0 });
        }}><Zap size={14} /> Оптимизировать чёткость (SMD 0603 + тонкие стенки)</button>
      )}
      <div className="meter"><div style={{ width: `${fidelity ?? 0}%` }} /></div>
      <Note tone={fidelity !== null && fidelity < 85 ? 'warn' : 'info'}>
        Полнота проекции: {fidelity ?? 0}% · полутень: ±{penumbraMm.toFixed(1)} мм.
        {fidelity !== null && fidelity < 88 ? ' Часть рисунка выходит за край стенок — увеличьте вылет или примените автоподбор.' : ' Вся тень помещается на стенках с высокой детализацией.'}
      </Note>
    </Group>}
    <Group number={s.largeShadow ? '03' : '02'} title="Положение изображения" icon={<Move size={15} />} hint="Центр изображения закрыт корпусом светильника. Сдвиньте рисунок, если важная деталь оказалась под ним.">
      <Slider label="Сдвиг по горизонтали" value={s.shiftX} display={mm(s.shiftX)} min={-1000} max={1000} step={s.largeShadow ? 10 : 5} onChange={value => update('shiftX', value)} />
      <Slider label="Сдвиг по вертикали" value={s.shiftY} display={mm(s.shiftY)} min={-1000} max={1000} step={s.largeShadow ? 10 : 5} onChange={value => update('shiftY', value)} />
      <Slider label="Поворот" value={s.rotation} display={`${s.rotation}°`} min={-180} max={180} step={5} onChange={value => update('rotation', value)} />
      <button className="reset-settings" onClick={() => patch({ shiftX: 0, shiftY: 0, rotation: 0 })}><RotateCcw size={14} /> По центру</button>
    </Group>
    {fidelity !== null && !s.largeShadow && (
      <Group number="03" title="Качество проекции" icon={<Eye size={15} />}>
        <div className="meter"><div style={{ width: `${fidelity}%` }} /></div>
        <p className="size-caption">Стенки воспроизводят {fidelity}% рисунка.{fidelity < 90 ? ' Часть изображения выходит за зону стенок — увеличьте их высоту или уменьшите тень.' : ''}</p>
      </Group>
    )}
  </>;
}

/* ---------------------------------- 4. Форма ---------------------------------- */

const STRENGTH_OPTIONS = [
  { label: 'Точный рисунок', thickness: 1.6, webBoost: 0, bridgeWidth: 1.2, panelBaseBand: 0 },
  { label: 'Баланс', thickness: 2, webBoost: 0.25, bridgeWidth: 1.8, panelBaseBand: 1 },
  { label: 'Усиленные', thickness: 3, webBoost: 0.8, bridgeWidth: 2.8, panelBaseBand: 5 },
];

export function ShapeSection({ ctx }: { ctx: SectionContext }) {
  const { settings: s, update, patch, design } = ctx;
  const floating = design?.panels.reduce((sum, panel) => sum + panel.floatingPieces, 0) ?? 0;
  const minHeight = s.wallJoint === 'snap' ? minBoxHeightForSnap(s) : s.wallJoint === 'magnet' ? minBoxHeightForMagnet(s) : 14;
  const minimumWall = s.wallJoint === 'magnet' ? magnetSpec(s).minThickness : s.wallJoint === 'bayonet' ? s.snapDepth + 1.3 : s.wallJoint === 'screw' ? 1.6 : 1.2;
  return <>
    <Group number="01" title="Форма светильника" icon={<Box size={15} />}>
      <Segmented value={s.shape} onChange={value => update('shape', value)} options={[
        { value: 'rect', label: 'Прямоугольный', icon: <RectangleHorizontal size={15} /> },
        { value: 'round', label: 'Круглый', icon: <Circle size={15} /> },
      ]} />
      <Note>{s.shape === 'round'
        ? 'Круглый светильник: цилиндрическая стенка печатается целиком вертикально. Проверьте нависания в слайсере.'
        : 'Прямоугольный светильник: четыре плоские стенки печатаются плашмя.'}</Note>
    </Group>
    <Group number="02" title="Размеры" icon={<Ruler size={15} />}>
      {s.shape === 'round'
        ? <Slider label="Диаметр" value={s.diameter} display={mm(s.diameter)} min={80} max={200} step={1} onChange={value => update('diameter', value)} />
        : <>
          <Slider label="Ширина" value={s.baseWidth} display={mm(s.baseWidth)} min={70} max={180} step={1} onChange={value => update('baseWidth', value)} />
          <Slider label="Длина (высота базы)" value={s.baseLength} display={mm(s.baseLength)} min={70} max={200} step={1} onChange={value => update('baseLength', value)} />
        </>}
      <div className="calc-grid">
        <label>
          <span>Высота стен, мм</span>
          <input
            type="number"
            className="num-input"
            aria-label="Высота стен, мм"
            min={s.baseHeight + 5}
            max={s.lightHeight - 4}
            step={1}
            value={Math.round(s.panelHeight)}
            onChange={event => {
              const v = parseFloat(event.target.value);
              if (Number.isFinite(v)) update('panelHeight', v);
            }}
          />
        </label>
        <label>
          <span>Высота корпуса, мм</span>
          <input
            type="number"
            className="num-input"
            aria-label="Высота корпуса, мм"
            min={Math.max(14, minHeight)}
            max={38}
            step={1}
            value={Math.round(s.baseHeight)}
            onChange={event => {
              const v = parseFloat(event.target.value);
              if (Number.isFinite(v)) update('baseHeight', v);
            }}
          />
        </label>
      </div>
      <div className="calc-result compact">
        <b>Высота стен: {Math.round(s.panelHeight)} мм · Свет: {Math.round(s.lightHeight)} мм</b>
        <span>Полоса узора: {Math.max(0, Math.round(s.panelHeight - s.baseHeight - s.panelBaseBand))} мм (корпус {Math.round(s.baseHeight)} мм + пояс {Math.round(s.panelBaseBand)} мм)</span>
      </div>
      <Slider label="Вылет (высота) стенок" value={s.panelHeight} display={mm(s.panelHeight)} min={s.baseHeight + 5} max={s.lightHeight - 4} step={1} onChange={value => update('panelHeight', value)} hint="Выше стенки — больше рисунка помещается вдали от светильника." />
      <Slider label="Высота корпуса" value={s.baseHeight} display={mm(s.baseHeight)} min={Math.max(14, minHeight)} max={38} step={1} onChange={value => update('baseHeight', value)} />
    </Group>
    <Group number="03" title="Прочность стенок" icon={<Layers3 size={15} />} hint="Усиление меняет STL и может сделать линии тени шире. Проверьте результат на вкладке «Стена».">
      <div className="preset-chips" role="group" aria-label="Вариант усиления">
        {STRENGTH_OPTIONS.map(({ label, ...values }) => {
          const active = s.connect && s.thickness === Math.max(minimumWall, values.thickness) && s.webBoost === values.webBoost && s.bridgeWidth === values.bridgeWidth && s.panelBaseBand === values.panelBaseBand;
          return <button key={label} type="button" aria-pressed={active} className={`preset-chip ${active ? 'active' : ''}`} onClick={() => patch({ ...values, connect: true })}>{label}</button>;
        })}
      </div>
      <Slider label="Толщина стенки" value={s.thickness} display={mm(s.thickness, 1)} min={+(minimumWall.toFixed(1))} max={5} step={0.1} onChange={value => update('thickness', value)} />
      <Slider label="Расширение контуров" value={s.webBoost} display={mm(s.webBoost, 2)} min={0} max={1.8} step={0.05} onChange={value => update('webBoost', value)} hint="Добавляет материал по краям тонких участков рисунка." />
      <Slider label="Усиление нижнего пояса" value={s.panelBaseBand} display={`+${mm(s.panelBaseBand)}`} min={0} max={12} step={1} onChange={value => update('panelBaseBand', value)} hint="Повышает сплошную часть у корпуса, к которой крепятся детали узора." />
      <Toggle label="Соединять висящие детали" description="Перемычки до нижнего пояса или соседней части узора" checked={s.connect} onChange={value => update('connect', value)} />
      {s.connect && <Slider label="Ширина перемычек" value={s.bridgeWidth} display={mm(s.bridgeWidth, 1)} min={0.8} max={4} step={0.1} onChange={value => update('bridgeWidth', value)} />}
      {!s.connect && floating > 0 && <Note tone="warn">Отдельных фрагментов на стенках: {floating}. Без перемычек они не удержатся.</Note>}
    </Group>
    {s.shape === 'rect' && <Group number="04" title="Посадка стенок" icon={<Ruler size={15} />}>
      <Slider label="Зазор в углах" value={s.cornerGap} display={mm(s.cornerGap, 2)} min={0} max={1} step={0.05} onChange={value => update('cornerGap', value)} hint="Зазор компенсирует погрешности печати, но даёт тонкую светлую линию на тени." />
    </Group>}
  </>;
}

/* ---------------------------------- 5. Крепления ---------------------------------- */

export function JointsSection({ ctx }: { ctx: SectionContext }) {
  const { settings: s, update, patch } = ctx;
  const round = s.shape === 'round';
  const joint = jointType(s);
  const pairs = fasteners(s).length;
  const maxCount = Math.max(round ? 2 : 1, maxFastenerCount(s));
  const m = magnetSpec(s);
  const strain = snapStrain(s);
  const activePreset = MAGNET_PRESETS.find(p => Math.abs(p.d - m.d) < 0.05 && Math.abs(p.t - m.t) < 0.05)?.id ?? 'custom';

  const jointHints: Record<typeof joint, string> = {
    snap: 'Двусторонний скос помогает язычку войти в карман и выйти из него. Под язычком есть выемка для освобождения.',
    dovetail: 'Направляющие «ласточкин хвост»: рейка на стенке надвигается в паз корпуса сверху вниз.',
    screw: 'Винтовое крепление: саморезы M2×6 проходят через стенку с утоплением головки в усиленную бобышку корпуса.',
    magnet: 'Скрытые глухие карманы напротив друг друга в корпусе и стенке. Подойдут круглые неодимовые магниты любого размера.',
    bayonet: 'Штифты на корпусе и Г-образные внутренние пазы в цилиндре: наденьте до упора и поверните.',
    none: 'Без механического крепления — стенки приклеиваются к корпусу.',
  };

  return <>
    <Group number="01" title="Стенки → корпус" icon={<Puzzle size={15} />} hint={jointHints[joint]}>
      <Segmented value={s.wallJoint} columns={3} onChange={value => update('wallJoint', value)} options={[
        { value: 'snap', label: 'Защёлки', hint: 'Гибкий язычок с крючком + наружные скобы (для плоских стенок).' },
        { value: 'dovetail', label: 'Направляющие', hint: 'Ласточкин хвост: рейка на стенке входит в паз корпуса сверху вниз.' },
        { value: 'screw', label: 'Саморезы M2', hint: 'Винт M2×6 через стенку в бобышку корпуса.' },
        { value: 'magnet', label: 'Магниты', hint: 'Дисковые магниты в ответных карманах корпуса и стенки.' },
        { value: 'bayonet', label: 'Байонет', disabled: !round, hint: round ? 'Штифты и Г-образные пазы.' : 'Только для круглого светильника' },
        { value: 'none', label: 'На клей', hint: 'Без механического крепления.' },
      ]} />

      <JointDiagram joint={joint} settings={s} />

      {joint === 'snap' && (
        <Note tone={strain > 2 ? 'warn' : 'info'}>
          Перед разборкой обесточьте светильник. Подведите пластиковую лопатку под каждый язычок, отведите его от корпуса и снимите {round ? 'цилиндр' : 'стенку'} вдоль направляющих. Расчётная деформация ≈ {strain.toFixed(1)}%. {strain > 2 ? 'Уменьшите зацеп или увеличьте высоту корпуса.' : 'Проверьте посадку на пробной детали.'}
        </Note>
      )}
      {joint === 'dovetail' && <Note>Стенка надвигается сверху вниз по пазам и надёжно держится по всем сторонам. От сползания вверх фиксируется трением и крышкой.</Note>}
      {joint === 'screw' && <Note>Потребуется {pairs} шт. саморезов M2 длиной 6 мм. Головки утапливаются в стенку, резьба входит в бобышку внутри корпуса.</Note>}

      {joint === 'magnet' && <>
        <div className="preset-block">
          <div className="field-label">Популярные размеры магнитов {activePreset === 'custom' && <span className="inline-badge">свой размер</span>}</div>
          <div className="preset-chips">
            {MAGNET_PRESETS.map(preset => (
              <button
                key={preset.id}
                type="button"
                className={`preset-chip ${activePreset === preset.id ? 'active' : ''}`}
                onClick={() => patch({ magnetDiameter: preset.d, magnetThickness: preset.t })}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
        <div className="calc-grid">
          <label>
            <span>Диаметр, мм</span>
            <input
              type="number"
              className="num-input"
              min={3}
              max={14}
              step={0.5}
              value={s.magnetDiameter}
              onChange={event => {
                const v = parseFloat(event.target.value);
                if (Number.isFinite(v)) update('magnetDiameter', v);
              }}
            />
          </label>
          <label>
            <span>Толщина, мм</span>
            <input
              type="number"
              className="num-input"
              min={0.5}
              max={3.5}
              step={0.1}
              value={s.magnetThickness}
              onChange={event => {
                const v = parseFloat(event.target.value);
                if (Number.isFinite(v)) update('magnetThickness', v);
              }}
            />
          </label>
        </div>
        <Slider label="Диаметр магнита" value={m.d} display={`Ø${Number(m.d.toFixed(1))} мм`} min={3} max={14} step={0.5} onChange={value => update('magnetDiameter', value)} />
        <Slider label="Толщина магнита" value={m.t} display={mm(m.t, 1)} min={0.5} max={3.5} step={0.1} onChange={value => update('magnetThickness', value)} />
        <div className="calc-result compact">
          <b>{pairs * 2} шт. ({formatPairs(pairs)}) · {m.label}</b>
          <span>Карман Ø{m.pocketD.toFixed(1)} × {m.pocketDepth.toFixed(2)} мм · мин. стенка {m.minThickness.toFixed(1)} мм · мин. корпус {Math.max(14, minBoxHeightForMagnet(s))} мм</span>
        </div>
        <Note>В каждую точку идёт пара магнитов (в корпус и в стенку) разными полюсами друг к другу — проверьте притяжение перед вклеиванием. Толщина стенки и высота корпуса автоматически поднимаются, если магнит крупнее.</Note>
      </>}

      {joint !== 'none' && <>
        <Slider label={round ? 'Количество точек' : 'Количество на стенку'} value={s.snapCount} display={`${s.snapCount} шт.`} min={round ? 2 : 1} max={maxCount} step={1} onChange={value => update('snapCount', value)}
          hint={!round && maxCount < 4 ? 'Максимум ограничен шириной стенки, чтобы крепления не накладывались.' : undefined} />
        {(joint === 'snap' || joint === 'bayonet') && <Slider label={joint === 'bayonet' ? 'Выступ штифта' : 'Глубина зацепа'} value={s.snapDepth} display={mm(s.snapDepth, 2)} min={joint === 'bayonet' ? 0.4 : 0.35} max={joint === 'bayonet' ? 1.4 : 1.1} step={0.05} onChange={value => update('snapDepth', value)} hint={joint === 'snap' ? 'При меньшем зацепе язычок легче освободить.' : undefined} />}
        {joint === 'snap' && <Slider label="Свободный ход защёлки" value={s.snapPlay} display={mm(s.snapPlay, 2)} min={0.25} max={0.9} step={0.05} onChange={value => update('snapPlay', value)} hint="Зазор скоб и карманов. Не влияет на посадку крышки или магнитов." />}
        <div className="button-row">
          <button type="button" className="tool-button" onClick={ctx.onFocusJoint}><Eye size={14} /> Приблизить узел</button>
          <button type="button" className="tool-button" onClick={ctx.onShowExploded}><Layers3 size={14} /> В разборе</button>
        </div>
      </>}
    </Group>
    <Group number="02" title="Стенки между собой" icon={<Puzzle size={15} />} hint="Соединяет соседние стенки на углах между собой для жёсткого короба без щелей.">
      {round ? (
        <Note>Для круглого светильника стенка печатается одним сплошным цилиндром — угловые стыки не нужны.</Note>
      ) : <>
        <Segmented label="Угловое соединение" value={s.wallCornerJoint} columns={3} onChange={value => update('wallCornerJoint', value)} options={[
          { value: 'none', label: 'Без стыка' },
          { value: 'finger', label: 'Шип-паз', hint: 'Зубцы на углах соседних стенок стыкуются друг с другом.' },
          { value: 'dovetail', label: 'Клип-паз', hint: 'Угловые зубцы со скосом для плотной вертикальной сборки.' },
          { value: 'clip', label: 'Клипсы ×4', hint: '4 отдельные печатные угловые клипсы на стык снаружи.' },
          { value: 'screw', label: 'Уголки M2', hint: '4 внутренних уголка + отверстия M2 в углах стенок.' },
        ]} />
        {s.wallCornerJoint !== 'none' && <>
          <Slider label="Высота зоны стыка" value={s.cornerJointHeight} display={mm(s.cornerJointHeight)} min={14} max={Math.max(14, Math.min(60, s.panelHeight - 2))} step={1} onChange={value => update('cornerJointHeight', value)} />
          {(s.wallCornerJoint === 'finger' || s.wallCornerJoint === 'dovetail') && (
            <Slider label="Количество пар зубцов" value={s.cornerTabCount} display={`${s.cornerTabCount} пар`} min={2} max={6} step={1} onChange={value => update('cornerTabCount', value)} />
          )}
          <Note>
            {s.wallCornerJoint === 'clip'
              ? 'В архив добавляется файл 11-uglovaya-klipsa.stl (напечатайте 4 шт.). Клипсы надеваются на углы стенок снаружи.'
              : s.wallCornerJoint === 'screw'
                ? 'В архив добавляется файл 11-uglovoy-ugolok.stl (напечатайте 4 шт.) и отверстия M2 в стенках.'
                : 'Зубцы формируются автоматически на торцах соседних стенок; проверьте посадку на вкладке «Развёртка» и в 3D.'}
          </Note>
        </>}
      </>}
    </Group>
    <Group number="03" title="Крышка и стойка" icon={<Layers3 size={15} />} hint="Усиленная фиксация крышки в корпусе и жёсткая опора для стойки светодиода.">
      <Segmented label="Крышка → корпус" value={s.lidFit} columns={3} onChange={value => update('lidFit', value)} options={[
        { value: 'snap', label: 'Защёлки', hint: 'Упругие зубцы на бортике крышки + пазы на внутренней стенке корпуса.' },
        { value: 'screw', label: 'Винты M2', hint: 'Внутренние угловые бобышки в корпусе и отверстия в крышке.' },
        { value: 'magnet', label: 'Магниты', hint: 'Ответные карманы в бобышках корпуса и бортике крышки.' },
        { value: 'bayonet', label: 'Байонет', disabled: !round, hint: round ? 'Штифты и Г-образные пазы на бортике.' : 'Только для круглого светильника.' },
        { value: 'rim', label: 'Бортик', hint: 'Классический бортик-вкладыш на трении.' },
        { value: 'glue', label: 'На клей', hint: 'Плоская крышка без бортика.' },
      ]} />
      {s.lidFit !== 'rim' && s.lidFit !== 'glue' && (
        <Slider label="Количество фиксаторов крышки" value={s.lidLockCount} display={`${s.lidLockCount} шт.`} min={2} max={8} step={2} onChange={value => update('lidLockCount', value)} />
      )}
      {s.lidFit === 'snap' && (
        <Slider label="Глубина защёлки крышки" value={s.lidSnapDepth} display={mm(s.lidSnapDepth, 2)} min={0.4} max={1.1} step={0.05} onChange={value => update('lidSnapDepth', value)} />
      )}
      <Segmented label="Опора стойки в корпусе" value={s.standAnchor} columns={2} onChange={value => update('standAnchor', value)} options={[
        { value: 'floorSocket', label: 'Стакан на дне', hint: 'Стойка доходит до опорного стакана на дне корпуса с пазом под провода.' },
        { value: 'ribs', label: 'Втулка + рёбра', hint: 'Стакан на дне + 4 ребра жёсткости к стенкам корпуса.' },
        { value: 'floorScrew', label: 'Фланец M2 на дне', hint: 'Нижний фланец стойки прикручивается к дну двумя саморезами M2.' },
        { value: 'none', label: 'Только в крышке', hint: 'Классический вариант без нижней опоры.' },
      ]} />
      <Segmented label="Стойка → крышка" value={s.standFit} onChange={value => update('standFit', value)} options={[
        { value: 'press', label: 'Фланец, плотно' }, { value: 'glue', label: 'На клей' },
      ]} />
      <Note>
        {s.standAnchor === 'none'
          ? 'Стойка держится только в крышке. Для высоких стоек рекомендуется «Стакан на дне» или «Втулка + рёбра».'
          : 'Стойка опирается на корпус снизу и фиксируется в крышке сверху — конструкция не болтается.'}
      </Note>
    </Group>
    <Group number="04" title="Точность посадки" icon={<Ruler size={15} />}>
      <Slider label="Зазор посадки" value={s.clearance} display={mm(s.clearance, 2)} min={0.05} max={0.6} step={0.05} onChange={value => update('clearance', value)} hint="Применяется ко всем соединениям. Туго — увеличьте, болтается — уменьшите. Обычно 0,15–0,25 мм." />
    </Group>
    <Group number="05" title="Маркировка для сборки" icon={<Hash size={15} />} hint="Неглубокие вырезы-цифры на корпусе и ответных стенках, чтобы не перепутать стороны при сборке.">
      <Toggle
        label="Цифры на корпусе и стенках"
        description={round ? 'Метка «1» в верхней части для ровной установки' : 'Цифры 1–4 на сторонах корпуса и стенок'}
        checked={s.assemblyMarks}
        onChange={value => update('assemblyMarks', value)}
        icon={<Hash size={14} />}
      />
      {s.assemblyMarks && (() => {
        const placed = assemblyMarks(s).length;
        const expected = round ? 1 : 4;
        const actualPanel = safeMarkDepth(s, 'panel');
        const capped = actualPanel < s.assemblyMarkDepth - 0.01;
        return <>
          <Segmented label="Сторона цифр на стенке" value={s.assemblyMarkSide} onChange={value => update('assemblyMarkSide', value)} options={[
            { value: 'inner', label: 'Изнутри', hint: 'Скрыты после сборки, на плоских стенках печатаются вверх.' },
            { value: 'outer', label: 'Снаружи', hint: 'Видны на внешней стороне нижнего пояса.' },
          ]} />
          <Slider
            label="Глубина цифр"
            value={s.assemblyMarkDepth}
            display={mm(s.assemblyMarkDepth, 1)}
            min={0.3}
            max={1.0}
            step={0.1}
            onChange={value => update('assemblyMarkDepth', value)}
            hint={capped ? `На тонкой стенке автоматически ограничена до ${actualPanel.toFixed(2)} мм.` : 'Вырезы глухие — свет не пропускают и на тень не влияют.'}
          />
          <Note>{round
            ? 'Совместите цифру «1» на цилиндре и на верхней части корпуса.'
            : '1 — верхняя, 2 — правая, 3 — нижняя, 4 — левая. На корпусе цифры вырезаны снаружи (под поясом стенки).'}</Note>
          {placed < expected && (
            <Note tone="warn">Поместилось цифр: {placed} из {expected}. На остальных сторонах крепления заняли всё место — уменьшите их число или увеличьте корпус.</Note>
          )}
        </>;
      })()}
    </Group>
    <Group number="06" title="Монтаж и питание" icon={<KeyRound size={15} />}>
      <Toggle label="Отверстия для подвеса" description="Два паза-«замочные скважины» в дне под саморезы" checked={s.keyholes} onChange={value => update('keyholes', value)} icon={<KeyRound size={14} />} />
      <Toggle label="Вырез для провода" description="Выход кабеля внизу корпуса и стенки" checked={s.cableNotch} onChange={value => update('cableNotch', value)} icon={<Cable size={14} />} />
      {s.cableNotch && <Slider label="Ширина выреза" value={s.cableWidth} display={mm(s.cableWidth, 1)} min={3} max={12} step={0.5} onChange={value => update('cableWidth', value)} />}
    </Group>

    <Group number="07" title="Отсек для батареек" icon={<Zap size={15} />} hint="Печатается отдельной деталью и крепится внутри корпуса. Пружинные контакты и выключатель подбираются отдельно.">
      <Segmented label="Тип питания" value={s.batteryType} onChange={value => update('batteryType', value)} columns={3} options={[
        { value: 'none', label: 'Нет' },
        { value: 'aa2', label: '2 × AA' },
        { value: 'aaa2', label: '2 × AAA' },
        { value: 'aa3', label: '3 × AA' },
        { value: '18650', label: '18650' },
      ]} />
      {s.batteryType !== 'none' && <>
        <Segmented label="Крепление отсека" value={s.batteryMount} columns={2} onChange={value => update('batteryMount', value)} options={[
          { value: 'screw', label: 'Саморезы M2' },
          { value: 'clip', label: 'Зажимы' },
          { value: 'slot', label: 'Направляющие' },
          { value: 'glue', label: 'На клей' },
        ]} />
        {(() => {
          const info = batterySpec(s);
          if (!info) return null;
          return <p className={`size-caption ${info.ok ? '' : 'error-text'}`}>{info.message}</p>;
        })()}
        <Note>Отсек рассчитан на батарейки и крепление ко дну. Пружинные контакты, держатель 18650 и выключатель в модель не входят — подберите их отдельно.</Note>
      </>}
    </Group>
    <button className="wide-button" onClick={ctx.onShowExploded}><Eye size={15} /> Показать детали в разборе</button>
  </>;
}

/* ---------------------------------- 6. Свет ---------------------------------- */

function resistorFor(supply: number, forward: number, currentMa: number) {
  const current = currentMa / 1000;
  const raw = (supply - forward) / current;
  if (raw <= 0) return null;
  const series = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
  let decade = 1;
  while (raw > 82 * decade) decade *= 10;
  while (raw < 10 * decade && decade > 1) decade /= 10;
  const value = series.map(v => v * decade).find(v => v >= raw) ?? 100 * decade;
  return { value, power: current * current * value * 1000 };
}

export function LightSection({ ctx }: { ctx: SectionContext }) {
  const { light, setLight, settings: s, update } = ctx;
  const [supply, setSupply] = useState('5');
  const [forward, setForward] = useState('3');
  const [current, setCurrent] = useState(15);
  const resistor = useMemo(() => resistorFor(Number(supply), Number(forward), current), [supply, forward, current]);
  const ledType = LED_TYPES.find(type => type.id === light.ledType) ?? LED_TYPES[0];
  return <>
    <Group number="01" title="Цвет света" icon={<Palette size={15} />}>
      <Swatches label="Цветовая температура" value={light.color} custom={false}
        colors={TEMPERATURE_PRESETS.map(p => ({ color: p.color, label: p.label, sub: p.kelvin }))} onChange={color => setLight({ color })} />
      <Swatches label="RGB-цвета и свой цвет" value={light.color} colors={COLOR_PRESETS.map(color => ({ color }))} onChange={color => setLight({ color })}
        customActive={![...TEMPERATURE_PRESETS.map(p => p.color), ...COLOR_PRESETS].some(color => color.toLowerCase() === light.color.toLowerCase())} />
    </Group>
    <Group number="02" title="Яркость и эффекты" icon={<Sun size={15} />}>
      <Slider label="Яркость" value={light.brightness} display={`${light.brightness}%`} min={10} max={200} step={5} onChange={value => setLight({ brightness: value })} />
      <Slider label="Свет в комнате" value={light.ambient} display={light.ambient === 0 ? 'темнота' : `${light.ambient}%`} min={0} max={60} step={1} onChange={value => setLight({ ambient: value })} hint="Чем темнее комната, тем контрастнее тень." />
      <Segmented label="Эффект" value={light.effect} onChange={effect => setLight({ effect })} columns={4} options={[
        { value: 'steady', label: 'Ровный', icon: <Lightbulb size={14} /> },
        { value: 'candle', label: 'Свеча', icon: <Flame size={14} /> },
        { value: 'pulse', label: 'Дыхание', icon: <Activity size={14} /> },
        { value: 'rainbow', label: 'Радуга', icon: <Rainbow size={14} /> },
      ]} />
    </Group>
    <Group number="03" title="Светодиод" icon={<Zap size={15} />} hint="Чем меньше светящаяся точка, тем резче тень. Полутень растёт с удалением от светильника.">
      <Segmented value={light.ledType} columns={3} onChange={id => {
        const type = LED_TYPES.find(entry => entry.id === id)!;
        setLight({ ledType: id, ledSize: id === 'custom' ? light.ledSize : type.size });
      }} options={LED_TYPES.map(type => ({ value: type.id, label: type.label, hint: type.note }))} />
      <p className="size-caption">{ledType.note}</p>
      {light.ledType === 'custom' && <Slider label="Размер светящейся точки" value={light.ledSize} display={mm(light.ledSize, 1)} min={0.2} max={12} step={0.1} onChange={value => setLight({ ledSize: value })} />}
      <Slider label="Высота светодиода над стеной" value={s.lightHeight} display={mm(s.lightHeight)} min={minimumLightHeight(s)} max={s.largeShadow ? 360 : 150} step={1} onChange={value => update('lightHeight', value)} hint="Меняет геометрию стенок: выше светодиод — тень больше и мягче на краях." />
    </Group>
    <MountControls settings={s} update={update} patch={ctx.patch} design={ctx.design} busy={ctx.busy} exporting={ctx.exporting}
      onShowExploded={ctx.onShowExploded} onDownloadPart={ctx.onDownloadPart} onDownloadMountKit={ctx.onDownloadMountKit} />
    <Group number="05" title="Провода и посадка" icon={<Cable size={15} />} hint="Канал проходит сквозь стойку и крепление. Вырез в корпусе задаётся отдельно под толщину кабеля питания.">
      <Segmented label="Путь проводов" value={s.wireRoute} columns={2} onChange={value => update('wireRoute', value)} options={[
        { value: 'axial', label: 'В канале стойки', hint: 'Провода идут внутри центрального канала Ø0,8–4 мм.' },
        { value: 'clips', label: 'На клипсах', hint: 'Пара проводов идёт снаружи стойки, удерживается кольцевыми клипсами.' },
        { value: 'wall', label: 'Скрыто в корпусе', hint: 'Кабель идёт по внутреннему периметру дна к стойке.' },
        { value: 'side', label: 'Вдоль держателя', hint: 'Внутри стойки, затем наружу вдоль боковой грани к LED.' },
      ]} />
      <Segmented label="Сторона выхода кабеля" value={s.wireExit} columns={3} onChange={value => update('wireExit', value)} options={[
        { value: 'bottom', label: 'Снизу' }, { value: 'left', label: 'Слева' }, { value: 'right', label: 'Справа' },
      ]} />
      <div className="wire-route-card"><Cable size={16} /><span>{s.wireRoute === 'axial' ? `Скрытый канал Ø${s.wireHole.toFixed(1)} мм через стойку` : s.wireRoute === 'clips' ? `Внешняя пара проводов на клипсах · выход ${s.wireExit === 'bottom' ? 'снизу' : s.wireExit === 'left' ? 'слева' : 'справа'}` : s.wireRoute === 'wall' ? `Скрытый путь по внутреннему периметру корпуса · выход ${s.wireExit === 'bottom' ? 'снизу' : s.wireExit === 'left' ? 'слева' : 'справа'}` : `Канал Ø${s.wireHole.toFixed(1)} мм с боковым ответвлением к LED`}</span></div>
      <button type="button" className={`tool-button wire-sim-button ${ctx.showWiring ? 'active' : ''}`} onClick={ctx.onShowWiring}><Eye size={14} /> {ctx.showWiring ? 'Скрыть проводку из световой симуляции' : 'Проводка вместе с симуляцией света'}</button>
      <p className="size-caption">Красный — «+», синий — «−». Маршрут проводов появится поверх симуляции света на стене; в 3D-модели его можно вращать и рассматривать.</p>
      <Slider label="Диаметр отверстия для проводов" value={s.wireHole} display={`Ø${s.wireHole.toFixed(1)} мм`} min={0.8} max={4} step={0.1} onChange={value => update('wireHole', value)} hint="Ø2,4 мм — два тонких провода. При Ø4 мм остаётся стенка 1 мм." />
      <div className="preset-chips" role="group" aria-label="Диаметр канала">
        {[1.2, 2.4, 3, 4].map(size => <button key={size} type="button" className={`preset-chip ${s.wireHole === size ? 'active' : ''}`} onClick={() => update('wireHole', size)}>Ø{size} мм</button>)}
      </div>
      <Segmented label="Опора стойки в корпусе" value={s.standAnchor} columns={2} onChange={value => update('standAnchor', value)} options={[
        { value: 'floorSocket', label: 'Стакан на дне' },
        { value: 'ribs', label: 'Втулка + рёбра' },
        { value: 'floorScrew', label: 'Фланец M2 на дне' },
        { value: 'none', label: 'Только в крышке' },
      ]} />
      <Segmented label="Стойка → крышка" value={s.standFit} onChange={value => update('standFit', value)} options={[
        { value: 'press', label: 'Фланец, плотно' }, { value: 'glue', label: 'На клей' },
      ]} />
      <Toggle label="Вырез для кабеля питания" description={`Вырез на выбранной стороне: ${s.wireExit === 'bottom' ? 'снизу' : s.wireExit === 'left' ? 'слева' : 'справа'}`} checked={s.cableNotch} onChange={value => update('cableNotch', value)} icon={<Cable size={14} />} />
      {s.cableNotch && <Slider label="Ширина выреза кабеля" value={s.cableWidth} display={mm(s.cableWidth, 1)} min={3} max={12} step={0.5} onChange={value => update('cableWidth', value)} hint={`В STL: ${(s.cableWidth + s.clearance * 2).toFixed(1)} мм с учётом зазора.`} />}
    </Group>
    <StripCircuitPanel settings={s} update={update} />
    <Group number="07" title="Стена" icon={<Palette size={15} />}>
      <Swatches value={light.wallColor} colors={WALL_PRESETS.map(p => ({ color: p.color, label: p.label }))} onChange={wallColor => setLight({ wallColor })} />
    </Group>
    <Group number="08" title="Резистор для светодиода" icon={<Zap size={15} />}>
      <div className="calc-grid">
        <label><span>Питание</span><select value={supply} onChange={event => setSupply(event.target.value)}>
          <option value="5">USB 5 В</option><option value="4.5">3 × AA 4,5 В</option><option value="4.2">18650 до 4,2 В</option><option value="3">2 × AA 3 В</option>
        </select></label>
        <label><span>Светодиод</span><select value={forward} onChange={event => setForward(event.target.value)}>
          <option value="3">Белый, синий, зелёный</option><option value="2">Красный, жёлтый</option>
        </select></label>
      </div>
      <Slider label="Ток" value={current} display={`${current} мА`} min={5} max={25} step={1} onChange={setCurrent} />
      <div className="calc-result">{resistor
        ? <><b>{resistor.value >= 1000 ? `${resistor.value / 1000} кОм` : `${resistor.value} Ом`}</b><span>мощность {resistor.power.toFixed(0)} мВт · ближайший номинал E12 вверх</span></>
        : <><b>Без резистора</b><span>Напряжения хватает только на сам светодиод — нужен источник выше.</span></>}</div>
    </Group>
  </>;
}

/* ---------------------------------- 7. Печать ---------------------------------- */

export function PrintSection({ ctx }: { ctx: SectionContext }) {
  const { design, settings } = ctx;
  const parts = useMemo(() => (design ? listParts(design) : []), [design]);
  return <>
    <Group number="01" title="Детали для печати" icon={<Printer size={15} />}>
      {!design && <p className="section-hint">Модель ещё не готова.</p>}
      <ul className="part-list">
        {parts.map(part => (
          <li key={part.id}>
            <div>
              <b>{part.name}</b>
              <span>{part.size.map(v => v.toFixed(0)).join(' × ')} мм · {part.note}</span>
            </div>
            <button onClick={() => ctx.onDownloadPart(part)} disabled={ctx.busy} aria-label={`Скачать ${part.name}`} title="Скачать STL"><ArrowDownToLine size={15} /></button>
          </li>
        ))}
      </ul>
      <button className="wide-button primary" onClick={ctx.onDownloadAll} disabled={!design || ctx.busy || ctx.exporting}>
        <ArrowDownToLine size={15} /> {ctx.exporting ? 'Собираем архив…' : 'Скачать всё (ZIP + инструкция)'}
      </button>
    </Group>
    <Group number="02" title="Настройки печати" icon={<Layers3 size={15} />}>
      <ul className="tip-list">
        <li>Тёмный непрозрачный PLA или PETG — светлый пластик просвечивает.</li>
        <li>Сопло 0,4 мм, слой 0,2 мм, заполнение 100% для стенок.</li>
        <li>Развертка деталей задана заранее. Проверьте нависающие элементы и совместимость с вашим слайсером.</li>
        <li>Сначала напечатайте корпус и одну стенку — проверьте посадку креплений.</li>
      </ul>
    </Group>
    <Group number="03" title="Сборка" icon={<Puzzle size={15} />}>
      <ol className="steps-list">{assemblySteps(settings).map(step => <li key={step}>{step}</li>)}</ol>
    </Group>
  </>;
}

/* ---------------------------------- 6. Крышка и литография ---------------------------------- */

export function LidSection({ ctx, lithoReady, grayPreview }: { ctx: SectionContext; lithoReady: boolean; grayPreview: string }) {
  const { settings: s, update, patch } = ctx;
  const maxShift = Math.round((s.shape === 'round' ? s.diameter / 2 : Math.max(s.baseWidth, s.baseLength) / 2) - 8);
  const range = lithoRange(s);
  const strip = stripLayout(s);
  const minGap = s.lithoLight === 'strip' && s.lidFit !== 'glue' ? 3.5 : 2;
  const maxGap = s.lithoLight === 'strip'
    ? Math.max(minGap + 0.5, Math.floor(s.baseHeight - 2.4 - s.lithoStripWidth))
    : Math.max(4, Math.floor(s.baseHeight - 8));
  const ledBatteryClash = s.lithophane && s.lithoLight === 'led' && s.batteryType !== 'none';
  const stripBatteryNote = s.lithophane && s.lithoLight === 'strip' && s.batteryType !== 'none';
  return <>
    <Group number="01" title="Крышка-литография" icon={<Layers3 size={15} />}
      hint={s.lithoSide === 'inner'
        ? 'Лицевая сторона гладкая, рельеф спрятан внутри. Крышка садится на корпус на прежнем уровне.'
        : 'Объёмный рельеф расположен снаружи (на лицевой стороне), а внутренняя сторона плоская.'}>
      <Toggle label="Сделать изображение литографией" description="Заменяет обычную крышку корпуса" checked={s.lithophane} onChange={value => update('lithophane', value)} icon={<ImageIcon size={14} />} />
      {s.lithophane && <>
        <Segmented label="Сторона рельефа" value={s.lithoSide} onChange={value => update('lithoSide', value)} options={[
          { value: 'inner', label: 'Внутри (гладкая)', hint: 'Снаружи ровная пластина, рельеф внутри корпуса — печатается плашмя без поддержек.' },
          { value: 'outer', label: 'Снаружи (рельеф)', hint: 'Объёмный рисунок виден снаружи даже при выключенном свете.' },
        ]} />
        {s.lithoSide === 'outer' && s.lidFit !== 'glue' && (
          <Note>При рельефе снаружи и бортике снизу в слайсере лучше поставить крышку вертикально на ребро или переключить посадку крышки на «На клей» (плоское дно на стол).</Note>
        )}
        <div className={`litho-thumb ${s.shape}`}>
          {grayPreview ? <img src={grayPreview} alt="Предпросмотр литографии" /> : <span>Нет изображения</span>}
        </div>
        <p className="size-caption">{lithoReady ? `Реальная толщина пластины: ${range.minT.toFixed(2)}–${range.maxT.toFixed(2)} мм (вокруг стойки усиление).` : 'Загрузите изображение во вкладке «Изображение».'}</p>
        <div className="preset-block">
          <div className="field-label">Быстрые настройки</div>
          <div className="preset-chips" role="group" aria-label="Пресеты литографии">
            <button type="button" className="preset-chip" onClick={() => patch({ lithoMin: 0.65, lithoDepth: 2.8, lithoContrast: 1.1, lithoGamma: 0.9, lithoBlur: 0.8, lithoDetail: 35, lithoAutoLevels: true })}>Фото</button>
            <button type="button" className="preset-chip" onClick={() => patch({ lithoMin: 0.6, lithoDepth: 3.2, lithoContrast: 1.3, lithoGamma: 1.05, lithoBlur: 0.5, lithoDetail: 65, lithoAutoLevels: true })}>Рисунок</button>
            <button type="button" className="preset-chip" onClick={() => patch({ lithoMin: 0.8, lithoDepth: 2.6, lithoContrast: 0.9, lithoGamma: 0.85, lithoBlur: 1.5, lithoDetail: 15, lithoAutoLevels: true })}>Мягкий портрет</button>
          </div>
        </div>
        <Toggle label="Автоуровни" description="Раскрывает тёмные и светлые оттенки без обрезки пиков" checked={s.lithoAutoLevels} onChange={value => update('lithoAutoLevels', value)} />
        <Slider label="Детализация" value={s.lithoDetail} display={`${s.lithoDetail}%`} min={0} max={100} step={5} onChange={value => update('lithoDetail', value)} hint="Локальный контраст: выразительнее глаза, шерсть и мелкие детали." />
        <Slider label="Мин. толщина (светлое)" value={s.lithoMin} display={mm(s.lithoMin, 2)} min={0.4} max={1.4} step={0.05} onChange={value => update('lithoMin', value)} hint="Тоньше — ярче свечение. Начните с 0,6–0,8 мм и проверьте свой пластик на пробной печати." />
        <Slider label="Макс. толщина (тёмное)" value={s.lithoDepth} display={mm(s.lithoDepth, 2)} min={+(s.lithoMin + 0.6).toFixed(2)} max={4.0} step={0.05} onChange={value => update('lithoDepth', value)} hint="Больше — глубже тени и контрастнее рисунок." />
        <Slider label="Контраст рельефа" value={s.lithoContrast} display={s.lithoContrast.toFixed(1)} min={0.3} max={2} step={0.1} onChange={value => update('lithoContrast', value)} />
        <Slider label="Полутона литографии" value={s.lithoGamma} display={s.lithoGamma.toFixed(2)} min={0.65} max={1.65} step={0.05} onChange={value => update('lithoGamma', value)} hint="Уменьшите, если на фотографии теряются детали в средних тонах." />
        <Slider label="Сглаживание рельефа" value={s.lithoBlur} display={s.lithoBlur === 0 ? 'выкл.' : s.lithoBlur.toFixed(1)} min={0} max={5} step={0.5} onChange={value => update('lithoBlur', value)} hint="Смягчает резкие перепады высот отдельно от тени на стене." />
        <Slider label="Рамка по краю" value={s.lithoBorder} display={s.lithoBorder === 0 ? 'нет' : mm(s.lithoBorder, 1)} min={0} max={8} step={0.5} onChange={value => update('lithoBorder', value)} hint="Усиленная окантовка по периметру крышки." />
        <Toggle label="Инвертировать (негатив)" description="Поменять светлые и тёмные участки на крышке" checked={s.lithoInvert} onChange={value => update('lithoInvert', value)} icon={<ArrowLeftRight size={14} />} />
        <Toggle label="Плотная сетка рельефа" description="Более гладкая поверхность в STL" checked={s.lithoSmooth} onChange={value => update('lithoSmooth', value)} />
        <Toggle label="Цветная литография" description="Три отдельно печатаемых CMY-фильтра под крышкой" checked={s.lithoColor} onChange={value => update('lithoColor', value)} icon={<Palette size={14} />} />
        {s.lithoColor && <>
          <div className="color-layer-strip">
            {COLOR_CHANNELS.map(channel => <span key={channel.id} style={{ background: channel.hex }} title={channel.fil}><b>{channel.short}</b></span>)}
          </div>
          <p className="size-caption">Крышка остаётся белой/прозрачной и отвечает за яркость. Цвет создают три фильтра: голубой, пурпурный и жёлтый. Слои складываются под крышкой в порядке Y → M → C и совмещаются по контуру и отверстию стойки.</p>
          <Slider label="Насыщенность цвета" value={s.lithoColorSaturation} display={s.lithoColorSaturation.toFixed(2)} min={0.4} max={2} step={0.05} onChange={value => update('lithoColorSaturation', value)} hint="Больше — плотнее цветные чернила и контрастнее оттенки; меньше — пастельные тона." />
          <Slider label="Толщина цветного слоя" value={s.lithoLayerT} display={mm(s.lithoLayerT, 2)} min={0.35} max={1.2} step={0.05} onChange={value => update('lithoLayerT', value)} hint="Толще — насыщеннее цвет, но дольше печать. Оптимально 0,6–0,8 мм при слое 0.12 мм." />
          <Note>Печатайте фильтры прозрачными цветными прутками, 100% заполнение, без ironing. Белый непрозрачный пластик для них не подойдёт. В превью «Литография» цвет рассчитывается по закону Бугера—Ламберта с учётом толщины каждого фильтра.</Note>
        </>}
      </>}
    </Group>
    {s.lithophane && <>
      <Group number="02" title="Размер и положение изображения" icon={<Move size={15} />} hint="Настройка картинки на крышке. Отверстие по центру — под стойку светодиода.">
        <Segmented label="Как вписать" value={s.lithoFit} columns={3} onChange={value => update('lithoFit', value)} options={[
          { value: 'contain', label: 'Целиком', hint: 'Вся картинка помещается, поля остаются светлыми.' },
          { value: 'cover', label: 'Заполнить', hint: 'Крышка закрыта полностью, края картинки обрезаются.' },
          { value: 'stretch', label: 'Растянуть', hint: 'Подгонка под размер крышки с искажением пропорций.' },
        ]} />
        <Slider label="Размер" value={s.lithoScale} display={`${s.lithoScale}%`} min={20} max={250} step={5} onChange={value => update('lithoScale', value)} />
        <Slider label="Сдвиг по горизонтали" value={s.lithoShiftX} display={mm(s.lithoShiftX)} min={-maxShift} max={maxShift} step={1} onChange={value => update('lithoShiftX', value)} />
        <Slider label="Сдвиг по вертикали" value={s.lithoShiftY} display={mm(s.lithoShiftY)} min={-maxShift} max={maxShift} step={1} onChange={value => update('lithoShiftY', value)} />
        <Slider label="Поворот" value={s.lithoRotation} display={`${s.lithoRotation}°`} min={-180} max={180} step={5} onChange={value => update('lithoRotation', value)} />
        <button className="reset-settings" onClick={() => patch({ lithoFit: 'contain', lithoScale: 100, lithoShiftX: 0, lithoShiftY: 0, lithoRotation: 0 })}><RotateCcw size={14} /> По центру, 100%</button>
      </Group>
      <Group number="03" title="Подсветка крышки" icon={<Lightbulb size={15} />}
        hint={s.lithoLight === 'strip'
          ? 'Самоклеящаяся лента клеится по внутреннему контуру стенок коробки диодами внутрь — отдельная пластина не нужна, свет мягко рассеивается по всей крышке.'
          : 'Отдельная пластина на дне корпуса с гнёздами под светодиоды 5 мм, направленные вверх на крышку.'}>
        <Segmented label="Источник света" value={s.lithoLight} onChange={value => update('lithoLight', value)} options={[
          { value: 'strip', label: 'Лента по контуру' }, { value: 'led', label: 'Светодиоды' },
        ]} />
        {s.lithoLight === 'strip' ? <>
          <div className="calc-result compact">
            <b>Длина ленты: ~{Math.ceil(strip.length / 10)} см ({Math.round(strip.length)} мм)</b>
            <span>{s.lithoStripDensity === 'cob' ? 'Сплошная COB-лента' : `≈ ${strip.ledCount} диодов (${s.lithoStripDensity} шт./м)`} · ширина {strip.width} мм</span>
          </div>
          <div className="preset-block">
            <div className="field-label">Ширина ленты</div>
            <div className="preset-chips">
              {[5, 8, 10, 12].map(w => (
                <button key={w} type="button" className={`preset-chip ${s.lithoStripWidth === w ? 'active' : ''}`} onClick={() => update('lithoStripWidth', w)}>{w} мм</button>
              ))}
            </div>
          </div>
          <Segmented label="Плотность диодов" value={s.lithoStripDensity} columns={3} onChange={value => update('lithoStripDensity', value)} options={[
            { value: '60', label: '60 / м' },
            { value: '120', label: '120 / м' },
            { value: 'cob', label: 'COB' },
          ]} />
          <Slider label="Отступ от крышки" value={s.lithoGap} display={mm(s.lithoGap, 1)} min={minGap} max={maxGap} step={0.5} onChange={value => update('lithoGap', value)} hint="Расстояние от крышки до верхнего края ленты. Больше — ровнее свечение по краям." />
          <Toggle label="Направляющий буртик в корпусе" description={strip.bottom >= 3.8 ? 'Полочка 1,2 мм по контуру — ровно клеить ленту' : 'Лента упирается прямо в дно корпуса'} checked={s.lithoStripLedge} onChange={value => update('lithoStripLedge', value)} />
          {!strip.fits && <Note tone="warn">Лента {strip.width} мм не помещается по высоте (свободно {strip.availableH.toFixed(1)} мм). Увеличьте высоту корпуса минимум до {strip.minBaseHeight} мм в разделе «Форма» или возьмите более узкую ленту.</Note>}
          {strip.bossProtrusion > 0 && <Note tone="warn">Внутри корпуса выступают бобышки выбранного крепления (~{strip.bossProtrusion.toFixed(1)} мм). В этих точках ленту придётся слегка обогнуть — либо используйте защёлки/направляющие.</Note>}
          {stripBatteryNote && <Note>Лента по контуру оставляет дно свободным, но высокий отсек батареек может частично затенять середину литографии.</Note>}
          <button type="button" className="tool-button" onClick={ctx.onShowExploded}><Eye size={14} /> Посмотреть ленту в 3D</button>
        </> : <>
          <Slider label="Количество светодиодов" value={s.lithoLightCount} display={`${s.lithoLightCount} шт.`} min={2} max={8} step={1} onChange={value => update('lithoLightCount', value)} />
          <Slider label="Расстояние до крышки" value={s.lithoGap} display={mm(s.lithoGap, 1)} min={2} max={maxGap} step={0.5} onChange={value => update('lithoGap', value)} hint="Чем дальше диоды от крышки, тем равномернее подсветка." />
          <Note>Светодиоды 5 мм распределены вокруг центральной стойки. Подберите число и расстояние по предпросмотру «Литография».</Note>
          {ledBatteryClash && <Note tone="warn">Отсек для батареек занимает дно корпуса — держатель светодиодов лежит там же. Выберите «Лента по контуру» или уберите отсек.</Note>}
        </>}
        <Slider label="Рассеивание света" value={s.lithoDiffusion} display={`${s.lithoDiffusion}%`} min={0} max={100} step={5} onChange={value => update('lithoDiffusion', value)} hint="Только предпросмотр: сравните прямой свет и более мягкое свечение. STL не меняется." />
      </Group>
    </>}
    <Group number={s.lithophane ? '04' : '02'} title="Посадка крышки" icon={<Puzzle size={15} />}>
      <Segmented label="Крышка → корпус" value={s.lidFit} onChange={value => update('lidFit', value)} options={[
        { value: 'rim', label: 'Бортик-вкладыш' }, { value: 'glue', label: 'На клей' },
      ]} />
      <Segmented label="Стойка → крышка" value={s.standFit} onChange={value => update('standFit', value)} options={[
        { value: 'press', label: 'Фланец, плотно' }, { value: 'glue', label: 'На клей' },
      ]} />
    </Group>
  </>;
}
