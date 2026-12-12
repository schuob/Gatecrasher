import { newSave, sanitizeSave, type SaveData } from '../sim/economy';

const KEY = 'gatecrasher.save.v1';

/** Reads the save from localStorage (or a fresh one). */
export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return newSave();
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSave(parsed);
  } catch {
    return newSave();
  }
}

export function storeSave(s: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private mode or full storage: keep playing without saving.
  }
}
