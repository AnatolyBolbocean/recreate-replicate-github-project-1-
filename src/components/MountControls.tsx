"use client";

import { ArrowDownToLine, Box, Eye, Layers3, RotateCw, Wrench } from 'lucide-react';
import {
  LIGHT_MOUNTS, MOUNT_JOINTS, cylinderDimensions, minCylinderDiameter, mountHeight, mountLabel, mountSocketDepth, mountThreadSpec,
} from '../lib/lampTypes';
import type { Settings } from '../types';
import { listParts, type PrintPart } from '../lib/stlExport';
import type { LampDesign } from '../lib/wallGenerator';
import { Group, Note, Segmented, Slider } from './ui';

interface Props {
  settings: Settings;
  update: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  patch: (values: Partial<Settings>) => void;
  design: LampDesign | null;
  busy: boolean;
  exporting: boolean;
  onShowExploded: () => void;
  onDownloadPart: (part: PrintPart) => void;
  onDownloadMountKit: () => void;
}

function CylinderDiagram() {
  return <svg className="cylinder-diagram" viewBox="0 0 320 150" role="img" aria-label="Цилиндр: верхняя крышка, рассеиватель и нижняя крышка — три отдельные детали">
    <defs>
      <linearGradient id="cap-fill" x1="0" x2="1"><stop stopColor="#726047"/><stop offset=".5" stopColor="#d1b384"/><stop offset="1" stopColor="#756246"/></linearGradient>
      <linearGradient id="diffuser-fill" x1="0" x2="1"><stop stopColor="#e7d9b4" stopOpacity=".2"/><stop offset=".5" stopColor="#fff3cd" stopOpacity=".6"/><stop offset="1" stopColor="#e7d9b4" stopOpacity=".2"/></linearGradient>
    </defs>
    <path d="M160 5V145" stroke="#a58c61" strokeWidth="1" strokeDasharray="3 4" opacity=".6"/>
    <ellipse cx="160" cy="23" rx="45" ry="10" fill="#d7bd8e" stroke="#ead2a6"/>
    <path d="M115 23V35C115 48 205 48 205 35V23" fill="url(#cap-fill)" stroke="#d7bd8e"/>
    <path d="M124 35V43C124 53 196 53 196 43V35" fill="#c4a674" opacity=".65"/>
    <path d="M115 63V102C115 115 205 115 205 102V63" fill="url(#diffuser-fill)" stroke="#e2c994" strokeWidth="1.5"/>
    <ellipse cx="160" cy="63" rx="45" ry="10" fill="#f1dfb3" fillOpacity=".18" stroke="#e2c994"/>
    <path d="M132 75V96M148 79V100M172 79V100M188 75V96" stroke="#fff2ca" strokeWidth="2" opacity=".6"/>
    <ellipse cx="160" cy="123" rx="45" ry="10" fill="#d7bd8e" stroke="#ead2a6"/>
    <path d="M115 123V135C115 148 205 148 205 135V123" fill="url(#cap-fill)" stroke="#d7bd8e"/>
    <ellipse cx="160" cy="123" rx="8" ry="3" fill="#222721"/>
    <path d="M210 28H238M210 84H238M210 132H238" stroke="#8c7958"/>
    <text x="244" y="31" fill="#e4d5b8" fontSize="10">3 · верх</text>
    <text x="244" y="87" fill="#e4d5b8" fontSize="10">2 · рассеиватель</text>
    <text x="244" y="135" fill="#e4d5b8" fontSize="10">1 · низ</text>
  </svg>;
}

function XSquareDiagram() {
  return <svg className="cylinder-diagram" viewBox="0 0 320 140" role="img" aria-label="X-образное крепление с квадратом в центре для светодиодов на 4 стороны">
    <g transform="translate(115 70)">
      <path d="M-22 -22 L-46 -46 L-38 -54 L-14 -30 L14 -30 L38 -54 L46 -46 L22 -22 L22 22 L46 46 L38 54 L14 30 L-14 30 L-38 54 L-46 46 L-22 22 Z" fill="#8b795c" stroke="#e2c994" strokeWidth="1.5" />
      <rect x="-22" y="-22" width="44" height="44" rx="2" fill="#464035" stroke="#ead2a6" strokeWidth="1.6" />
      <circle cx="0" cy="0" r="5" fill="#181c18" stroke="#b9a47f" strokeWidth="1.2" />
      <rect x="-12" y="-25" width="24" height="3.5" rx="1" fill="#fff0b8" />
      <rect x="-12" y="21.5" width="24" height="3.5" rx="1" fill="#fff0b8" />
      <rect x="-25" y="-12" width="3.5" height="24" rx="1" fill="#fff0b8" />
      <rect x="21.5" y="-12" width="3.5" height="24" rx="1" fill="#fff0b8" />
    </g>
    <path d="M140 50 H195 M160 28 H195 M120 70 H195" stroke="#8c7958" strokeDasharray="2 2" />
    <text x="200" y="32" fill="#e4d5b8" fontSize="9.5">4 луча в форме X</text>
    <text x="200" y="54" fill="#fff0b8" fontSize="9.5">LED на гранях квадрата</text>
    <text x="200" y="74" fill="#b7c2b0" fontSize="9.5">канал проводов / резьба</text>
  </svg>;
}

export function MountControls({ settings: s, update, patch, design, busy, exporting, onShowExploded, onDownloadPart, onDownloadMountKit }: Props) {
  const cylinder = cylinderDimensions(s);
  const thread = mountThreadSpec(s);
  const socketDepth = mountSocketDepth(s);
  const parts = design ? listParts(design).filter(part => design.mountParts.some(mount => mount.id === part.id)) : [];
  return <Group number="04" title="Крепление светодиода" icon={<Box size={15} />} hint="Выберите форму держателя и способ его фиксации на стойке (резьба, байонет, штифт или посадка). Каждая деталь скачивается отдельным STL.">
    <Segmented label="Тип крепления" value={s.lightMount} columns={2} onChange={value => update('lightMount', value)} options={LIGHT_MOUNTS.map(mount => ({ value: mount.id, label: mount.label, hint: mount.hint }))} />
    <p className="size-caption">{LIGHT_MOUNTS.find(mount => mount.id === s.lightMount)?.hint}</p>

    {s.lightMount === 'cylinder' && <>
      <CylinderDiagram />
      <div className="preset-block">
        <div className="field-label">Быстрый размер</div>
        <div className="preset-chips" role="group" aria-label="Быстрый размер цилиндра">
          {[
            { label: 'Мини Ø12×18', d: 12, h: 18, cap: 4, w: 0.8 },
            { label: 'Компакт Ø16×24', d: 16, h: 24, cap: 5, w: 1.0 },
            { label: 'Средний Ø22×30', d: 22, h: 30, cap: 6, w: 1.2 },
            { label: 'Стандарт Ø28×36', d: 28, h: 36, cap: 7, w: 1.2 },
          ].map(p => {
            const dVal = Math.max(minCylinderDiameter(s), p.d);
            const active = s.cylinderDiameter === dVal && s.cylinderHeight === p.h;
            return <button key={p.label} type="button" className={`preset-chip ${active ? 'active' : ''}`} onClick={() => {
              patch({ cylinderHeight: p.h, cylinderDiameter: dVal, capHeight: p.cap, diffuserWall: p.w });
            }}>{p.label}</button>;
          })}
        </div>
      </div>
      <Slider label="Диаметр цилиндра" value={cylinder.diameter} display={`Ø${cylinder.diameter} мм`} min={minCylinderDiameter(s)} max={48} step={1} onChange={value => update('cylinderDiameter', value)} />
      <Slider label="Общая высота" value={s.cylinderHeight} display={`${s.cylinderHeight} мм`} min={14} max={60} step={1} onChange={value => update('cylinderHeight', value)} />
      <Slider label="Высота каждой крышки" value={cylinder.cap} display={`${cylinder.cap} мм`} min={3} max={Math.min(10, Math.floor((s.cylinderHeight - 4) / 2))} step={1} onChange={value => update('capHeight', value)} />
      <Slider label="Стенка рассеивателя" value={cylinder.diffuserWall} display={`${cylinder.diffuserWall.toFixed(1)} мм`} min={0.6} max={2} step={0.1} onChange={value => update('diffuserWall', value)}
        hint={cylinder.diffuserWall < s.diffuserWall - 0.01 ? `На малом диаметре Ø${cylinder.diameter} мм стенка автоматически ограничена до ${cylinder.diffuserWall.toFixed(1)} мм для прочной посадки на стойку.` : '0,6–1,2 мм — мягкий свет; 1,6–2 мм — более плотный рассеиватель.'} />
      <Note>Рассеиватель: {cylinder.sleeveHeight} мм. Крышки входят в него на {cylinder.overlap.toFixed(1)} мм с зазором {s.clearance.toFixed(2)} мм. Печатайте среднюю часть белым или натуральным полупрозрачным PLA/PETG.</Note>
    </>}

    {s.lightMount === 'xSquare' && <>
      <XSquareDiagram />
      <Slider label="Сторона центрального квадрата" value={s.xSquareSize} display={`${s.xSquareSize} мм`} min={8} max={28} step={1} onChange={value => update('xSquareSize', value)} hint="На 4 плоские грани квадрата клеятся светодиоды или отрезки ленты." />
      <Slider label="Длина лучей X" value={s.xArmLength} display={`${s.xArmLength} мм`} min={6} max={30} step={1} onChange={value => update('xArmLength', value)} />
      <Slider label="Ширина лучей" value={s.xArmWidth} display={`${s.xArmWidth.toFixed(1)} мм`} min={2.4} max={8} step={0.2} onChange={value => update('xArmWidth', value)} />
      <Slider label="Высота детали" value={s.xHeight} display={`${s.xHeight} мм`} min={6} max={24} step={1} onChange={value => update('xHeight', value)} hint="Подбирайте под ширину вашей светодиодной ленты (например, 8–12 мм)." />
      <Note>Печатается плашмя без поддержек. Посередине ровный квадрат для 4 светодиодов, по углам — 4 диагональных луча (X).</Note>
    </>}

    {s.lightMount === 'swivel' && <>
      <div className="mount-summary"><RotateCw size={20} /><div><b>Поворотная головка</b><span>Ось M3, отдельная головка и печатная ось. Наклон меняется без перестановки стойки.</span></div></div>
      <Slider label="Диаметр гнезда LED" value={s.ledSocketDiameter} display={`Ø${s.ledSocketDiameter.toFixed(1)} мм`} min={3} max={8} step={0.1} onChange={value => update('ledSocketDiameter', value)} />
      <Slider label="Наклон головки" value={s.swivelAngle} display={`${s.swivelAngle}°`} min={-60} max={60} step={5} onChange={value => update('swivelAngle', value)} hint="Угол показан в 3D; после печати головку можно поворачивать вручную." />
      <Note>В комплекте основание, головка и ось Ø2,8 мм. Можно заменить ось винтом M3×14.</Note>
    </>}

    {s.lightMount === 'clip' && <>
      <Slider label="Ширина платы / ленты" value={s.clipWidth} display={`${s.clipWidth} мм`} min={8} max={16} step={1} onChange={value => update('clipWidth', value)} hint="Гибкие губки удерживают плату или отрезок ленты без клея." />
      <Note>Печатайте PETG для упругости. Плата вставляется сверху; губки 1,2 мм не дают ей выскочить. Подходит для узких SMD-плат.</Note>
    </>}

    <div className="mount-joint-block">
      <div className="field-label"><Wrench size={12} /> Соединение крепления со стойкой</div>
      <Segmented value={s.mountJoint} columns={3} onChange={value => update('mountJoint', value)} options={MOUNT_JOINTS.map(j => ({ value: j.id, label: j.label, hint: j.hint }))} />
      <p className="size-caption">{MOUNT_JOINTS.find(j => j.id === s.mountJoint)?.hint}</p>
      {s.mountJoint === 'thread' && <>
        <Slider label="Шаг резьбы" value={s.mountThreadPitch} display={`${s.mountThreadPitch.toFixed(1)} мм`} min={0.8} max={2.0} step={0.1} onChange={value => update('mountThreadPitch', value)} hint="Для сопла 0,4 мм оптимален шаг 1,2–1,6 мм." />
        <Slider label="Глубина профиля" value={s.mountThreadDepth} display={`${s.mountThreadDepth.toFixed(2)} мм`} min={0.25} max={0.85} step={0.05} onChange={value => update('mountThreadDepth', value)} />
        <Slider label="Длина резьбы" value={s.mountThreadLength} display={`${s.mountThreadLength.toFixed(1)} мм`} min={3.5} max={10} step={0.5} onChange={value => update('mountThreadLength', value)} hint={`Фактически в гнезде: ${Math.min(thread.length, socketDepth).toFixed(1)} мм (слой печати 0,12–0,16 мм).`} />
      </>}
      {s.mountJoint === 'pin' && (
        <Slider label="Диаметр штифта / винта" value={s.mountPinDiameter} display={`Ø${s.mountPinDiameter.toFixed(1)} мм`} min={1.2} max={2.5} step={0.1} onChange={value => update('mountPinDiameter', value)} hint="Подойдёт винт M2 или кусок прутка 1,75 мм." />
      )}
    </div>

    <div className="mount-summary"><Layers3 size={18} /><div><b>{mountLabel(s)} · {parts.length || (s.lightMount === 'clip' || s.lightMount === 'xSquare' ? 1 : 3)} {parts.length === 1 ? 'деталь' : 'детали'}</b><span>Центр на {s.lightHeight} мм · канал Ø{s.wireHole.toFixed(1)} мм · высота {mountHeight(s)} мм · стык: {MOUNT_JOINTS.find(j => j.id === s.mountJoint)?.label.toLowerCase()}</span></div></div>
    <div className="mount-parts">
      {parts.map((part, index) => <div key={part.id} className="mount-part-row">
        <span className={`part-dot ${part.id.includes('diffuser') ? 'diffuser' : ''}`}>{String(index + 1).padStart(2, '0')}</span>
        <span><b>{part.name}</b><small>{part.file}</small></span>
        <button type="button" className="tool-button" disabled={busy} onClick={() => onDownloadPart(part)} aria-label={`Скачать ${part.name}`}><ArrowDownToLine size={13} /> STL</button>
      </div>)}
    </div>
    <div className="button-row wrap">
      <button type="button" className="tool-button" onClick={onShowExploded}><Eye size={14} /> В разборе в 3D</button>
      <button type="button" className="tool-button primary" disabled={busy || exporting || !design} onClick={onDownloadMountKit}><ArrowDownToLine size={14} /> {s.lightMount === 'cylinder' ? 'Скачать 3 STL (ZIP)' : 'Скачать комплект (ZIP)'}</button>
    </div>
  </Group>;
}
