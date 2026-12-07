import { create } from 'zustand';
import type { CardDocument, Fragment, ThemeName, UserSettings } from '../types/schema';
import { DEFAULT_SETTINGS } from '../types/schema';

interface WeaveState {
  basket: Fragment[];
  selected: Set<string>;
  theme: ThemeName;
  settings: UserSettings;
  card: CardDocument | null;
  /** 当前卡片对应的碎片快照（按角标 [n] 顺序） */
  cardFrags: Fragment[];
  streaming: string | null;
  synthError: string | null;
  /** 溯源高亮：画布角标 [n] 对应左栏碎片展示序号（1-based） */
  highlightIndex: number | null;
  hydrate: () => Promise<void>;
  addFragment: (f: Fragment) => void;
  removeFragment: (id: string) => Promise<void>;
  toggleSelect: (id: string) => void;
  selectAll: () => void;
  clearSelection: () => void;
  setTheme: (t: ThemeName) => void;
  startSynth: () => void;
  appendChunk: (c: string) => void;
  finishSynth: (card: CardDocument, frags: Fragment[]) => void;
  failSynth: (err: string) => void;
  setHighlight: (i: number | null) => void;
  loadRecord: (card: CardDocument, frags: Fragment[]) => void;
  patchSettings: (p: Partial<UserSettings>) => Promise<void>;
}

export const useWeaveStore = create<WeaveState>((set) => ({
  basket: [],
  selected: new Set(),
  theme: 'paper',
  settings: DEFAULT_SETTINGS,
  card: null,
  cardFrags: [],
  streaming: null,
  synthError: null,
  highlightIndex: null,

  hydrate: async () => {
    const [basket, s] = await Promise.all([window.snapweave.listBasket(), window.snapweave.getSettings()]);
    set({ basket: basket as Fragment[], settings: s as UserSettings, theme: (s as UserSettings).theme });
  },

  addFragment: (f) =>
    set((st) => {
      const dup = st.basket.findIndex(
        (x) => x.sha1 === f.sha1 && x.source.appName === f.source.appName && !x.archived,
      );
      if (dup >= 0) {
        const basket = [...st.basket];
        basket[dup] = { ...f, id: basket[dup].id };
        return { basket };
      }
      return { basket: [f, ...st.basket] };
    }),

  removeFragment: async (id) => {
    await window.snapweave.removeFragment(id);
    set((st) => ({ basket: st.basket.filter((f) => f.id !== id) }));
  },

  toggleSelect: (id) =>
    set((st) => {
      const s = new Set(st.selected);
      s.has(id) ? s.delete(id) : s.add(id);
      return { selected: s };
    }),
  selectAll: () => set((st) => ({ selected: new Set(st.basket.filter((f) => !f.archived).map((f) => f.id)) })),
  clearSelection: () => set({ selected: new Set() }),

  setTheme: (theme) => set({ theme }),
  startSynth: () => set({ streaming: '', synthError: null, card: null }),
  appendChunk: (c) => set((st) => ({ streaming: (st.streaming ?? '') + c })),
  finishSynth: (card, frags) => set({ card, cardFrags: frags, streaming: null }),
  failSynth: (synthError) => set({ synthError, streaming: null }),
  setHighlight: (highlightIndex) => set({ highlightIndex }),
  loadRecord: (card, frags) => set({ card, cardFrags: frags, streaming: null, synthError: null }),
  patchSettings: async (p) => {
    await window.snapweave.setSettings(p);
    const s = (await window.snapweave.getSettings()) as UserSettings;
    set({ settings: s, theme: s.theme });
  },
}));
