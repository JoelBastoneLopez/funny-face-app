export const N8N_WEBHOOK_URL =
  'https://n8n.joelbastonelopez.com/webhook/funny-face-studio-7f9a2c4e-8b1d-4e3a-9c5f-2026jbl';
export const N8N_STUDIO_KEY = 'jbl-funny-2026';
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
    const res = await fetch(N8N_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-studio-key': N8N_STUDIO_KEY,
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
    console.warn('No se pudo cargar desde Raspberry Pi (n8n), usando caché local:', err);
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
    const res = await fetch(N8N_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-studio-key': N8N_STUDIO_KEY,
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
    return { ok: false, error: json?.error || 'Error desconocido en n8n' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red',
    };
  }
}
