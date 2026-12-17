"use client";

import { useRef, useState, type FormEvent } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Bookmark, Check, FolderOpen, HardDrive, Trash2 } from 'lucide-react';
import {
  decodePresets, encodePresets, makePresetId, PRESET_LIMIT, readPresets, writePresets,
  type Preset, type PresetSnapshot,
} from '../lib/presets';
import { download } from '../lib/stlExport';
import { Group } from './ui';

const snapshotOf = (preset: PresetSnapshot): PresetSnapshot => ({
  mode: preset.mode,
  fileName: preset.fileName,
  settings: preset.settings,
  light: preset.light,
});

export function PresetsSection({ snapshot, onApply }: { snapshot: PresetSnapshot; onApply: (preset: Preset) => void }) {
  const [presets, setPresets] = useState<Preset[]>(readPresets);
  const [name, setName] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const sameName = (first: string, second: string) => first.toLowerCase() === second.toLowerCase();
  const existing = presets.find(p => sameName(p.name, name.trim()));

  const report = (text: string, failed = false) => { setMessage(text); setError(failed); };
  const persist = (next: Preset[], text: string) => {
    try { writePresets(next); }
    catch { report('Браузер не разрешил сохранить пресеты. Проверьте настройки локального хранилища.', true); return false; }
    setPresets(next);
    report(text);
    return true;
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = name.trim();
    if (!label) { report('Введите имя пресета.', true); return; }
    if (!existing && presets.length >= PRESET_LIMIT) {
      report(`Можно хранить до ${PRESET_LIMIT} пресетов. Удалите один перед сохранением.`, true);
      return;
    }
    const preset: Preset = { ...snapshotOf(snapshot), name: label, id: existing?.id ?? makePresetId(), edited: Date.now() };
    if (persist([preset, ...presets.filter(p => p.id !== preset.id)], existing ? 'Пресет обновлён.' : 'Пресет сохранён.')) {
      setActive(preset.id);
    }
  };

  const remove = (preset: Preset) => {
    if (persist(presets.filter(p => p.id !== preset.id), `Пресет «${preset.name}» удалён.`) && active === preset.id) {
      setActive(null);
    }
  };

  const importFile = async (file: File) => {
    if (file.size > 4 * 1024 * 1024) { report('Файл слишком большой для списка пресетов.', true); return; }
    try {
      const incoming = decodePresets(await file.text());
      const fresh = incoming.filter(p => !presets.some(saved => sameName(saved.name, p.name))).slice(0, PRESET_LIMIT - presets.length);
      if (!fresh.length) { report('Нет новых пресетов. Пресеты с уже занятыми именами не заменяются.'); return; }
      persist([...fresh.map(p => ({ ...p, id: makePresetId() })), ...presets], `Добавлено пресетов: ${fresh.length}.`);
    } catch { report('Не удалось прочитать файл. Выберите JSON, экспортированный из генератора.', true); }
  };

  return <>
    <Group number="01" title="Сохранить настройки" icon={<Bookmark size={15} />} hint="Пресет запоминает размеры, обработку, прочность стенок, свет и имя архива. Мазки сохраняются; само загруженное фото нужно выбрать заново.">
      <p className="preset-sync" aria-live="polite">
        <HardDrive size={13} /> Локальная библиотека в браузере · {presets.length} из {PRESET_LIMIT}
      </p>
      <form className="preset-save-form" onSubmit={save}>
        <label className="field-label" htmlFor="preset-name">Имя пресета</label>
        <input id="preset-name" className="text-input" type="text" maxLength={48} placeholder="Например, Круглый ночник" value={name} onChange={event => setName(event.target.value)} />
        <button type="submit" className="wide-button primary" disabled={!name.trim()}><Bookmark size={15} /> {existing ? 'Обновить пресет' : 'Сохранить пресет'}</button>
      </form>
      <p className={`preset-message ${error ? 'error-text' : ''}`} role="status">{message}</p>
    </Group>
    <Group number="02" title="Мои пресеты" icon={<FolderOpen size={15} />}>
      {!presets.length && <p className="preset-empty">Сохраните удачный вариант, чтобы не подбирать настройки заново.</p>}
      <ul className="preset-list">
        {presets.map(preset => (
          <li key={preset.id}>
            <button type="button" className="preset-load" aria-label={`Применить пресет ${preset.name}`} onClick={() => {
              onApply(preset); setActive(preset.id); setName(preset.name); report(`Применён пресет «${preset.name}».`);
            }}>
              {active === preset.id ? <Check size={16} /> : <Bookmark size={16} />}
              <span><b>{preset.name}</b><small>{preset.settings.shape === 'round' ? 'Круглый' : 'Прямоугольный'} · {preset.fileName}.zip</small></span>
            </button>
            <button type="button" className="preset-delete" aria-label={`Удалить пресет ${preset.name}`} title="Удалить пресет" onClick={() => remove(preset)}>
              <Trash2 size={15} />
            </button>
          </li>
        ))}
      </ul>
    </Group>
    <Group number="03" title="Резервная копия" hint="Настройки хранятся в этом браузере. JSON позволяет перенести их на другой компьютер.">
      <input ref={inputRef} type="file" accept=".json,application/json" className="sr-only" aria-label="Файл пресетов JSON" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void importFile(file);
      }} />
      <div className="button-row">
        <button type="button" className="tool-button" onClick={() => inputRef.current?.click()}><ArrowUpFromLine size={14} /> Импорт JSON</button>
        <button type="button" className="tool-button" disabled={!presets.length} onClick={() => download(new Blob([encodePresets(presets)], { type: 'application/json' }), 'presety-svetilnikov.json')}><ArrowDownToLine size={14} /> Экспорт JSON</button>
      </div>
    </Group>
  </>;
}
