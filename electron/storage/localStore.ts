import Store from 'electron-store';
import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { nanoid } from 'nanoid';
import type { Fragment, PersistedState, SynthRecord } from '../../src/types/schema';
import { DEFAULT_SETTINGS } from '../../src/types/schema';

const MAX_HISTORY = 30;

export const store = new Store<PersistedState>({
  // @ts-expect-error conf 在 app ready 前无法推断项目名，需显式指定
  projectName: 'snapweave',
  defaults: {
    session: { basket: [] },
    history: [],
    settings: DEFAULT_SETTINGS,
  },
});

export function fragmentsDir() {
  const dir = path.join(app.getPath('userData'), 'fragments');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function exportsDir() {
  const dir = path.join(app.getPath('userData'), 'exports');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export const basket = {
  list(): Fragment[] {
    return store.get('session.basket');
  },
  add(fragment: Fragment): Fragment[] {
    const list = store.get('session.basket');
    // 去重：同 sha1 + 同来源应用 → 刷新旧碎片时间
    const dup = list.find(
      (f) => f.sha1 === fragment.sha1 && f.source.appName === fragment.source.appName && !f.archived,
    );
    if (dup) {
      dup.collectedAt = fragment.collectedAt;
      store.set('session.basket', list);
      return list;
    }
    list.unshift(fragment);
    store.set('session.basket', list);
    return list;
  },
  remove(id: string) {
    store.set('session.basket', store.get('session.basket').filter((f) => f.id !== id));
  },
  archiveAll() {
    const list = store.get('session.basket').map((f) => ({ ...f, archived: true }));
    store.set('session.basket', list);
  },
  clearArchived() {
    store.set('session.basket', store.get('session.basket').filter((f) => !f.archived));
  },
};

export const history = {
  list(): SynthRecord[] {
    return store.get('history');
  },
  push(card: SynthRecord['card'], theme: SynthRecord['theme'], snapshot: Fragment[]) {
    const rec: SynthRecord = { id: nanoid(10), createdAt: Date.now(), card, theme, fragmentSnapshot: snapshot };
    const list = [rec, ...store.get('history')].slice(0, MAX_HISTORY);
    store.set('history', list);
    return rec;
  },
};

export const settings = {
  get() {
    const s = store.get('settings');
    return {
      ...DEFAULT_SETTINGS,
      ...s,
      hotkeys: { ...DEFAULT_SETTINGS.hotkeys, ...(s?.hotkeys ?? {}) },
    };
  },
  patch(partial: Partial<PersistedState['settings']>) {
    store.set('settings', { ...store.get('settings'), ...partial });
  },
};
