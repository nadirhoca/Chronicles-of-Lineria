import { CARD_BY_ID } from '../data';

export const FREE_DUEL_DECKS_STORAGE_KEY = 'chronicles-of-lineria-free-duel-decks-v1';
export const FREE_DUEL_MAX_SAVED_DECKS = 5;

export interface SavedFreeDuelDeck {
  id: string;
  name: string;
  cardIds: string[];
  updatedAt: number;
}

export interface SaveFreeDuelDeckResult {
  ok: boolean;
  decks: SavedFreeDuelDeck[];
  deck?: SavedFreeDuelDeck;
  error?: string;
}

// Headless in-memory fallback for Node/Vitest or restricted iframe contexts
const memoryFallback = new Map<string, string>();

function readRawStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fall back to in-memory storage
  }
  return memoryFallback.get(key) ?? null;
}

function writeRawStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Fall back to in-memory storage
  }
  memoryFallback.set(key, value);
}

function removeRawStorage(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
      return;
    }
  } catch {
    // Fall back to in-memory storage
  }
  memoryFallback.delete(key);
}

function sanitizeSavedDeck(entry: unknown): SavedFreeDuelDeck | null {
  if (!entry || typeof entry !== 'object') return null;
  const raw = entry as Partial<SavedFreeDuelDeck>;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) return null;
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) return null;
  if (!Array.isArray(raw.cardIds)) return null;

  const validCardIds = raw.cardIds.filter(
    (id): id is string => typeof id === 'string' && Boolean(CARD_BY_ID[id])
  );
  if (validCardIds.length === 0) return null;

  return {
    id: raw.id.trim(),
    name: raw.name.trim().slice(0, 32),
    cardIds: validCardIds.slice(0, 10),
    updatedAt: typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}

function persistDecks(decks: SavedFreeDuelDeck[]): void {
  writeRawStorage(FREE_DUEL_DECKS_STORAGE_KEY, JSON.stringify(decks.slice(0, FREE_DUEL_MAX_SAVED_DECKS)));
}

export function loadSavedFreeDuelDecks(): SavedFreeDuelDeck[] {
  const raw = readRawStorage(FREE_DUEL_DECKS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const clean: SavedFreeDuelDeck[] = [];
    for (const item of parsed) {
      const deck = sanitizeSavedDeck(item);
      if (deck && !seen.has(deck.id)) {
        seen.add(deck.id);
        clean.push(deck);
      }
      if (clean.length >= FREE_DUEL_MAX_SAVED_DECKS) break;
    }
    return clean;
  } catch {
    return [];
  }
}

export function saveFreeDuelDeck(
  name: string,
  cardIds: string[],
  overwriteId?: string
): SaveFreeDuelDeckResult {
  const existing = loadSavedFreeDuelDecks();
  const cleanName = name.trim().slice(0, 32) || `Custom Deck ${existing.length + 1}`;
  const cleanCardIds = cardIds.filter((id) => Boolean(CARD_BY_ID[id])).slice(0, 10);

  if (cleanCardIds.length === 0) {
    return {
      ok: false,
      decks: existing,
      error: 'Add at least one card before saving a deck.',
    };
  }

  const now = Date.now();

  if (overwriteId) {
    const idx = existing.findIndex((d) => d.id === overwriteId);
    if (idx >= 0) {
      const updated: SavedFreeDuelDeck = {
        ...existing[idx],
        name: cleanName,
        cardIds: cleanCardIds,
        updatedAt: now,
      };
      const next = [...existing];
      next[idx] = updated;
      persistDecks(next);
      return { ok: true, decks: next, deck: updated };
    }
  }

  if (existing.length >= FREE_DUEL_MAX_SAVED_DECKS) {
    return {
      ok: false,
      decks: existing,
      error: `All ${FREE_DUEL_MAX_SAVED_DECKS} custom deck slots are full. Overwrite or delete a slot first.`,
    };
  }

  const newDeck: SavedFreeDuelDeck = {
    id: `fd_deck_${now}_${existing.length + 1}`,
    name: cleanName,
    cardIds: cleanCardIds,
    updatedAt: now,
  };
  const next = [...existing, newDeck];
  persistDecks(next);
  return { ok: true, decks: next, deck: newDeck };
}

export function renameFreeDuelDeck(id: string, newName: string): SavedFreeDuelDeck[] {
  const trimmed = newName.trim().slice(0, 32);
  const existing = loadSavedFreeDuelDecks();
  if (!trimmed) return existing;

  const next = existing.map((deck) =>
    deck.id === id ? { ...deck, name: trimmed, updatedAt: Date.now() } : deck
  );
  persistDecks(next);
  return next;
}

export function deleteFreeDuelDeck(id: string): SavedFreeDuelDeck[] {
  const existing = loadSavedFreeDuelDecks();
  const next = existing.filter((deck) => deck.id !== id);
  persistDecks(next);
  return next;
}

export function resetSavedFreeDuelDecks(): void {
  removeRawStorage(FREE_DUEL_DECKS_STORAGE_KEY);
}
