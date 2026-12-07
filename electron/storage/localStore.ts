import Store from 'electron-store';
import { app } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { nanoid } from 'nanoid';
import type {
  CardDocument,
  Fragment,
  LegacyFragmentInput,
  LegacySettingsInput,
  LegacySynthRecordInput,
  PersistedState,
  SynthRecord,
  ThemeName,
  UserSettings,
} from '../../src/types/schema';
import {
  DEFAULT_SETTINGS,
  extractDomain,
  normalizeFragment,
  normalizeSettings,
  normalizeSynthRecord,
} from '../../src/types/schema';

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

function readRawBasket(): Fragment[] {
  const raw = store.get('session.basket') as unknown as LegacyFragmentInput[] | undefined;
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeFragment);
}

export const basket = {
  /** 返回所有未归档碎片（队列自然正序：最先入篮在前 #1, #2...，新入篮 push 到队尾） */
  list(): Fragment[] {
    return readRawBasket().filter((f) => !f.archived);
  },

  /** 返回含已归档的全部原始碎片 */
  listAllRaw(): Fragment[] {
    return readRawBasket();
  },

  /** 入篮：同 sha1 未归档去重（刷新 collectedAt 并重置 pastedAt = null）；新碎片 push 到队尾 */
  add(fragment: LegacyFragmentInput): Fragment[] {
    const normalized = normalizeFragment(fragment);
    const all = readRawBasket();
    const dup = all.find((f) => !f.archived && f.sha1 === normalized.sha1);
    if (dup) {
      dup.collectedAt = normalized.collectedAt;
      dup.pastedAt = null;
      store.set('session.basket', all);
      return all.filter((f) => !f.archived);
    }
    all.push(normalized);
    store.set('session.basket', all);
    return all.filter((f) => !f.archived);
  },

  /** 局部更新碎片字段（pinned / text / pastedAt 等） */
  update(id: string, patch: Partial<Fragment>): Fragment | null {
    const all = readRawBasket();
    const idx = all.findIndex((f) => f.id === id);
    if (idx === -1) return null;
    const prev = all[idx];
    const nextSource = patch.source
      ? {
          ...prev.source,
          ...patch.source,
          domain: patch.source.domain ?? extractDomain(patch.source.url ?? prev.source.url),
        }
      : prev.source;
    const updated: Fragment = normalizeFragment({
      ...prev,
      ...patch,
      id: prev.id,
      source: nextSource,
    });
    all[idx] = updated;
    store.set('session.basket', all);
    return updated;
  },

  /** 按传入 ID 顺序重排未归档碎片 */
  reorder(orderedIds: string[]): Fragment[] {
    const all = readRawBasket();
    const active = all.filter((f) => !f.archived);
    const archived = all.filter((f) => f.archived);
    const byId = new Map(active.map((f) => [f.id, f]));

    const reordered: Fragment[] = [];
    const seen = new Set<string>();
    for (const id of orderedIds) {
      if (seen.has(id)) continue;
      const frag = byId.get(id);
      if (frag) {
        reordered.push(frag);
        seen.add(id);
      }
    }
    for (const frag of active) {
      if (!seen.has(frag.id)) {
        reordered.push(frag);
      }
    }

    store.set('session.basket', [...reordered, ...archived]);
    return reordered;
  },

  /** 单条物理移除 */
  remove(id: string): void {
    const next = readRawBasket().filter((f) => f.id !== id);
    store.set('session.basket', next);
  },

  /** 软消耗标记：若未置顶则设置 pastedAt = Date.now() */
  markPasted(id: string): void {
    const all = readRawBasket();
    const target = all.find((f) => f.id === id);
    if (!target || target.pinned) return;
    target.pastedAt = Date.now();
    store.set('session.basket', all);
  },

  /** 将所有未归档碎片的 pastedAt 重置为 null */
  resetConsumed(): void {
    const all = readRawBasket().map((f) => (f.archived ? f : { ...f, pastedAt: null }));
    store.set('session.basket', all);
  },

  /** 移除所有已贴且未置顶的活动碎片 */
  clearConsumed(): void {
    const next = readRawBasket().filter((f) => f.archived || f.pastedAt === null || f.pinned);
    store.set('session.basket', next);
  },

  /** 软归档清空当前活动碎片，并返回被归档的 ID 列表供撤销 */
  clearActive(): string[] {
    const archivedIds: string[] = [];
    const next = readRawBasket().map((f) => {
      if (!f.archived) {
        archivedIds.push(f.id);
        return { ...f, archived: true };
      }
      return f;
    });
    store.set('session.basket', next);
    return archivedIds;
  },

  /** 撤销清空：将指定 ID 的碎片恢复为未归档 */
  undoClear(ids: string[]): void {
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const next = readRawBasket().map((f) => (idSet.has(f.id) ? { ...f, archived: false } : f));
    store.set('session.basket', next);
  },

  /** 清理已归档碎片 */
  clearArchived(): void {
    store.set('session.basket', readRawBasket().filter((f) => !f.archived));
  },
};

export const history = {
  list(): SynthRecord[] {
    const raw = store.get('history') as unknown as LegacySynthRecordInput[] | undefined;
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeSynthRecord);
  },

  push(
    card: CardDocument,
    theme: ThemeName,
    showWatermark: boolean,
    snapshot: Fragment[],
    exportPath?: string,
  ): SynthRecord {
    const rec: SynthRecord = {
      id: nanoid(10),
      createdAt: Date.now(),
      card,
      theme,
      showWatermark,
      fragmentSnapshot: snapshot.map(normalizeFragment),
      ...(exportPath ? { exportPath } : {}),
    };
    const list = [rec, ...this.list()].slice(0, MAX_HISTORY);
    store.set('history', list);
    return rec;
  },

  updateExportPath(id: string, exportPath: string): void {
    const list = this.list();
    const target = list.find((r) => r.id === id);
    if (!target) return;
    target.exportPath = exportPath;
    store.set('history', list);
  },
};

export const settings = {
  get(): UserSettings {
    const raw = store.get('settings') as unknown as LegacySettingsInput | undefined;
    return normalizeSettings(raw);
  },

  patch(partial: Partial<UserSettings>): UserSettings {
    const current = this.get();
    const next = normalizeSettings({
      ...current,
      ...partial,
      hotkeys: {
        ...current.hotkeys,
        ...(partial.hotkeys ?? {}),
      },
    });
    store.set('settings', next);
    return next;
  },
};
