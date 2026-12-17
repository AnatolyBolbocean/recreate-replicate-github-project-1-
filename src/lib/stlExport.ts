import * as THREE from 'three';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import JSZip from 'jszip';
import type { TextContours } from './fonts';
import { DEFAULT_FILE_NAME, fileStem } from './fileName';
import { assemblyMarks, fasteners, jointType, magnetSpec, mountLabel, stripCircuitSpec, type LampSettings } from './lampTypes';
import { lithoRange, stripLayout } from './litho';
import type { LampDesign } from './wallGenerator';
import { mountAssemblyNotes } from './lightMounts';
import { COLOR_CHANNELS } from './colorLitho';

export interface PrintPart {
  id: string;
  name: string;
  file: string;
  geometry: THREE.BufferGeometry;
  /** Bounding box in print orientation, mm. */
  size: [number, number, number];
  note: string;
  /** Flip 180° around X before exporting to place the flat top on the print bed. */
  flip?: boolean;
}

function sizeOf(geometry: THREE.BufferGeometry): [number, number, number] {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  return [size.x, size.y, size.z];
}

export function listParts(design: LampDesign): PrintPart[] {
  const s = design.settings;
  const round = s.shape === 'round';
  const parts: PrintPart[] = [
    {
      id: 'base',
      name: 'Корпус',
      file: '01-korpus.stl',
      geometry: design.base,
      size: [0, 0, 0],
      note: s.lithophane && s.lithoLight === 'strip'
        ? 'Дном на стол. Внутри по контуру — место для наклейки LED-ленты.'
        : 'Дном на стол. Дно крепится к стене.',
    },
    design.litho
      ? {
          id: 'litho',
          name: 'Крышка-литография',
          file: '02-kryshka-litografiya.stl',
          geometry: design.litho,
          size: [0, 0, 0],
          flip: s.lithoSide === 'inner',
          note: s.lithoSide === 'inner'
            ? 'Гладкой лицевой стороной на стол. Рельеф внутри, крышка заменяет обычную.'
            : s.lidFit !== 'glue'
              ? 'Рельеф снаружи, с бортиком и фиксатором. В слайсере поставьте вертикально на ребро или включите поддержки.'
              : 'Плоской изнанкой на стол, рельеф снаружи (вверх). Заменяет обычную крышку.',
        }
      : {
          id: 'lid',
          name: 'Крышка',
          file: '02-kryshka.stl',
          geometry: design.lid,
          size: [0, 0, 0],
          note: s.lidFit === 'glue' ? 'Плоской стороной на стол.' : `Плоской стороной на стол, бортиком вверх (фиксация: ${s.lidFit}).`,
        },
    {
      id: 'stand', name: 'Стойка светодиода', file: '03-stoyka.stl', geometry: design.stand, size: [0, 0, 0],
      note: `Канал Ø${s.wireHole.toFixed(1)} мм. ${s.standAnchor === 'floorScrew' ? 'Опорным фланцем на стол.' : s.standAnchor !== 'none' ? 'Вертикально (удлинённая, до гнезда на дне корпуса).' : s.standFit === 'press' ? 'Фланцем на стол.' : 'Вертикально.'} Верх: ${s.mountJoint === 'thread' ? 'резьба' : s.mountJoint === 'bayonet' ? 'штифты байонета' : s.mountJoint === 'pin' ? 'отверстие под штифт' : 'гладкая посадка'}.`,
    },
  ];
  for (const part of design.mountParts) parts.push({
    id: part.id, name: part.name, file: part.file, geometry: part.geometry, size: [0, 0, 0], note: part.note, flip: part.flip,
  });
  design.panels.forEach((panel, index) => parts.push({
    id: `wall-${panel.side}`,
    name: round ? 'Цилиндрическая стенка' : `Стенка: ${panel.title.toLowerCase()}`,
    file: `0${index + 4}-${round ? 'cilindr' : `stenka-${panel.side}`}.stl`,
    geometry: panel.geometry,
    size: [0, 0, 0],
    note: round ? 'Вертикально, сплошным поясом на стол. Проверьте нависания в слайсере.' : 'Плашмя, наружной стороной на стол.',
  }));
  for (const corner of design.cornerParts) parts.push({
    id: corner.id, name: corner.name, file: corner.file, geometry: corner.geometry, size: [0, 0, 0], note: corner.note,
  });
  if (design.battery) parts.push({
    id: 'battery',
    name: 'Отсек для батареек',
    file: '08-otsek-batareek.stl',
    geometry: design.battery,
    size: [0, 0, 0],
    note: s.batteryMount === 'screw'
      ? 'Плашмя. Крепится двумя саморезами M2×4.'
      : s.batteryMount === 'clip'
        ? 'Плашмя. Защёлкивается между зажимами на дне корпуса.'
        : s.batteryMount === 'slot'
          ? 'Плашмя. Вдвигается по направляющим на дне.'
          : 'Плашмя. Вклеивается в дно корпуса.',
  });
  design.colorPlates.forEach(plate => parts.push({
    id: `litho-${plate.channel}`,
    name: `Литография: ${COLOR_CHANNELS.find(channel => channel.id === plate.channel)?.label ?? plate.channel}`,
    file: plate.file,
    geometry: plate.geometry,
    size: [0, 0, 0],
    flip: true,
    note: `Печатать ${plate.filament}, плоской стороной на стол, 100% заполнение, слой 0.1–0.15 мм. Толщина фильтра до ${s.lithoLayerT.toFixed(2)} мм.`,
  }));
  if (design.carrier) parts.push({
    id: 'carrier',
    name: 'Держатель светодиодов под крышку',
    file: '09-derzhatel-svetodiodov.stl',
    geometry: design.carrier,
    size: [0, 0, 0],
    note: `Плашмя. ${s.lithoLightCount} шт. светодиодов 5 мм вставляются в гнёзда.`,
  });
  for (const part of parts) part.size = sizeOf(part.geometry);
  return parts;
}

function binarySTL(part: PrintPart): Uint8Array {
  const geometry = part.geometry.clone();
  if (part.flip) geometry.rotateX(Math.PI);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  if (!bounds || bounds.isEmpty()) throw new Error('Деталь пуста.');
  geometry.translate(-(bounds.min.x + bounds.max.x) / 2, -(bounds.min.y + bounds.max.y) / 2, -bounds.min.z);
  const result = new STLExporter().parse(new THREE.Mesh(geometry), { binary: true }) as DataView<ArrayBuffer>;
  const bytes = new Uint8Array(result.buffer.slice(result.byteOffset, result.byteOffset + result.byteLength));
  geometry.dispose();
  return bytes;
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadDataUrl(dataUrl: string, filename: string) {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function exportPart(part: PrintPart, name = part.file) {
  download(new Blob([binarySTL(part) as BlobPart], { type: 'model/stl' }), `${fileStem(name, fileStem(part.file))}.stl`);
}

/** ZIP containing only the selected holder, with each physical component as a separate STL. */
export async function exportMountKit(design: LampDesign, fileName = 'kreplenie') {
  const zip = new JSZip();
  const parts = listParts(design).filter(part => design.mountParts.some(mount => mount.id === part.id));
  for (const part of parts) zip.file(part.file, binarySTL(part));
  zip.file('README.txt', [
    `КРЕПЛЕНИЕ: ${mountLabel(design.settings)}`, 'Единицы STL: миллиметры.', '',
    ...parts.map(part => `${part.file} — ${part.name}. ${part.note}`), '',
    ...mountAssemblyNotes(design.settings), '',
    'Стойка корпуса не входит в этот архив: она доступна отдельно в разделе «Печать».',
  ].join('\n'));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  download(blob, `${fileStem(fileName)}-${design.settings.lightMount}.zip`);
}

export function formatPairs(n: number): string {
  const mod100 = n % 100;
  const mod10 = n % 10;
  if (mod100 >= 11 && mod100 <= 14) return `${n} пар`;
  if (mod10 === 1) return `${n} пара`;
  if (mod10 >= 2 && mod10 <= 4) return `${n} пары`;
  return `${n} пар`;
}

export function assemblySteps(s: LampSettings): string[] {
  const round = s.shape === 'round';
  const joint = jointType(s);
  const pairs = fasteners(s).length;
  const m = magnetSpec(s);
  const steps: string[] = [];
  if (s.keyholes) steps.push('Вкрутите в стену два самореза с головкой до 7 мм, оставив зазор 3 мм. Расстояние между ними возьмите по отверстиям в дне корпуса.');
  if (s.standAnchor === 'floorSocket') {
    steps.push('Установите нижний конец стойки в опорный стакан на дне корпуса (провода выведите через боковой паз стакана к выходу кабеля).');
  } else if (s.standAnchor === 'ribs') {
    steps.push('Вставьте нижний конец стойки в центральную втулку с рёбрами жёсткости на дне корпуса — стойка будет зафиксирована снизу и у крышки.');
  } else if (s.standAnchor === 'floorScrew') {
    steps.push('Прикрутите нижний фланец стойки к площадке на дне корпуса двумя саморезами M2×6.');
  }
  steps.push(s.standFit === 'press'
    ? 'Проденьте стойку в отверстие крышки изнутри: стопорный фланец упрётся в крышку снизу.'
    : 'Вставьте стойку в отверстие крышки и закрепите клеем.');
  steps.push(...mountAssemblyNotes(s));
  if (s.lithophane && s.lithoColor) {
    steps.push(`Напечатайте три цветных фильтра (${COLOR_CHANNELS.map(channel => channel.short).join(', ')}) и крышку-литографию. Сложите фильтры под крышкой в порядке Y → M → C и совместите по внешнему контуру и отверстию стойки.`);
    steps.push('Слои клеить не обязательно: их удерживает прижим крышки. Если клеите, используйте прозрачный клей тонким слоем — белые разводы искажают цвет.');
  }
  if (s.cableNotch) steps.push(`Выведите провод питания через вырез ${s.cableWidth} мм на стороне ${s.wireExit === 'bottom' ? 'нижней' : s.wireExit === 'left' ? 'левой' : 'правой'} стенки (с зазором ${(s.cableWidth + s.clearance * 2).toFixed(1)} мм).`);
  steps.push(s.wireRoute === 'axial' ? `Проведите пару проводов по внутреннему каналу стойки Ø${s.wireHole.toFixed(1)} мм.` : s.wireRoute === 'clips' ? 'Уложите пару проводов снаружи стойки и защёлкните в кольцевые клипсы.' : s.wireRoute === 'wall' ? 'Уложите провода в скрытый внутренний маршрут по периметру корпуса, не пересекая стойку и батарейный отсек.' : 'Проведите провода по каналу стойки, затем выведите их вдоль боковой площадки крепления к LED.');
  if (s.stripCircuit) {
    const circuit = stripCircuitSpec(s);
    steps.push(`Нижняя подсветка — отдельная ветвь: отрежьте ${Math.round(circuit.length)} мм ленты ${s.stripDensity} шт./м шириной ${s.stripWidthMm} мм и наклейте на полку на высоте ${circuit.z0.toFixed(1)} мм. Лента: ${s.stripVoltage} В, расчётный ток ${circuit.current.toFixed(2)} А; включайте через отдельный выключатель и предохранитель.`);
  }
  if (s.lithophane) {
    if (s.lithoLight === 'strip') {
      const strip = stripLayout(s);
      steps.push(`Наклейте светодиодную ленту шириной ${strip.width} мм (длина ~${Math.ceil(strip.length / 10)} см) по внутреннему контуру стенок корпуса, диодами внутрь${strip.hasLedge ? ', опирая нижний край на внутренний направляющий буртик' : ''}.`);
    } else {
      steps.push(`Вставьте ${s.lithoLightCount} шт. светодиодов 5 мм в гнёзда держателя и положите держатель на дно корпуса: светодиоды смотрят вверх, на крышку.`);
    }
  }
  if (s.batteryType !== 'none') steps.push(s.batteryMount === 'screw'
    ? 'Отсек для батареек прикрутите к дну корпуса двумя саморезами M2×4 через ушки (в полу есть направляющие отверстия).'
    : s.batteryMount === 'clip'
      ? 'Вдавите отсек для батареек сверху между зажимами на дне корпуса до щелчка.'
      : s.batteryMount === 'slot'
        ? 'Вдвиньте отсек для батареек по рельсам на дне корпуса.'
        : 'Вклейте отсек для батареек в дно корпуса.');
  steps.push(s.batteryType === '18650'
    ? 'Установите держатель 18650 с защитой и выключателем; соблюдайте полярность.'
    : s.batteryType !== 'none'
      ? 'Установите контакты и выключатель в отсек для батареек, провода выведите через вырез.'
      : 'Подключите питание (USB 5 В или батарейки с выключателем).');
  if (s.assemblyMarks && assemblyMarks(s).length > 0) {
    steps.push(round
      ? 'Совместите вырезанную цифру «1» на цилиндре и на верхней части корпуса, чтобы рисунок стоял ровно.'
      : `Совместите стенки с корпусом по вырезанным цифрам (${s.assemblyMarkSide === 'inner' ? 'с внутренней стороны стенок' : 'с внешней стороны стенок'}): 1 — верхняя, 2 — правая, 3 — нижняя, 4 — левая.`);
  }
  if (joint === 'snap') steps.push(round
    ? 'Наденьте цилиндр на корпус сплошным поясом к стене и надавите до щелчка: гибкие язычки с крючками войдут в карманы корпуса.'
    : 'Вставьте каждую стенку сверху вниз в парные наружные скобы корпуса до щелчка: скобы прижмут стенку к корпусу, а гибкий язычок зафиксирует её в кармане.');
  else if (joint === 'dovetail') steps.push(round
    ? 'Совместите рейки цилиндра с пазами корпуса и надвиньте цилиндр сверху вниз до стены.'
    : 'Совместите рейку каждой стенки с пазом корпуса и надвиньте стенку сверху вниз до стены.');
  else if (joint === 'screw') steps.push(`Приложите стенки к корпусу и прикрутите саморезами M2×6 (${pairs} шт.) через отверстия в нижнем поясе. Не перетягивайте: пластик мягкий.`);
  else if (joint === 'magnet') steps.push(`Вклейте магниты ${m.label} (${formatPairs(pairs)} = ${pairs * 2} шт.) в глухие карманы корпуса и стенок разными полюсами друг к другу (проверьте притяжение до клея). Затем приложите стенки.`);
  else if (joint === 'bayonet') steps.push('Совместите вертикальные пазы цилиндра со штифтами корпуса, надвиньте до упора и поверните цилиндр по часовой стрелке (если смотреть спереди).');
  else steps.push('Приклейте стенки к корпусу.');
  if (!round && s.wallCornerJoint !== 'none') {
    steps.push(s.wallCornerJoint === 'finger'
      ? 'Стыкуйте соседние стенки зубцами шип-паз на углах.'
      : s.wallCornerJoint === 'dovetail'
        ? 'Надвиньте соседние стенки вертикально по угловым клип-пазам до упора.'
        : s.wallCornerJoint === 'clip'
          ? 'Наденьте 4 печатные угловые клипсы на стыки соседних стенок сверху вниз.'
          : 'Прикрутите 4 внутренних угловых уголка к углам стенок саморезами M2×6.');
  }
  const lidStep = s.lidFit === 'snap'
    ? `Надавите на крышку до щелчка: ${s.lidLockCount} защёлок на бортике войдут в пазы корпуса.`
    : s.lidFit === 'screw'
      ? `Установите крышку на корпус и прикрутите ${s.lidLockCount} саморезами M2×6 в угловые бобышки.`
      : s.lidFit === 'magnet'
        ? `Вклейте пары магнитов в бобышки корпуса и крышки (${s.lidLockCount} пар) и закройте крышку.`
        : s.lidFit === 'bayonet'
          ? 'Совместите пазы на бортике круглой крышки со штифтами внутри корпуса и поверните крышку до фиксации.'
          : s.lidFit === 'rim'
            ? 'Вдавите крышку в корпус: бортик войдёт внутрь стенок корпуса и удержится трением.'
            : 'Приклейте крышку на корпус.';
  steps.push(s.lithophane ? `Крышка-литография (вместо обычной): ${lidStep}` : lidStep);
  if (s.keyholes) steps.push('Наденьте светильник отверстиями на саморезы и опустите вниз.');
  return steps;
}

export async function exportLamp(design: LampDesign, fileName = DEFAULT_FILE_NAME) {
  const name = fileStem(fileName);
  const zip = new JSZip();
  const parts = listParts(design);
  for (const part of parts) zip.file(part.file, binarySTL(part));
  const s = design.settings;
  const joint = jointType(s);
  const pairs = fasteners(s).length;
  const m = magnetSpec(s);
  const range = lithoRange(s);
  const strip = stripLayout(s);
  const size = s.shape === 'round' ? `диаметр ${s.diameter} мм` : `${s.baseWidth} × ${s.baseLength} мм`;
  const notes: string[] = [
    'Перед печатью всего комплекта напечатайте корпус и одну стенку, чтобы проверить посадку. При тугой посадке увеличьте зазор, при слабой уменьшите.',
  ];
  if (joint === 'snap') notes.push(`Защёлки: глубина зацепа ${s.snapDepth} мм, свободный ход ${s.snapPlay} мм. Для снятия обесточьте светильник, подведите пластиковую лопатку в выемку под язычком, отведите его от корпуса и сдвиньте стенку перпендикулярно стене. Не тяните за тонкий рисунок.`);
  if (s.batteryType !== 'none') notes.push(`Отсек ${design.batteryInfo?.label ?? ''} спроектирован без пружинных контактов: их нужно подобрать отдельно.`);
  notes.push(`Крепление: ${mountLabel(s)}, ${design.mountParts.length} отдельных STL; центр источника на ${s.lightHeight} мм. Канал проводов Ø${s.wireHole.toFixed(1)} мм.`);
  if (s.stripCircuit) notes.push(`Нижняя LED-лента: ${stripCircuitSpec(s).length.toFixed(0)} мм по внутреннему контуру, ${s.stripDensity} шт./м, ${s.stripVoltage} В, ~${stripCircuitSpec(s).watts.toFixed(2)} Вт (${stripCircuitSpec(s).current.toFixed(2)} А). Полка для ленты напечатана в корпусе; это отдельная цепь со своим выключателем.`);
  if (s.lithophane && s.lithoColor) notes.push(`Цветная литография: отдельные фильтры CMY по ${s.lithoLayerT.toFixed(2)} мм, печатать прозрачными цветными прутками, слой 0.1–0.15 мм, без ironing. Насыщенность ${s.lithoColorSaturation.toFixed(2)}.`);
  notes.push(`Маршрут проводов: ${s.wireRoute === 'axial' ? 'внутренний канал стойки' : s.wireRoute === 'clips' ? 'внешние клипсы стойки (клипсы показаны только в симуляции, подберите/закрепите реальные держатели)' : s.wireRoute === 'wall' ? 'скрытый внутренний периметр корпуса' : 'боковой канал крепления'}; выход кабеля: ${s.wireExit}. Цветная схема в 3D — монтажная визуализация, сами провода и клипсы не входят в STL.`);
  if (s.lithophane) {
    const orientNote = s.lithoSide === 'inner'
      ? 'Рельеф расположен внутри; STL уже ориентирован гладкой лицевой стороной вниз.'
      : s.lidFit !== 'glue'
        ? 'Рельеф расположен снаружи (с бортиком снизу); для чистой печати лучше развернуть крышку вертикально на ребро.'
        : 'Рельеф расположен снаружи; STL ориентирован плоской изнанкой вниз.';
    notes.push(`Литография: толщина пластины ${range.minT.toFixed(2)}–${range.maxT.toFixed(2)} мм. ${orientNote} Для проверки оттенков сначала напечатайте пробный участок тем же белым или полупрозрачным пластиком.`);
    notes.push(s.lithoLight === 'strip'
      ? `Подсветка литографии: светодиодная лента шириной ${strip.width} мм, длина ~${Math.ceil(strip.length / 10)} см (${strip.length.toFixed(0)} мм), клеится по внутреннему контуру стенок корпуса диодами внутрь.`
      : `Подсветка литографии: ${s.lithoLightCount} шт. светодиодов 5 мм на держателе внутри корпуса (отдельный контур от основного светодиода на стойке).`);
  }
  if (joint === 'screw') notes.push(`Крепление на саморезы: ${pairs} шт. M2 длиной 6 мм, не перетягивайте.`);
  if (joint === 'magnet') notes.push(`Магнитное крепление: ${formatPairs(pairs)} (${pairs * 2} шт.) дисковых магнитов ${m.label}. Карманы Ø${m.pocketD.toFixed(1)} × ${m.pocketDepth.toFixed(2)} мм. Вклеивайте разными полюсами (N к S), чтобы детали притягивались.`);
  notes.push('Используйте только безопасное низковольтное питание (USB 5 В или батарейки) и токоограничивающий резистор для светодиодов.');
  notes.push('Физическая печать и сборка этой конструкции не проверялись.');

  const lines = [
    'ГЕНЕРАТОР ТЕНЕВЫХ СВЕТИЛЬНИКОВ',
    `Проект: ${name}`,
    '',
    'Единицы STL: миллиметры.',
    `Форма: ${s.shape === 'round' ? 'круглая' : 'прямоугольная'}, ${size}. Высота корпуса ${s.baseHeight} мм.`,
    `Светодиод на высоте ${s.lightHeight} мм от стены. Стенки ${s.panelHeight} мм, толщина ${s.thickness} мм. Зазор посадки ${s.clearance} мм.`,
    `Усиление стенок: контуры +${s.webBoost} мм, нижний пояс +${s.panelBaseBand} мм, ${s.connect ? `перемычки ${s.bridgeWidth} мм` : 'без перемычек'}.`,
    '',
    'ДЕТАЛИ',
    ...parts.map(part => `${part.file} — ${part.name}, ${part.size.map(v => v.toFixed(1)).join(' × ')} мм. ${part.note}`),
    '',
    'СБОРКА',
    ...assemblySteps(s).map((step, index) => `${index + 1}. ${step}`),
    '',
    'ВАЖНО',
    ...notes,
  ];
  zip.file('README.txt', lines.join('\n'));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  download(blob, `${name}.zip`);
}

/** Vector silhouette for laser cutting, vinyl or editing. */
export function silhouetteSVG(raw: TextContours, options: { fillRule: CanvasFillRule; invert?: boolean; outline?: boolean; lineWidth?: number }): string {
  const { minX, minY, maxX, maxY } = raw.bounds;
  const stroke = options.outline ? Math.max(0.5, options.lineWidth ?? 3) * 1.2 : 0;
  const pad = options.invert ? 0.08 * Math.max(maxX - minX, maxY - minY) : stroke / 2 + 1;
  const width = maxX - minX + pad * 2, height = maxY - minY + pad * 2;
  const path = raw.contours.map(contour => contour.map((p, i) => `${i ? 'L' : 'M'}${(p.x - minX + pad).toFixed(2)} ${(maxY - p.y + pad).toFixed(2)}`).join('') + 'Z').join('');
  const shape = options.outline
    ? `<path d="${path}" fill="none" stroke="${options.invert ? '#fff' : '#000'}" stroke-width="${stroke.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round"/>`
    : `<path d="${path}" fill="${options.invert ? '#fff' : '#000'}" fill-rule="${options.fillRule}"/>`;
  const background = options.invert ? `<rect width="${width.toFixed(2)}" height="${height.toFixed(2)}" fill="#000"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width.toFixed(2)} ${height.toFixed(2)}" width="${width.toFixed(1)}mm" height="${height.toFixed(1)}mm">${background}${shape}</svg>`;
}
