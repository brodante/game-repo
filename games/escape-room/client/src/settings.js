// Player settings, persisted in localStorage.
const KEY = 'locked-in-settings';

const defaults = { sens: 1.2, invert: false, fov: 75, vol: 0.7 };
let settings = { ...defaults };

try {
  const raw = localStorage.getItem(KEY);
  if (raw) settings = { ...defaults, ...JSON.parse(raw) };
} catch {}

export function getSettings() {
  return settings;
}
export function saveSetting(key, value) {
  settings[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {}
}
