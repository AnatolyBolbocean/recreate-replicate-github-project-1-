"use client";

import { Cable, CircuitBoard, Lightbulb, Zap } from 'lucide-react';
import { stripCircuitSpec } from '../lib/lampTypes';
import type { Settings } from '../types';
import { COLOR_PRESETS, TEMPERATURE_PRESETS } from '../types';
import { Group, Note, Segmented, Slider, Swatches, Toggle } from './ui';

const mm = (value: number, digits = 1) => `${value.toFixed(digits)} мм`;

/** Schematic of the second, independent LED-strip loop and its supply. */
function CircuitDiagram({ voltage, watts, current, supply, color }: { voltage: number; watts: number; current: number; supply: number; color: string }) {
  return <div className="circuit-diagram">
    <svg viewBox="0 0 340 168" role="img" aria-label="Схема цепи нижней LED-ленты: блок питания, выключатель, лента и параллельная ветвь основного светодиода">
      <rect x="10" y="58" width="60" height="46" rx="6" fill="#232b24" stroke="#8f7a55" />
      <text x="40" y="76" textAnchor="middle" fill="#ecdab6" fontSize="9" fontWeight="700">{voltage} В</text>
      <text x="40" y="90" textAnchor="middle" fill="#9fae97" fontSize="7.5">{supply} А БП</text>
      <path d="M70 70H104" stroke="#e07a63" strokeWidth="2" />
      <path d="M70 92H104" stroke="#9fb7d4" strokeWidth="2" />
      <circle cx="104" cy="70" r="2.6" fill="#e07a63" /><circle cx="104" cy="92" r="2.6" fill="#9fb7d4" />
      <text x="80" y="64" fill="#d9a07f" fontSize="7">+</text><text x="80" y="105" fill="#9fb7d4" fontSize="7">−</text>
      <path d="M104 70H130" stroke="#e07a63" strokeWidth="2" /><path d="M132 62L146 78" stroke="#e8dcc2" strokeWidth="2.4" />
      <path d="M104 92H130" stroke="#9fb7d4" strokeWidth="2" />
      <text x="120" y="56" textAnchor="middle" fill="#c9cdbe" fontSize="7.5">выключ.</text>
      <path d="M146 70H172" stroke="#e07a63" strokeWidth="2" />
      <path d="M172 70V52H196" stroke="#e07a63" strokeWidth="2" /><path d="M172 92V108H196" stroke="#9fb7d4" strokeWidth="2" />
      <path d="M172 70V92" stroke="#c8c1a9" strokeWidth="1.4" strokeDasharray="2 3" />
      <rect x="196" y="42" width="128" height="76" rx="8" fill="#1c231d" stroke={color} strokeOpacity=".65" />
      <text x="260" y="58" textAnchor="middle" fill="#ecdab6" fontSize="9" fontWeight="700">Нижняя LED-лента</text>
      <path d="M204 72H316" stroke={color} strokeWidth="3" strokeLinecap="round" />
      <path d="M204 88H316" stroke="#7d8a7a" strokeWidth="2" />
      {[0, 1, 2, 3, 4].map(i => <rect key={i} x={216 + i * 20} y="68" width="9" height="8" rx="1.5" fill="#fff3d0" />)}
      <text x="260" y="107" textAnchor="middle" fill="#a7b3a2" fontSize="7.5">{watts.toFixed(2)} Вт · {current.toFixed(2)} А</text>
      <path d="M324 70H334V30H176" stroke="#e8b57f" strokeWidth="1.6" strokeDasharray="3 3" />
      <circle cx="176" cy="30" r="7" fill="#2a2a22" stroke="#e8b57f" /><path d="M173 30H179M176 27V33" stroke="#e8b57f" strokeWidth="1.4" />
      <text x="164" y="20" fill="#d8c4a0" fontSize="7.5">основной LED</text>
      <text x="18" y="132" fill="#93a08f" fontSize="7.5">Две независимые ветви питаются от общего БП: верхний диод через резистор,</text>
      <text x="18" y="145" fill="#93a08f" fontSize="7.5">нижнюю ленту подключайте через отдельный выключатель и предохранитель.</text>
      <text x="18" y="158" fill="#93a08f" fontSize="7.5">+ красный, − чёрный/синий. Для 12 В ленты нужен драйвер/резисторы на ветви.</text>
    </svg>
  </div>;
}

export function StripCircuitPanel({ settings: s, update }: { settings: Settings; update: <K extends keyof Settings>(key: K, value: Settings[K]) => void }) {
  const spec = stripCircuitSpec(s);
  return <Group number="06" title="Нижняя LED-лента (вторая цепь)" icon={<CircuitBoard size={15} />}
    hint="Самостоятельная цепь подсветки у дна корпуса. Физически рассчитывается как вторая светящаяся поверхность: лента добавляет мягкий ореол на стене и подсвечивает нижнюю часть рисунка.">
    <Toggle label="Включить нижнюю LED-ленту" description="Отдельная ветвь питания и выключатель" checked={s.stripCircuit} onChange={value => update('stripCircuit', value)} icon={<Zap size={14} />} />
    {s.stripCircuit && <>
      <Swatches label="Цвет ленты" value={s.stripColor} custom={false}
        colors={TEMPERATURE_PRESETS.map(p => ({ color: p.color, label: p.label, sub: p.kelvin }))} onChange={stripColor => update('stripColor', stripColor)} />
      <Swatches value={s.stripColor} colors={COLOR_PRESETS.map(color => ({ color }))} onChange={stripColor => update('stripColor', stripColor)} />
      <Slider label="Яркость ленты" value={s.stripBrightness} display={`${s.stripBrightness}%`} min={0} max={100} step={1} onChange={value => update('stripBrightness', value)} hint="Влияет и на симуляцию на стене, и на свечение ленты в 3D." />
      <Segmented label="Плотность диодов" value={s.stripDensity} columns={3} onChange={value => update('stripDensity', value)} options={[
        { value: '60', label: '60 / м · 4,8 Вт/м' },
        { value: '120', label: '120 / м · 9,6 Вт/м' },
        { value: 'cob', label: 'COB · 12 Вт/м' },
      ]} />
      <div className="preset-block">
        <div className="field-label">Ширина ленты</div>
        <div className="preset-chips">{([5, 8, 10, 12] as const).map(width => (
          <button key={width} type="button" className={`preset-chip ${s.stripWidthMm === width ? 'active' : ''}`} onClick={() => update('stripWidthMm', width)}>{width} мм</button>
        ))}</div>
      </div>
      <Slider label="Высота ленты от дна" value={s.stripHeight} display={mm(s.stripHeight)} min={3} max={Math.max(4, s.baseHeight - s.stripWidthMm - 2)} step={0.5} onChange={value => update('stripHeight', value)} hint="Ниже — свет ближе к стене и ореол компактнее. Полка печатается в корпусе." />
      <Segmented label="Напряжение цепи" value={String(s.stripVoltage)} onChange={value => update('stripVoltage', (Number(value) === 12 ? 12 : 5))} options={[
        { value: '5', label: '5 В USB' }, { value: '12', label: '12 В' },
      ]} />
      <Toggle label="Направляющая полка в корпусе" description="Печатный бортик 1,2 мм под ленту" checked={s.stripLedge} onChange={value => update('stripLedge', value)} icon={<Layers3Icon />} />
      <div className="calc-result compact circuit-summary">
        <b>{Math.round(spec.length)} мм ленты · {spec.leds} диодов · {spec.watts.toFixed(2)} Вт</b>
        <span>Ток ветви {spec.current.toFixed(2)} А · рекомендуемый БП ≥ {spec.supply.toFixed(1)} А · лента {spec.width} мм на высоте {spec.z0.toFixed(1)}–{spec.z1.toFixed(1)} мм</span>
      </div>
      <CircuitDiagram voltage={s.stripVoltage} watts={spec.watts} current={spec.current} supply={spec.supply} color={s.stripColor} />
      <Note tone={spec.current > 2 ? 'warn' : 'info'}>{spec.current > 2
        ? `Ток ${spec.current.toFixed(2)} А: используйте провода сечением от 0,5 мм² и отдельный предохранитель. Не питайте ленту от платы микроконтроллера.`
        : 'Ленту подключайте параллельно питанию основной ветви, но через свой выключатель. Провода прокладывайте по выбранному маршруту — симуляция покажет их поверх света на стене и в 3D-модели.'}</Note>
      <p className="size-caption"><Cable size={12} /> Общий «−» соединяет блок питания, основную ветвь и ленту; «+» ленты идёт через выключатель. <Lightbulb size={12} /> Резистор нужен только основному светодиоду — у 5 В ленты он уже встроен.</p>
    </>}
  </Group>;
}

function Layers3Icon() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 2 3 7l9 5 9-5-9-5Z" /><path d="m3 12 9 5 9-5" /><path d="m3 17 9 5 9-5" /></svg>;
}
