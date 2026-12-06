const STORAGE_ENDPOINT = '/api/storage';
const LOCAL_CACHE_KEY = 'funny_face_studio_state_v2';

export interface SavedSlotState {
  slotIndex: number;
  characterId: string | null;
  photoId: string | null;
  panX: number;
  panY: number;
  scale: number;
  rotation: number;
  flipX?: boolean;
}

export interface SavedSheetState {
  id: string;
  name: string;
  slots: SavedSlotState[];
}

export interface SavedProjectState {
  version: 2;
  activeSheetIdx: number;
  sheets: SavedSheetState[];
}

export interface LoadResult {
  data: SavedProjectState | null;
  updatedAt: string | null;
  source: 'pi3' | 'local' | 'empty';
}

export async function loadProjectFromPi(): Promise<LoadResult> {
  try {
    const res = await fetch(STORAGE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'load' }),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const json = await res.json();
    if (json?.ok && json.data && Array.isArray(json.data.sheets)) {
      try {
        localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(json.data));
      } catch {
        // ignore storage quota errors
      }
      return {
        data: json.data as SavedProjectState,
        updatedAt: json.updatedAt || null,
        source: 'pi3',
      };
    }

    return { data: null, updatedAt: json?.updatedAt || null, source: 'empty' };
  } catch (err) {
    console.warn('No se pudo cargar desde la nube, usando caché local:', err);
    try {
      const raw = localStorage.getItem(LOCAL_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedProjectState;
        if (parsed && Array.isArray(parsed.sheets)) {
          return { data: parsed, updatedAt: null, source: 'local' };
        }
      }
    } catch {
      // ignore parse errors
    }
    return { data: null, updatedAt: null, source: 'empty' };
  }
}

export function saveProjectToLocalCache(state: SavedProjectState): void {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export async function saveProjectToPi(
  state: SavedProjectState
): Promise<{ ok: boolean; updatedAt?: string; error?: string }> {
  saveProjectToLocalCache(state);

  try {
    const res = await fetch(STORAGE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action: 'save', data: state }),
    });

    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }

    const json = await res.json();
    if (json?.ok) {
      return { ok: true, updatedAt: json.updatedAt };
    }
    return { ok: false, error: json?.error || 'Error desconocido al guardar' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red',
    };
  }
}
