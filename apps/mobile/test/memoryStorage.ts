const items = new Map<string, string>();

export default {
  getItem: async (k: string) => items.get(k) ?? null,
  setItem: async (k: string, v: string) => void items.set(k, v),
  removeItem: async (k: string) => void items.delete(k),
};
