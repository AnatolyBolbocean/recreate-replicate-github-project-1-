export const DEFAULT_FILE_NAME = 'tenevoy-svetilnik';
const FILE_NAME_KEY = 'shadow-lamp.file-name';

export function fileStem(value: string, fallback = DEFAULT_FILE_NAME): string {
  let name = value.normalize('NFC').trim()
    .replace(/(?:\.(?:zip|stl|json))+$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1F\x7F]/g, '-')
    .replace(/^[ .]+|[ .]+$/g, '');
  if (/^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = `_${name}`;
  return Array.from(name).slice(0, 80).join('').replace(/[ .]+$/g, '') || fallback;
}

export function savedFileName(): string {
  try { return fileStem(localStorage.getItem(FILE_NAME_KEY) ?? ''); }
  catch { return DEFAULT_FILE_NAME; }
}

export function rememberFileName(name: string) {
  try { localStorage.setItem(FILE_NAME_KEY, fileStem(name)); }
  catch { /* The session still works when browser storage is disabled. */ }
}