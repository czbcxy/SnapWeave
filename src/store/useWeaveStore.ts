import { create } from 'zustand';
import type {
  CardDocument,
  Fragment,
  PasteRuntimeState,
  TemplateKind,
  ThemeName,
  UserSettings,
} from '../types/schema';
import { DEFAULT_SETTINGS } from '../types/schema';

const DEFAULT_RUNTIME: PasteRuntimeState = {
  collectMode: DEFAULT_SETTINGS.collectMode,
  pasteMode: DEFAULT_SETTINGS.pasteMode,
  queueOrder: DEFAULT_SETTINGS.queueOrder,
  burstSeparator: DEFAULT_SETTINGS.burstSeparator,
  cycleCursorId: null,
  burstRunning: false,
  burstProgress: null,
};

let runtimeListenerBound = false;
let hydratedOnce = false;

export type CardInlineUpdater =
  | ((prev: CardDocument) => CardDocument)
  | Partial<CardDocument>;

interface WeaveState {
  basket: Fragment[];
  selected: Set<string>;
  theme: ThemeName;
  settings: UserSettings;
  runtime: PasteRuntimeState;
  card: CardDocument | null;
  /** 当前卡片对应的碎片快照（按角标 [n] 顺序） */
  cardFrags: Fragment[];
  /** 无损缓存同批碎片在不同模板下的合成结果 */
  templateCache: Partial<Record<TemplateKind, CardDocument>>;
  streaming: string | null;
  synthError: string | null;
  /** 溯源高亮：画布角标 [n] 对应左栏碎片展示序号（1-based） */
  highlightIndex: number | null;

  hydrate: () => Promise<void>;
  addFragment: (f: Fragment) => void;
  addManualFragment: (text: string) => Promise<Fragment>;
  removeFragment: (id: string) => Promise<void>;
  togglePin: (id: string) => Promise<void>;
  updateFragmentText: (id: string, text: string) => Promise<void>;
  reorderBasket: (orderedIds: string[]) => Promise<void>;
  clearBasket: () => Promise<string[]>;
  undoClearBasket: (ids: string[]) => Promise<void>;
  toggleSelect: (id: string) => void;
  selectAll: () => void;
  clearSelection: () => void;
  setTheme: (t: ThemeName) => void;
  setRuntime: (runtime: PasteRuntimeState) => void;
  setCollectMode: (on: boolean) => Promise<void>;
  startSynth: () => void;
  appendChunk: (c: string) => void;
  finishSynth: (card: CardDocument, frags: Fragment[]) => void;
  failSynth: (err: string) => void;
  setHighlight: (i: number | null) => void;
  switchCachedTemplate: (template: TemplateKind) => boolean;
  updateCardInline: (updater: CardInlineUpdater) => void;
  loadRecord: (card: CardDocument, frags: Fragment[]) => void;
  patchSettings: (p: Partial<UserSettings>) => Promise<void>;
}

export const useWeaveStore = create<WeaveState>((set, get) => ({
  basket: [],
  selected: new Set(),
  theme: DEFAULT_SETTINGS.theme,
  settings: DEFAULT_SETTINGS,
  runtime: DEFAULT_RUNTIME,
  card: null,
  cardFrags: [],
  templateCache: {},
  streaming: null,
  synthError: null,
  highlightIndex: null,

  hydrate: async () => {
    if (!runtimeListenerBound && typeof window !== 'undefined' && window.snapweave?.onRuntimeState) {
      runtimeListenerBound = true;
      window.snapweave.onRuntimeState((nextRuntime) => {
        set({ runtime: nextRuntime });
      });
    }

    const [basket, settings, runtime] = await Promise.all([
      window.snapweave.getBasket(),
      window.snapweave.getSettings(),
      window.snapweave.getRuntimeState(),
    ]);

    set((st) => {
      const nextTheme = !hydratedOnce || settings.theme !== st.settings.theme ? settings.theme : st.theme;
      hydratedOnce = true;
      const activeIds = new Set(basket.filter((f) => !f.archived).map((f) => f.id));
      const nextSelected = new Set([...st.selected].filter((id) => activeIds.has(id)));
      return {
        basket,
        settings,
        runtime,
        theme: nextTheme,
        selected: nextSelected,
      };
    });
  },

  addFragment: (f) =>
    set((st) => {
      const dupIdx = st.basket.findIndex((x) => !x.archived && x.sha1 === f.sha1);
      if (dupIdx >= 0) {
        const basket = [...st.basket];
        basket[dupIdx] = {
          ...basket[dupIdx],
          ...f,
          id: basket[dupIdx].id,
          pastedAt: null,
        };
        return { basket };
      }
      return { basket: [...st.basket, f] };
    }),

  addManualFragment: async (text) => {
    const frag = await window.snapweave.addManualFragment(text);
    get().addFragment(frag);
    return frag;
  },

  removeFragment: async (id) => {
    await window.snapweave.removeFragment(id);
    set((st) => {
      const nextSelected = new Set(st.selected);
      const wasSelected = nextSelected.delete(id);
      const clearCache = wasSelected || st.selected.size === 0;
      return {
        basket: st.basket.filter((f) => f.id !== id),
        selected: nextSelected,
        ...(clearCache ? { templateCache: {} } : {}),
      };
    });
  },

  togglePin: async (id) => {
    const target = get().basket.find((f) => f.id === id);
    if (!target) return;
    const nextPinned = !target.pinned;
    const updated = await window.snapweave.updateFragment(id, { pinned: nextPinned });
    set((st) => ({
      basket: st.basket.map((f) =>
        f.id === id ? (updated ?? { ...f, pinned: nextPinned }) : f,
      ),
    }));
  },

  updateFragmentText: async (id, text) => {
    const updated = await window.snapweave.updateFragment(id, { text });
    set((st) => ({
      basket: st.basket.map((f) => (f.id === id ? (updated ?? { ...f, text }) : f)),
      templateCache: {},
    }));
  },

  reorderBasket: async (orderedIds) => {
    const next = await window.snapweave.reorderBasket(orderedIds);
    set({ basket: next, templateCache: {} });
  },

  clearBasket: async () => {
    const { archivedIds } = await window.snapweave.clearBasket();
    const archivedSet = new Set(archivedIds);
    set((st) => ({
      basket: st.basket.filter((f) => !archivedSet.has(f.id)),
      selected: new Set(),
      templateCache: {},
    }));
    return archivedIds;
  },

  undoClearBasket: async (ids) => {
    await window.snapweave.undoClearBasket(ids);
    await get().hydrate();
  },

  toggleSelect: (id) =>
    set((st) => {
      const next = new Set(st.selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { selected: next, templateCache: {} };
    }),

  selectAll: () =>
    set((st) => ({
      selected: new Set(st.basket.filter((f) => !f.archived).map((f) => f.id)),
      templateCache: {},
    })),

  clearSelection: () => set({ selected: new Set(), templateCache: {} }),

  setTheme: (theme) => set({ theme }),
  setRuntime: (runtime) => set({ runtime }),

  setCollectMode: async (on) => {
    await window.snapweave.setCollectMode(on);
    const runtime = await window.snapweave.getRuntimeState();
    set((st) => ({
      runtime,
      settings: { ...st.settings, collectMode: on },
    }));
  },

  startSynth: () => set({ streaming: '', synthError: null }),
  appendChunk: (c) => set((st) => ({ streaming: (st.streaming ?? '') + c })),
  finishSynth: (card, frags) =>
    set((st) => ({
      card,
      cardFrags: frags,
      streaming: null,
      synthError: null,
      templateCache: {
        ...st.templateCache,
        [card.template]: card,
      },
    })),
  failSynth: (synthError) => set({ synthError, streaming: null }),
  setHighlight: (highlightIndex) => set({ highlightIndex }),

  switchCachedTemplate: (template) => {
    const cached = get().templateCache[template];
    if (!cached) return false;
    set({ card: cached, streaming: null, synthError: null });
    return true;
  },

  updateCardInline: (updater) =>
    set((st) => {
      if (!st.card) return st;
      const nextCard = typeof updater === 'function' ? updater(st.card) : { ...st.card, ...updater };
      return {
        card: nextCard,
        templateCache: {
          ...st.templateCache,
          [nextCard.template]: nextCard,
        },
      };
    }),

  loadRecord: (card, frags) =>
    set({
      card,
      cardFrags: frags,
      streaming: null,
      synthError: null,
      templateCache: { [card.template]: card },
    }),

  patchSettings: async (p) => {
    const nextSettings = await window.snapweave.setSettings(p);
    const runtime = await window.snapweave.getRuntimeState();
    set({
      settings: nextSettings,
      theme: nextSettings.theme,
      runtime,
    });
  },
}));
