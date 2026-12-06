'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Stage,
  Layer,
  Image as KonvaImage,
  Group,
  Circle,
  Transformer,
  Rect,
  Line,
  Text as KonvaText,
} from 'react-konva';
import * as faceapi from 'face-api.js';
import Konva from 'konva';
import {
  Upload,
  Sparkles,
  Download,
  Plus,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  HelpCircle,
  X,
  ChevronRight,
  ChevronLeft,
  Check,
  Info,
  Crosshair,
  Trash2,
  Layers,
  Image as ImageIcon,
  Loader2,
  Cloud,
  CloudOff,
  RefreshCw,
  UserMinus,
  Save,
  Undo2,
  Redo2,
  FileText,
  FlipHorizontal2,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import {
  loadProjectFromPi,
  saveProjectToPi,
  saveProjectToLocalCache,
  SavedProjectState,
} from '@/lib/piStorage';

// ============================================================================
// CONFIGURACIÓN DE ARCHIVOS PRECARGADOS Y GRILLA FIJA 4×3
// ============================================================================
const PRELOADED_TEMPLATES = [
  './templates/plantilla-1.png',
  './templates/plantilla-2.png',
  './templates/plantilla-3.png',
  './templates/plantilla-4.png',
  './templates/plantilla-5.png',
  './templates/plantilla-6.png',
  './templates/plantilla-7.png',
];

const PRELOADED_FACES = [
  './faces/persona-01.jpg',
  './faces/persona-02.jpg',
  './faces/persona-03.jpg',
  './faces/persona-04.jpg',
  './faces/persona-05.jpg',
  './faces/persona-06.jpg',
  './faces/persona-07.jpg',
  './faces/persona-08.jpg',
  './faces/persona-09.jpg',
  './faces/persona-10.jpg',
  './faces/persona-11.jpg',
  './faces/persona-12.jpg',
  './faces/persona-13.jpg',
  './faces/persona-14.jpg',
  './faces/persona-15.jpg',
  './faces/persona-16.jpg',
  './faces/persona-17.jpg',
];

const SHEET_WIDTH = 4964;
const SHEET_HEIGHT = 7020;
const GRID_COLS = 3;
const GRID_ROWS = 4;
const TOTAL_SLOTS = GRID_COLS * GRID_ROWS; // 12
const CELL_W = SHEET_WIDTH / GRID_COLS;
const CELL_H = SHEET_HEIGHT / GRID_ROWS;

interface CharacterItem {
  id: string;
  templateIndex: number;
  templateName: string;
  cellIndex: number;
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
  thumbUrl: string;
  holeX: number;
  holeY: number;
  holeR: number;
}

interface GridSlot {
  slotIndex: number;
  characterId: string | null;
  photoId: string | null;
  faceCenterX: number;
  faceCenterY: number;
  panX: number;
  panY: number;
  scale: number;
  rotation: number;
  flipX: boolean;
}

interface AssemblySheet {
  id: string;
  name: string;
  slots: GridSlot[];
}

interface UploadedPhoto {
  id: string;
  name: string;
  url: string;
  img: HTMLImageElement;
  faceBox?: { x: number; y: number; width: number; height: number; angle: number };
}

interface LoadingState {
  models: boolean;
  preloading: boolean;
  templates: { active: boolean; current: number; total: number };
  photos: { active: boolean; current: number; total: number };
  autoFill: boolean;
  exporting: boolean;
}

type SyncStatus = 'idle' | 'loading' | 'saving' | 'saved' | 'error' | 'local';

const TUTORIAL_STEPS = [
  {
    title: '1. Galería de personajes recortados',
    description:
      'En el panel izquierdo tenés todos los personajes recortados de tus plantillas. Arrastrá cualquier personaje hacia uno de los 12 casilleros de la hoja central.',
    tip: 'También podés hacer doble clic en un personaje para ubicarlo en el primer casillero libre.',
  },
  {
    title: '2. Rostros con alineación por IA',
    description:
      'En el panel derecho tenés las 17 fotos precargadas. Arrastrá una foto encima de cualquier personaje ya colocado para que la IA encuadre su rostro automáticamente.',
    tip: 'Con "Auto-completar hoja" podés llenar y encuadrar toda la hoja activa en un solo clic.',
  },
  {
    title: '3. Guardado compartido en la nube',
    description:
      'Cada cambio en tus hojas, personajes y ajustes de pivote se guarda en la nube para continuar desde cualquier PC.',
    tip: 'Usá "+ Nueva Hoja" arriba para armar tantas planillas 4×3 como necesites y exportá cada una en PNG 1:1 o todas en PDF.',
  },
];

function createEmptySlots(): GridSlot[] {
  return Array.from({ length: TOTAL_SLOTS }, (_, idx) => ({
    slotIndex: idx,
    characterId: null,
    photoId: null,
    faceCenterX: 0,
    faceCenterY: 0,
    panX: 0,
    panY: 0,
    scale: 1,
    rotation: 0,
    flipX: false,
  }));
}

function createEmptySheet(number: number): AssemblySheet {
  return {
    id: `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `Hoja ${number}`,
    slots: createEmptySlots(),
  };
}

function getCharacterSlotLayout(
  char: CharacterItem,
  cellX: number,
  cellY: number
) {
  const fitScale = Math.min(
    (CELL_W * 0.94) / char.width,
    (CELL_H * 0.94) / char.height,
    1
  );
  const drawW = char.width * fitScale;
  const drawH = char.height * fitScale;
  const drawX = cellX + (CELL_W - drawW) / 2;
  const drawY = cellY + (CELL_H - drawH) / 2;
  const holeAbsX = drawX + char.holeX * fitScale;
  const holeAbsY = drawY + char.holeY * fitScale;
  const holeAbsR = char.holeR * fitScale;
  return { fitScale, drawW, drawH, drawX, drawY, holeAbsX, holeAbsY, holeAbsR };
}

export default function FaceEditor() {
  const [aiReady, setAiReady] = useState(false);
  const [status, setStatus] = useState('Iniciando estudio...');

  const [loading, setLoading] = useState<LoadingState>({
    models: true,
    preloading: true,
    templates: { active: false, current: 0, total: 0 },
    photos: { active: false, current: 0, total: 0 },
    autoFill: false,
    exporting: false,
  });

  const [characters, setCharacters] = useState<CharacterItem[]>([]);
  const [templateFilter, setTemplateFilter] = useState<number | 'all'>('all');
  const [sheets, setSheets] = useState<AssemblySheet[]>([createEmptySheet(1)]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);

  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [draggedCharId, setDraggedCharId] = useState<string | null>(null);
  const [draggedPhotoId, setDraggedPhotoId] = useState<string | null>(null);
  const [hoverSlotIdx, setHoverSlotIdx] = useState<number | null>(null);

  const [syncStatus, setSyncStatus] = useState<SyncStatus>('loading');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [syncErrorMsg, setSyncErrorMsg] = useState<string | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const [showTutorial, setShowTutorial] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [showNotesModal, setShowNotesModal] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState<'none' | 'characters' | 'photos'>('none');

  const [stageScale, setStageScale] = useState(0.1);
  const [stagePos, setStagePos] = useState({ x: 80, y: 24 });
  const [canvasSize, setCanvasSize] = useState({ width: 800, height: 700 });

  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const activeGroupRef = useRef<Konva.Group>(null);
  const pivotDotRef = useRef<Konva.Circle>(null);
  const hasBootstrappedRef = useRef(false);
  const isHydratedFromPiRef = useRef(false);
  const historyRef = useRef<Array<{ sheets: AssemblySheet[]; activeSheetIdx: number }>>([]);
  const historyIdxRef = useRef(-1);
  const isApplyingHistoryRef = useRef(false);

  const activeSheet = sheets[activeSheetIdx] || sheets[0] || null;
  const selectedSlot =
    selectedSlotIdx !== null && activeSheet
      ? activeSheet.slots[selectedSlotIdx] || null
      : null;
  const selectedCharacter =
    selectedSlot?.characterId
      ? characters.find((c) => c.id === selectedSlot.characterId) || null
      : null;

  const isAnyBusy =
    loading.preloading ||
    loading.templates.active ||
    loading.photos.active ||
    loading.autoFill ||
    loading.exporting;

  useEffect(() => {
    const seen = localStorage.getItem('funny_face_studio_preloaded_v2');
    if (!seen) {
      setShowTutorial(true);
    }
  }, []);

  const closeTutorial = () => {
    localStorage.setItem('funny_face_studio_preloaded_v2', 'true');
    setShowTutorial(false);
    setTutorialStep(0);
  };

  useEffect(() => {
    const updateSize = () => {
      if (window.innerWidth >= 1024) {
        // Desktop: Left sidebar 320px + Right sidebar 288px = 608px
        setCanvasSize({
          width: Math.max(300, window.innerWidth - 608),
          height: Math.max(300, window.innerHeight - 88),
        });
      } else {
        // Mobile/Tablet: full width, minus mobile header (64px) + sheet strip (48px) + bottom bar (64px)
        setCanvasSize({
          width: Math.max(280, window.innerWidth),
          height: Math.max(260, window.innerHeight - 176),
        });
      }
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  const loadImage = (src: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = src;
    });

  // Extrae los 12 personajes detectando las islas reales de píxeles para evitar cortes
  function extractCharactersFromTemplate(
    img: HTMLImageElement,
    templateIndex: number,
    templateName: string
  ): CharacterItem[] {
    const items: CharacterItem[] = [];
    const DS = 8; // Downsample 8x para detectar bounding boxes en <15ms
    const sw = Math.max(1, Math.floor(img.width / DS));
    const sh = Math.max(1, Math.floor(img.height / DS));

    const dsCanvas = document.createElement('canvas');
    dsCanvas.width = sw;
    dsCanvas.height = sh;
    const dsCtx = dsCanvas.getContext('2d')!;
    dsCtx.drawImage(img, 0, 0, sw, sh);
    const dsData = dsCtx.getImageData(0, 0, sw, sh).data;

    const isNonWhite = (idx: number) => {
      const p = idx * 4;
      if (dsData[p + 3] < 30) return false;
      return dsData[p] < 240 || dsData[p + 1] < 240 || dsData[p + 2] < 240;
    };

    const dsVisited = new Uint8Array(sw * sh);
    const cellBoxes: Array<{
      minX: number;
      minY: number;
      maxX: number;
      maxY: number;
    } | null> = Array(TOTAL_SLOTS).fill(null);

    const dsCellW = sw / GRID_COLS;
    const dsCellH = sh / GRID_ROWS;

    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const startIdx = y * sw + x;
        if (!dsVisited[startIdx] && isNonWhite(startIdx)) {
          let minX = x,
            maxX = x,
            minY = y,
            maxY = y,
            sumX = 0,
            sumY = 0,
            count = 0;
          const queue = [startIdx];
          dsVisited[startIdx] = 1;

          while (queue.length > 0) {
            const cur = queue.pop()!;
            const cx = cur % sw;
            const cy = Math.floor(cur / sw);
            count++;
            sumX += cx;
            sumY += cy;
            if (cx < minX) minX = cx;
            if (cx > maxX) maxX = cx;
            if (cy < minY) minY = cy;
            if (cy > maxY) maxY = cy;

            if (cx + 1 < sw && !dsVisited[cur + 1] && isNonWhite(cur + 1)) {
              dsVisited[cur + 1] = 1;
              queue.push(cur + 1);
            }
            if (cx - 1 >= 0 && !dsVisited[cur - 1] && isNonWhite(cur - 1)) {
              dsVisited[cur - 1] = 1;
              queue.push(cur - 1);
            }
            if (cy + 1 < sh && !dsVisited[cur + sw] && isNonWhite(cur + sw)) {
              dsVisited[cur + sw] = 1;
              queue.push(cur + sw);
            }
            if (cy - 1 >= 0 && !dsVisited[cur - sw] && isNonWhite(cur - sw)) {
              dsVisited[cur - sw] = 1;
              queue.push(cur - sw);
            }
          }

          if (count < 12) continue;

          const centerX = sumX / count;
          const centerY = sumY / count;
          const col = Math.min(GRID_COLS - 1, Math.max(0, Math.floor(centerX / dsCellW)));
          const row = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor(centerY / dsCellH)));
          const cellIndex = row * GRID_COLS + col;

          const existing = cellBoxes[cellIndex];
          if (!existing) {
            cellBoxes[cellIndex] = { minX, minY, maxX, maxY };
          } else {
            existing.minX = Math.min(existing.minX, minX);
            existing.minY = Math.min(existing.minY, minY);
            existing.maxX = Math.max(existing.maxX, maxX);
            existing.maxY = Math.max(existing.maxY, maxY);
          }
        }
      }
    }

    const PAD = 18;
    for (let cellIndex = 0; cellIndex < TOTAL_SLOTS; cellIndex++) {
      const box = cellBoxes[cellIndex];
      if (!box) continue;

      const sx = Math.max(0, box.minX * DS - PAD);
      const sy = Math.max(0, box.minY * DS - PAD);
      const ex = Math.min(img.width, (box.maxX + 1) * DS + PAD);
      const ey = Math.min(img.height, (box.maxY + 1) * DS + PAD);
      const cw = Math.max(10, ex - sx);
      const ch = Math.max(10, ey - sy);

      const cellCanvas = document.createElement('canvas');
      cellCanvas.width = cw;
      cellCanvas.height = ch;
      const ctx = cellCanvas.getContext('2d')!;
      ctx.drawImage(img, sx, sy, cw, ch, 0, 0, cw, ch);

      const imgData = ctx.getImageData(0, 0, cw, ch);
      const data = imgData.data;

      let hasAlphaHoles = false;
      for (let i = 3; i < data.length; i += 40) {
        if (data[i] < 50) {
          hasAlphaHoles = true;
          break;
        }
      }

      const isHole = (idx: number) => {
        const p = idx * 4;
        if (hasAlphaHoles) return data[p + 3] < 50;
        return data[p] < 25 && data[p + 1] < 25 && data[p + 2] < 25;
      };

      if (!hasAlphaHoles) {
        for (let i = 0; i < cw * ch; i++) {
          if (isHole(i)) data[i * 4 + 3] = 0;
        }
        ctx.putImageData(imgData, 0, 0);
      }

      const visited = new Uint8Array(cw * ch);
      let bestHole: { x: number; y: number; r: number; area: number } | null = null;

      for (let y = 0; y < ch; y += 4) {
        for (let x = 0; x < cw; x += 4) {
          const idx = y * cw + x;
          if (!visited[idx] && isHole(idx)) {
            let minX = x,
              maxX = x,
              minY = y,
              maxY = y,
              count = 0;
            const queue = [[x, y]];
            visited[idx] = 1;

            while (queue.length > 0) {
              const [cx, cy] = queue.pop()!;
              count++;
              if (cx < minX) minX = cx;
              if (cx > maxX) maxX = cx;
              if (cy < minY) minY = cy;
              if (cy > maxY) maxY = cy;

              const neighbors = [
                [cx + 2, cy],
                [cx - 2, cy],
                [cx, cy + 2],
                [cx, cy - 2],
              ];
              for (const [nx, ny] of neighbors) {
                if (nx >= 0 && nx < cw && ny >= 0 && ny < ch) {
                  const nIdx = ny * cw + nx;
                  if (!visited[nIdx] && isHole(nIdx)) {
                    visited[nIdx] = 1;
                    queue.push([nx, ny]);
                  }
                }
              }
            }

            const bw = maxX - minX;
            const bh = maxY - minY;
            if (
              bw > cw * 0.1 &&
              bh > cw * 0.1 &&
              Math.abs(bw - bh) < bw * 0.45
            ) {
              if (!bestHole || count > bestHole.area) {
                bestHole = {
                  x: (minX + maxX) / 2,
                  y: (minY + maxY) / 2,
                  r: (Math.max(bw, bh) / 2) * 1.15,
                  area: count,
                };
              }
            }
          }
        }
      }

      const holeX = bestHole ? bestHole.x : cw * 0.5;
      const holeY = bestHole ? bestHole.y : ch * 0.28;
      const holeR = bestHole ? bestHole.r : cw * 0.16;

      const thumbCanvas = document.createElement('canvas');
      const thumbW = 160;
      const thumbH = Math.round((ch / cw) * thumbW);
      thumbCanvas.width = thumbW;
      thumbCanvas.height = thumbH;
      const tCtx = thumbCanvas.getContext('2d')!;
      tCtx.fillStyle = '#ffffff';
      tCtx.fillRect(0, 0, thumbW, thumbH);
      tCtx.drawImage(cellCanvas, 0, 0, thumbW, thumbH);

      items.push({
        id: `tpl-${templateIndex}-cell-${cellIndex}`,
        templateIndex,
        templateName,
        cellIndex,
        width: cw,
        height: ch,
        canvas: cellCanvas,
        thumbUrl: thumbCanvas.toDataURL('image/jpeg', 0.82),
        holeX,
        holeY,
        holeR,
      });
    }

    return items;
  }

  const fitPhotoToSlot = (char: CharacterItem, photo: UploadedPhoto): Partial<GridSlot> => {
    const { holeAbsR } = getCharacterSlotLayout(char, 0, 0);
    if (photo.faceBox) {
      const targetDiameter = holeAbsR * 1.85;
      const faceSize = Math.max(photo.faceBox.width, photo.faceBox.height);
      const scale = targetDiameter / faceSize;
      return {
        photoId: photo.id,
        faceCenterX: photo.faceBox.x,
        faceCenterY: photo.faceBox.y,
        panX: 0,
        panY: 0,
        scale,
        rotation: photo.faceBox.angle,
        flipX: false,
      };
    } else {
      const scale = (holeAbsR * 2.2) / Math.min(photo.img.width, photo.img.height);
      return {
        photoId: photo.id,
        faceCenterX: photo.img.width / 2,
        faceCenterY: photo.img.height * 0.35,
        panX: 0,
        panY: 0,
        scale,
        rotation: 0,
        flipX: false,
      };
    }
  };

  const serializeState = useCallback(
    (currentSheets: AssemblySheet[], currentIdx: number): SavedProjectState => ({
      version: 2,
      activeSheetIdx: currentIdx,
      sheets: currentSheets.map((s) => ({
        id: s.id,
        name: s.name,
        slots: s.slots.map((sl) => ({
          slotIndex: sl.slotIndex,
          characterId: sl.characterId,
          photoId: sl.photoId,
          panX: Number(sl.panX.toFixed(2)),
          panY: Number(sl.panY.toFixed(2)),
          scale: Number(sl.scale.toFixed(4)),
          rotation: Number(sl.rotation.toFixed(2)),
          flipX: Boolean(sl.flipX),
        })),
      })),
    }),
    []
  );

  const hydrateState = useCallback(
    (
      saved: SavedProjectState,
      loadedChars: CharacterItem[],
      loadedPhotos: UploadedPhoto[]
    ): { sheets: AssemblySheet[]; activeIdx: number } => {
      const rebuiltSheets: AssemblySheet[] = saved.sheets.map((s, sIdx) => {
        const slots = createEmptySlots();
        for (const savedSlot of s.slots || []) {
          const idx = savedSlot.slotIndex;
          if (idx < 0 || idx >= TOTAL_SLOTS) continue;
          const char = savedSlot.characterId
            ? loadedChars.find((c) => c.id === savedSlot.characterId)
            : undefined;
          const photo = savedSlot.photoId
            ? loadedPhotos.find((p) => p.id === savedSlot.photoId)
            : undefined;

          slots[idx] = {
            slotIndex: idx,
            characterId: char ? char.id : null,
            photoId: photo ? photo.id : null,
            faceCenterX: photo?.faceBox?.x ?? (photo ? photo.img.width / 2 : 0),
            faceCenterY: photo?.faceBox?.y ?? (photo ? photo.img.height * 0.35 : 0),
            panX: savedSlot.panX ?? 0,
            panY: savedSlot.panY ?? 0,
            scale: savedSlot.scale ?? 1,
            rotation: savedSlot.rotation ?? 0,
            flipX: Boolean(savedSlot.flipX),
          };
        }
        return {
          id: s.id || `sheet-restored-${sIdx}`,
          name: s.name || `Hoja ${sIdx + 1}`,
          slots,
        };
      });

      const validIdx = Math.min(
        Math.max(0, saved.activeSheetIdx || 0),
        Math.max(0, rebuiltSheets.length - 1)
      );

      return {
        sheets: rebuiltSheets.length > 0 ? rebuiltSheets : [createEmptySheet(1)],
        activeIdx: validIdx,
      };
    },
    []
  );

  const cloneSheetsSnapshot = useCallback(
    (list: AssemblySheet[]): AssemblySheet[] =>
      list.map((s) => ({
        ...s,
        slots: s.slots.map((sl) => ({ ...sl })),
      })),
    []
  );

  // Historial Deshacer/Rehacer + respaldo local inmediato al editar
  useEffect(() => {
    if (!isHydratedFromPiRef.current) return;

    if (isApplyingHistoryRef.current) {
      isApplyingHistoryRef.current = false;
    } else {
      const snapshot = {
        sheets: cloneSheetsSnapshot(sheets),
        activeSheetIdx,
      };
      if (historyIdxRef.current === -1) {
        historyRef.current = [snapshot];
        historyIdxRef.current = 0;
        setCanUndo(false);
        setCanRedo(false);
        return;
      }
      const nextHistory = historyRef.current.slice(0, historyIdxRef.current + 1);
      nextHistory.push(snapshot);
      if (nextHistory.length > 50) nextHistory.shift();
      historyRef.current = nextHistory;
      historyIdxRef.current = nextHistory.length - 1;
      setCanUndo(historyIdxRef.current > 0);
      setCanRedo(false);
    }

    setHasUnsavedChanges(true);
    saveProjectToLocalCache(serializeState(sheets, activeSheetIdx));
  }, [sheets, activeSheetIdx, serializeState, cloneSheetsSnapshot]);

  const handleUndo = useCallback(() => {
    if (historyIdxRef.current <= 0) return;
    historyIdxRef.current -= 1;
    const snap = historyRef.current[historyIdxRef.current];
    isApplyingHistoryRef.current = true;
    setSheets(cloneSheetsSnapshot(snap.sheets));
    setActiveSheetIdx(snap.activeSheetIdx);
    setSelectedSlotIdx(null);
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(historyIdxRef.current < historyRef.current.length - 1);
    setStatus('Deshacer aplicado');
  }, [cloneSheetsSnapshot]);

  const handleRedo = useCallback(() => {
    if (historyIdxRef.current >= historyRef.current.length - 1) return;
    historyIdxRef.current += 1;
    const snap = historyRef.current[historyIdxRef.current];
    isApplyingHistoryRef.current = true;
    setSheets(cloneSheetsSnapshot(snap.sheets));
    setActiveSheetIdx(snap.activeSheetIdx);
    setSelectedSlotIdx(null);
    setCanUndo(historyIdxRef.current > 0);
    setCanRedo(historyIdxRef.current < historyRef.current.length - 1);
    setStatus('Rehacer aplicado');
  }, [cloneSheetsSnapshot]);

  // Advertir al cerrar o recargar si hay cambios sin guardar en la Pi3
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const handleManualSync = async () => {
    setSyncStatus('saving');
    const payload = serializeState(sheets, activeSheetIdx);
    const res = await saveProjectToPi(payload);
    if (res.ok) {
      setSyncStatus('saved');
      setHasUnsavedChanges(false);
      setLastSavedAt(res.updatedAt || new Date().toISOString());
      setSyncErrorMsg(null);
      setStatus('Cambios guardados');
    } else {
      setSyncStatus('error');
      setSyncErrorMsg(res.error || 'Error de conexión');
      setStatus('Sin conexión (respaldo local activo)');
    }
  };

  // Inicialización del estudio
  useEffect(() => {
    if (hasBootstrappedRef.current) return;
    hasBootstrappedRef.current = true;

    const initStudio = async () => {
      try {
        setStatus('Descargando modelos de IA facial...');
        const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';
        await Promise.all([
          faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        ]);
        setAiReady(true);
        setLoading((prev) => ({ ...prev, models: false }));

        // 1. Recortar personajes de las plantillas precargadas
        const loadedChars: CharacterItem[] = [];
        for (let i = 0; i < PRELOADED_TEMPLATES.length; i++) {
          setStatus(`Recortando personajes de plantilla ${i + 1}...`);
          await new Promise((r) => setTimeout(r, 15));
          try {
            const img = await loadImage(PRELOADED_TEMPLATES[i]);
            const extracted = extractCharactersFromTemplate(
              img,
              i,
              `Planilla ${i + 1}`
            );
            loadedChars.push(...extracted);
            setCharacters([...loadedChars]);
          } catch {
            // Plantilla opcional no encontrada
          }
        }

        // Centrar hoja 4x3 en el workspace
        const isDesktop = window.innerWidth >= 1024;
        const availW = isDesktop
          ? Math.max(300, window.innerWidth - 608)
          : Math.max(280, window.innerWidth);
        const availH = isDesktop
          ? Math.max(300, window.innerHeight - 148)
          : Math.max(260, window.innerHeight - 210);
        const fitScale = Math.min(availH / SHEET_HEIGHT, (availW - 32) / SHEET_WIDTH, 0.25);
        setStageScale(fitScale);
        setStagePos({
          x: Math.max(16, (availW - SHEET_WIDTH * fitScale) / 2),
          y: Math.max(16, (availH + 20 - SHEET_HEIGHT * fitScale) / 2),
        });

        // 2. Analizar rostros precargados
        const loadedPhotos: UploadedPhoto[] = [];
        setLoading((prev) => ({
          ...prev,
          photos: { active: true, current: 0, total: PRELOADED_FACES.length },
        }));

        for (let i = 0; i < PRELOADED_FACES.length; i++) {
          setLoading((prev) => ({
            ...prev,
            photos: { active: true, current: i + 1, total: PRELOADED_FACES.length },
          }));
          setStatus(`Analizando rostro ${i + 1} de ${PRELOADED_FACES.length}...`);

          try {
            const url = PRELOADED_FACES[i];
            const img = await loadImage(url);
            let faceBox: UploadedPhoto['faceBox'] = undefined;

            const options = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.35 });
            const detection = await faceapi.detectSingleFace(img, options).withFaceLandmarks();

            if (detection) {
              const box = detection.detection.box;
              const leftEye = detection.landmarks.getLeftEye();
              const rightEye = detection.landmarks.getRightEye();
              const nose = detection.landmarks.getNose();

              const eyeCenterX = (leftEye[0].x + rightEye[3].x) / 2;
              const eyeCenterY = (leftEye[0].y + rightEye[3].y) / 2;
              const noseBridge = nose[1] || { x: eyeCenterX, y: eyeCenterY + box.height * 0.1 };
              const angleRad = Math.atan2(
                rightEye[3].y - leftEye[0].y,
                rightEye[3].x - leftEye[0].x
              );

              faceBox = {
                x: (eyeCenterX + noseBridge.x) / 2,
                y: (eyeCenterY + noseBridge.y) / 2,
                width: box.width,
                height: box.height,
                angle: -(angleRad * 180) / Math.PI,
              };
            }

            const photoObj: UploadedPhoto = {
              id: `preset-photo-${i}`,
              name: `Persona ${i + 1}`,
              url,
              img,
              faceBox,
            };
            loadedPhotos.push(photoObj);
            setPhotos([...loadedPhotos]);
          } catch {
            console.warn('No se encontró foto precargada:', PRELOADED_FACES[i]);
          }
        }

        // 3. Cargar estado guardado desde la nube
        setStatus('Sincronizando...');
        const piRes = await loadProjectFromPi();
        if (piRes.data) {
          const { sheets: restoredSheets, activeIdx } = hydrateState(
            piRes.data,
            loadedChars,
            loadedPhotos
          );
          setSheets(restoredSheets);
          setActiveSheetIdx(activeIdx);
          setSyncStatus(piRes.source === 'pi3' ? 'saved' : 'local');
          setLastSavedAt(piRes.updatedAt);
          setStatus(
            `Sincronizado · ${loadedChars.length} personajes y ${loadedPhotos.length} rostros`
          );
        } else {
          setSyncStatus('idle');
          setStatus(
            `Listo · ${loadedChars.length} personajes y ${loadedPhotos.length} rostros disponibles`
          );
        }

        isHydratedFromPiRef.current = true;
      } catch (e) {
        console.error(e);
        setStatus('Error al inicializar el estudio');
        setSyncStatus('error');
        isHydratedFromPiRef.current = true;
      } finally {
        setLoading((prev) => ({
          ...prev,
          models: false,
          preloading: false,
          photos: { active: false, current: 0, total: 0 },
        }));
      }
    };

    initStudio();
  }, [hydrateState]);

  useEffect(() => {
    if (transformerRef.current) {
      if (selectedSlotIdx !== null && activeGroupRef.current) {
        transformerRef.current.nodes([activeGroupRef.current]);
      } else {
        transformerRef.current.nodes([]);
      }
      transformerRef.current.getLayer()?.batchDraw();
    }
  }, [selectedSlotIdx, sheets, activeSheetIdx]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.altKey || e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'Escape') {
        setSelectedSlotIdx(null);
        setShowTutorial(false);
        setShowNotesModal(false);
      }
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedSlotIdx !== null &&
        !showTutorial &&
        !showNotesModal
      ) {
        clearSelectedFace();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedSlotIdx, activeSheetIdx, showTutorial, showNotesModal, handleUndo, handleRedo]);

  const readFileAsDataURL = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const handleTemplateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    setLoading((prev) => ({
      ...prev,
      templates: { active: true, current: 0, total: files.length },
    }));

    const existingTemplates = new Set(characters.map((c) => c.templateIndex)).size;

    for (let idx = 0; idx < files.length; idx++) {
      setLoading((prev) => ({
        ...prev,
        templates: { active: true, current: idx + 1, total: files.length },
      }));
      setStatus(`Recortando plantilla ${idx + 1} de ${files.length}...`);
      await new Promise((r) => setTimeout(r, 25));

      const dataUrl = await readFileAsDataURL(files[idx]);
      const img = await loadImage(dataUrl);
      const tplIdx = existingTemplates + idx;
      const extracted = extractCharactersFromTemplate(
        img,
        tplIdx,
        `Extra ${idx + 1}`
      );
      setCharacters((prev) => [...prev, ...extracted]);
    }

    setLoading((prev) => ({
      ...prev,
      templates: { active: false, current: 0, total: 0 },
    }));
    setStatus('Nuevos personajes agregados a la galería');
  };

  const handlePhotosUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    setLoading((prev) => ({
      ...prev,
      photos: { active: true, current: 0, total: files.length },
    }));

    let detectedCount = 0;

    for (let i = 0; i < files.length; i++) {
      setLoading((prev) => ({
        ...prev,
        photos: { active: true, current: i + 1, total: files.length },
      }));
      setStatus(`Analizando rostro ${i + 1} de ${files.length}...`);

      const file = files[i];
      const url = URL.createObjectURL(file);
      const img = await loadImage(url);

      let faceBox: UploadedPhoto['faceBox'] = undefined;
      if (aiReady) {
        try {
          const options = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.35 });
          const detection = await faceapi.detectSingleFace(img, options).withFaceLandmarks();

          if (detection) {
            detectedCount++;
            const box = detection.detection.box;
            const leftEye = detection.landmarks.getLeftEye();
            const rightEye = detection.landmarks.getRightEye();
            const nose = detection.landmarks.getNose();

            const eyeCenterX = (leftEye[0].x + rightEye[3].x) / 2;
            const eyeCenterY = (leftEye[0].y + rightEye[3].y) / 2;
            const noseBridge = nose[1] || { x: eyeCenterX, y: eyeCenterY + box.height * 0.1 };
            const angleRad = Math.atan2(rightEye[3].y - leftEye[0].y, rightEye[3].x - leftEye[0].x);

            faceBox = {
              x: (eyeCenterX + noseBridge.x) / 2,
              y: (eyeCenterY + noseBridge.y) / 2,
              width: box.width,
              height: box.height,
              angle: -(angleRad * 180) / Math.PI,
            };
          }
        } catch (err) {
          console.warn('Error detectando rostro en foto', i, err);
        }
      }

      const analyzedPhoto: UploadedPhoto = {
        id: `photo-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        name: file.name,
        url,
        img,
        faceBox,
      };

      setPhotos((prev) => [...prev, analyzedPhoto]);
    }

    setLoading((prev) => ({
      ...prev,
      photos: { active: false, current: 0, total: 0 },
    }));
    setStatus(`${files.length} fotos agregadas (${detectedCount} rostros detectados)`);
  };

  const assignCharacterToSlot = (slotIdx: number, charId: string) => {
    const char = characters.find((c) => c.id === charId);
    if (!char || !activeSheet) return;

    setSheets((prev) =>
      prev.map((s, idx) => {
        if (idx !== activeSheetIdx) return s;
        return {
          ...s,
          slots: s.slots.map((slot) => {
            if (slot.slotIndex !== slotIdx) return slot;
            const existingPhoto = slot.photoId
              ? photos.find((p) => p.id === slot.photoId)
              : null;
            if (existingPhoto) {
              return { ...slot, characterId: charId, ...fitPhotoToSlot(char, existingPhoto) };
            }
            return {
              ...slot,
              characterId: charId,
              panX: 0,
              panY: 0,
              scale: 1,
              rotation: 0,
            };
          }),
        };
      })
    );
    setSelectedSlotIdx(slotIdx);
  };

  const assignPhotoToSlot = (slotIdx: number, photoId: string) => {
    const photo = photos.find((p) => p.id === photoId);
    if (!photo || !activeSheet) return;

    const targetSlot = activeSheet.slots[slotIdx];
    if (!targetSlot?.characterId) {
      setStatus('Primero arrastrá un personaje a ese casillero');
      return;
    }

    const char = characters.find((c) => c.id === targetSlot.characterId);
    if (!char) return;

    setSheets((prev) =>
      prev.map((s, idx) => {
        if (idx !== activeSheetIdx) return s;
        return {
          ...s,
          slots: s.slots.map((slot) =>
            slot.slotIndex === slotIdx ? { ...slot, ...fitPhotoToSlot(char, photo) } : slot
          ),
        };
      })
    );
    setSelectedSlotIdx(slotIdx);
  };

  const updateSlotTransform = (slotIdx: number, attrs: Partial<GridSlot>) => {
    setSheets((prev) =>
      prev.map((s, idx) => {
        if (idx !== activeSheetIdx) return s;
        return {
          ...s,
          slots: s.slots.map((slot) =>
            slot.slotIndex === slotIdx ? { ...slot, ...attrs } : slot
          ),
        };
      })
    );
  };

  const recenterSelectedFace = () => {
    if (selectedSlotIdx === null || !selectedSlot?.photoId || !selectedCharacter) return;
    const photo = photos.find((p) => p.id === selectedSlot.photoId);
    if (!photo) return;
    updateSlotTransform(selectedSlotIdx, fitPhotoToSlot(selectedCharacter, photo));
  };

  const clearSelectedFace = () => {
    if (selectedSlotIdx === null) return;
    updateSlotTransform(selectedSlotIdx, {
      photoId: null,
      panX: 0,
      panY: 0,
      scale: 1,
      rotation: 0,
    });
  };

  const clearSelectedCharacter = () => {
    if (selectedSlotIdx === null) return;
    updateSlotTransform(selectedSlotIdx, {
      characterId: null,
      photoId: null,
      panX: 0,
      panY: 0,
      scale: 1,
      rotation: 0,
    });
    setSelectedSlotIdx(null);
  };

  const handleAutoFillActiveSheet = async () => {
    if (!activeSheet || !characters.length || !photos.length) return;

    setLoading((prev) => ({ ...prev, autoFill: true }));
    setStatus('Completando hoja 4×3 con IA...');
    await new Promise((r) => setTimeout(r, 140));

    let photoCursor = 0;
    let charCursor = 0;

    const updatedSlots = activeSheet.slots.map((slot) => {
      const charId =
        slot.characterId || characters[charCursor++ % characters.length].id;
      const char = characters.find((c) => c.id === charId)!;
      const photo = photos[photoCursor++ % photos.length];
      return {
        ...slot,
        characterId: charId,
        ...fitPhotoToSlot(char, photo),
      };
    });

    setSheets((prev) =>
      prev.map((s, idx) =>
        idx === activeSheetIdx ? { ...s, slots: updatedSlots } : s
      )
    );
    setSelectedSlotIdx(null);
    setLoading((prev) => ({ ...prev, autoFill: false }));
    setStatus(`${activeSheet.name} completada con 12 personajes y rostros`);
  };

  const handleAddSheet = () => {
    const nextNum = sheets.length + 1;
    const newSheet = createEmptySheet(nextNum);
    setSheets((prev) => [...prev, newSheet]);
    setActiveSheetIdx(sheets.length);
    setSelectedSlotIdx(null);
    setStatus(`${newSheet.name} creada`);
  };

  const handleDeleteSheet = (idxToDelete: number) => {
    if (sheets.length <= 1) return;
    setSheets((prev) => prev.filter((_, idx) => idx !== idxToDelete));
    setActiveSheetIdx((prevIdx) =>
      prevIdx >= idxToDelete ? Math.max(0, prevIdx - 1) : prevIdx
    );
    setSelectedSlotIdx(null);
  };

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;

    const scaleBy = 1.08;
    const oldScale = stage.scaleX();
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const mousePointTo = {
      x: (pointer.x - stage.x()) / oldScale,
      y: (pointer.y - stage.y()) / oldScale,
    };

    const newScale = e.evt.deltaY < 0 ? oldScale * scaleBy : oldScale / scaleBy;
    const clampedScale = Math.max(0.05, Math.min(3, newScale));

    setStageScale(clampedScale);
    setStagePos({
      x: pointer.x - mousePointTo.x * clampedScale,
      y: pointer.y - mousePointTo.y * clampedScale,
    });
  };

  const renderSheetToDataURL = (sheet: AssemblySheet, scale = 0.5): string => {
    const outW = Math.round(SHEET_WIDTH * scale);
    const outH = Math.round(SHEET_HEIGHT * scale);
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.save();
    ctx.scale(scale, scale);

    for (const slot of sheet.slots) {
      const char = slot.characterId
        ? characters.find((c) => c.id === slot.characterId)
        : null;
      if (!char) continue;

      const col = slot.slotIndex % GRID_COLS;
      const row = Math.floor(slot.slotIndex / GRID_COLS);
      const cellX = col * CELL_W;
      const cellY = row * CELL_H;
      const { drawW, drawH, drawX, drawY, holeAbsX, holeAbsY, holeAbsR } =
        getCharacterSlotLayout(char, cellX, cellY);

      const photoObj = slot.photoId
        ? photos.find((p) => p.id === slot.photoId)
        : null;

      if (photoObj) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(holeAbsX, holeAbsY, holeAbsR, 0, Math.PI * 2);
        ctx.clip();
        ctx.translate(holeAbsX + slot.panX, holeAbsY + slot.panY);
        ctx.rotate((slot.rotation * Math.PI) / 180);
        ctx.scale(slot.flipX ? -slot.scale : slot.scale, slot.scale);
        ctx.drawImage(photoObj.img, -slot.faceCenterX, -slot.faceCenterY);
        ctx.restore();
      }

      ctx.drawImage(char.canvas, drawX, drawY, drawW, drawH);
    }

    ctx.restore();
    return canvas.toDataURL('image/jpeg', 0.92);
  };

  const handleExportPDF = () => {
    if (!sheets.length || loading.exporting) return;
    setSelectedSlotIdx(null);
    setLoading((prev) => ({ ...prev, exporting: true }));
    setStatus(`Generando PDF con ${sheets.length} hoja${sheets.length > 1 ? 's' : ''}...`);

    setTimeout(() => {
      try {
        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
        });

        sheets.forEach((sheet, idx) => {
          if (idx > 0) pdf.addPage('a4', 'portrait');
          const imgData = renderSheetToDataURL(sheet, 0.5);
          pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
        });

        pdf.save('funny-face-studio-hojas.pdf');
        setStatus(`PDF descargado (${sheets.length} hoja${sheets.length > 1 ? 's' : ''})`);
      } finally {
        setLoading((prev) => ({ ...prev, exporting: false }));
      }
    }, 120);
  };

  const handleExportSheet = () => {
    if (!stageRef.current || !activeSheet || loading.exporting) return;
    setSelectedSlotIdx(null);
    setLoading((prev) => ({ ...prev, exporting: true }));
    setStatus(`Renderizando ${activeSheet.name} en resolución 1:1...`);

    setTimeout(() => {
      try {
        const stage = stageRef.current!;
        const oldScale = stage.scaleX();
        const oldPos = stage.position();

        stage.scale({ x: 1, y: 1 });
        stage.position({ x: 0, y: 0 });

        const dataURL = stage.toDataURL({
          x: 0,
          y: 0,
          width: SHEET_WIDTH,
          height: SHEET_HEIGHT,
          pixelRatio: 1,
        });

        stage.scale({ x: oldScale, y: oldScale });
        stage.position(oldPos);

        const link = document.createElement('a');
        link.download = `${activeSheet.name.toLowerCase().replace(/\s+/g, '-')}-lista.png`;
        link.href = dataURL;
        link.click();

        setStatus(`${activeSheet.name} descargada con éxito`);
      } finally {
        setLoading((prev) => ({ ...prev, exporting: false }));
      }
    }, 150);
  };

  const templateIndices = Array.from(new Set(characters.map((c) => c.templateIndex))).sort(
    (a, b) => a - b
  );
  const filteredCharacters =
    templateFilter === 'all'
      ? characters
      : characters.filter((c) => c.templateIndex === templateFilter);

  const photoProgressPercent =
    loading.photos.total > 0
      ? Math.round((loading.photos.current / loading.photos.total) * 100)
      : 0;

  const formattedSavedTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div className="flex flex-col h-screen w-screen bg-[#090B10] text-[#F4F5F7] overflow-hidden select-none font-sans antialiased">
      {/* BARRA SUPERIOR MOBILE (< 1024px) */}
      <header className="flex lg:hidden h-[64px] px-3 bg-[#0F131D]/80 backdrop-blur-2xl border-b border-white/[0.12] items-center justify-between gap-2 z-20 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-indigo-500/20 border border-white/20 overflow-hidden flex items-center justify-center shrink-0">
            <img
              src="./logo.png"
              alt="Funny Face Studio"
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-white leading-tight truncate">
              Funny Face
            </h1>
            <p className="text-xs text-slate-300 truncate max-w-[115px]">{status}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleManualSync}
            disabled={syncStatus === 'saving' || syncStatus === 'loading'}
            className={`min-h-[42px] px-3 rounded-xl border backdrop-blur-xl text-sm font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              hasUnsavedChanges
                ? 'bg-amber-400/90 border-amber-200/60 text-slate-950'
                : syncStatus === 'saved'
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200'
                : 'bg-white/[0.08] border-white/[0.14] text-slate-100'
            }`}
          >
            {syncStatus === 'saving' || syncStatus === 'loading' ? (
              <RefreshCw size={15} className="animate-spin" />
            ) : hasUnsavedChanges ? (
              <>
                <Save size={15} />
                <span>Guardar</span>
              </>
            ) : (
              <Cloud size={15} />
            )}
          </button>

          <button
            onClick={handleExportSheet}
            disabled={!activeSheet || loading.exporting}
            aria-label="Exportar PNG"
            className="min-h-[42px] min-w-[42px] px-2.5 rounded-xl bg-indigo-500/85 border border-indigo-300/35 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Download size={15} />
            <span>PNG</span>
          </button>

          <button
            onClick={handleExportPDF}
            disabled={!sheets.length || loading.exporting}
            aria-label="Exportar PDF"
            className="min-h-[42px] min-w-[42px] px-2.5 rounded-xl bg-rose-500/85 border border-rose-300/35 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
          >
            <FileText size={15} />
            <span>PDF</span>
          </button>
        </div>
      </header>

      {/* TIRA DE HOJAS MOBILE (< 1024px) */}
      <div className="flex lg:hidden h-[48px] px-3 bg-[#0B0E16]/90 border-b border-white/[0.08] items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto flex-1">
          {sheets.map((s, idx) => {
            const isActive = idx === activeSheetIdx;
            const filledChars = s.slots.filter((sl) => sl.characterId).length;
            return (
              <button
                key={`mob-${s.id}`}
                onClick={() => {
                  setActiveSheetIdx(idx);
                  setSelectedSlotIdx(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition cursor-pointer ${
                  isActive
                    ? 'bg-indigo-500/85 text-white border border-indigo-300/35'
                    : 'bg-white/[0.06] text-slate-300'
                }`}
              >
                <span>{s.name}</span>
                <span className="font-mono opacity-80">{filledChars}/12</span>
                {sheets.length > 1 && isActive && (
                  <span
                    role="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSheet(idx);
                    }}
                    className="ml-0.5 text-rose-200"
                  >
                    <X size={13} />
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleUndo}
            disabled={!canUndo}
            aria-label="Deshacer"
            className="w-9 h-9 rounded-lg bg-white/[0.07] border border-white/[0.12] text-white flex items-center justify-center disabled:opacity-30"
          >
            <Undo2 size={15} />
          </button>
          <button
            onClick={handleRedo}
            disabled={!canRedo}
            aria-label="Rehacer"
            className="w-9 h-9 rounded-lg bg-white/[0.07] border border-white/[0.12] text-white flex items-center justify-center disabled:opacity-30"
          >
            <Redo2 size={15} />
          </button>
          <button
            onClick={handleAddSheet}
            className="px-2.5 h-9 rounded-lg bg-amber-400/20 border border-amber-300/35 text-amber-200 text-xs font-semibold flex items-center gap-1 shrink-0"
          >
            <Plus size={14} />
            Hoja
          </button>
        </div>
      </div>

      {/* BARRA SUPERIOR DESKTOP (>= 1024px) */}
      <header className="hidden lg:flex h-[88px] px-5 bg-[#0F131D]/75 backdrop-blur-2xl border-b border-white/[0.12] shadow-[0_8px_32px_rgba(0,0,0,0.45)] items-center justify-between gap-3 z-20 shrink-0 relative">
        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-indigo-400/40 to-transparent pointer-events-none" />

        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500/20 to-indigo-500/20 border overflow-hidden flex items-center justify-center shrink-0 transition-all duration-500 ${
              loading.models || isAnyBusy
                ? 'border-amber-400/60 animate-slow-glow'
                : 'border-white/20 shadow-lg'
            }`}
          >
            <img
              src="./logo.png"
              alt="Funny Face Studio"
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>

          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-[22px] font-bold tracking-[-0.025em] text-white leading-none whitespace-nowrap">
              Funny Face Studio
            </h1>

            <div
              className={`hidden 2xl:flex items-center gap-2 px-3.5 py-2 rounded-xl border backdrop-blur-xl transition-all duration-500 ${
                loading.models || isAnyBusy
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200 animate-slow-glow'
                  : 'bg-white/[0.06] border-white/[0.12] text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
              }`}
            >
              {loading.models || isAnyBusy ? (
                <Loader2 size={15} className="text-amber-400 animate-spin shrink-0" />
              ) : (
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    aiReady ? 'bg-emerald-400 shadow-[0_0_8px_#34D399]' : 'bg-rose-400'
                  }`}
                />
              )}
              <span className="text-sm font-medium tracking-tight whitespace-nowrap truncate max-w-[260px]">
                {status}
              </span>
            </div>
          </div>
        </div>

        {/* Selector de Hojas 4x3 + Botón + Nueva Hoja */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center bg-white/[0.05] backdrop-blur-xl p-1 rounded-xl border border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] max-w-[380px] overflow-x-auto gap-1">
            {sheets.map((s, idx) => {
              const filledChars = s.slots.filter((sl) => sl.characterId).length;
              const isActive = idx === activeSheetIdx;
              return (
                <div key={s.id} className="flex items-center shrink-0">
                  <button
                    onClick={() => {
                      setActiveSheetIdx(idx);
                      setSelectedSlotIdx(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all duration-150 flex items-center gap-2 cursor-pointer ${
                      isActive
                        ? 'bg-indigo-500/85 text-white border border-indigo-300/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_4px_12px_rgba(99,102,241,0.35)]'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <span>{s.name}</span>
                    <span
                      className={`text-xs px-1.5 py-0.5 rounded font-mono ${
                        isActive ? 'bg-black/25 text-indigo-100' : 'bg-white/[0.08] text-slate-300'
                      }`}
                    >
                      {filledChars}/12
                    </span>
                    {sheets.length > 1 && isActive && (
                      <span
                        role="button"
                        title="Eliminar hoja"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteSheet(idx);
                        }}
                        className="ml-0.5 hover:text-rose-200 opacity-80 hover:opacity-100"
                      >
                        <X size={13} />
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          <button
            onClick={handleAddSheet}
            className="px-3.5 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 active:scale-[0.97] backdrop-blur-xl border border-amber-300/35 text-amber-200 text-sm font-semibold flex items-center gap-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_4px_14px_rgba(0,0,0,0.25)] transition cursor-pointer shrink-0"
          >
            <Plus size={15} />
            Nueva Hoja
          </button>
        </div>

        {/* Acciones Derecha + Guardar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleManualSync}
            disabled={syncStatus === 'saving' || syncStatus === 'loading'}
            title={
              syncErrorMsg ||
              (hasUnsavedChanges
                ? 'Tenés cambios sin guardar'
                : 'Guardar estado actual')
            }
            className={`px-3.5 py-2 rounded-xl border backdrop-blur-xl text-sm font-semibold flex items-center gap-2 transition cursor-pointer ${
              syncStatus === 'saving' || syncStatus === 'loading'
                ? 'bg-amber-500/20 border-amber-300/35 text-amber-200 cursor-wait'
                : hasUnsavedChanges
                ? 'bg-amber-400/90 hover:bg-amber-300 border-amber-200/60 text-slate-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_6px_20px_rgba(245,158,11,0.3)]'
                : syncStatus === 'saved'
                ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-200 hover:bg-emerald-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                : syncStatus === 'error' || syncStatus === 'local'
                ? 'bg-rose-500/15 border-rose-400/35 text-rose-200 hover:bg-rose-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                : 'bg-white/[0.07] hover:bg-white/[0.13] border-white/[0.14] text-slate-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_14px_rgba(0,0,0,0.25)]'
            }`}
          >
            {syncStatus === 'saving' || syncStatus === 'loading' ? (
              <>
                <RefreshCw size={15} className="animate-spin" />
                <span>Guardando...</span>
              </>
            ) : hasUnsavedChanges ? (
              <>
                <Save size={15} />
                <span>Guardar</span>
              </>
            ) : syncStatus === 'saved' ? (
              <>
                <Cloud size={15} />
                <span>Guardado{formattedSavedTime ? ` ${formattedSavedTime}` : ''}</span>
              </>
            ) : syncStatus === 'error' || syncStatus === 'local' ? (
              <>
                <CloudOff size={15} />
                <span>Reintentar</span>
              </>
            ) : (
              <>
                <Save size={15} />
                <span>Guardar</span>
              </>
            )}
          </button>

          <div className="flex items-center bg-white/[0.06] backdrop-blur-xl p-1 rounded-xl border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              title="Deshacer (Ctrl+Z)"
              aria-label="Deshacer"
              className="p-1.5 rounded-lg text-slate-100 hover:bg-white/15 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
            >
              <Undo2 size={16} />
            </button>
            <button
              onClick={handleRedo}
              disabled={!canRedo}
              title="Rehacer (Ctrl+Alt+Z)"
              aria-label="Rehacer"
              className="p-1.5 rounded-lg text-slate-100 hover:bg-white/15 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
            >
              <Redo2 size={16} />
            </button>
          </div>

          <button
            onClick={() => setShowNotesModal(true)}
            className="px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] active:scale-[0.97] backdrop-blur-xl border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_14px_rgba(0,0,0,0.25)] text-sm font-medium text-slate-100 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Info size={15} className="text-amber-400" />
            Notas
          </button>

          <button
            onClick={() => {
              setTutorialStep(0);
              setShowTutorial(true);
            }}
            className="px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.13] active:scale-[0.97] backdrop-blur-xl border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_14px_rgba(0,0,0,0.25)] text-sm font-medium text-slate-100 flex items-center gap-1.5 transition cursor-pointer"
          >
            <HelpCircle size={15} className="text-indigo-400" />
            Guía
          </button>

          <button
            onClick={handleExportSheet}
            disabled={!activeSheet || loading.exporting}
            title="Descargar la hoja activa en PNG 1:1"
            className="px-3.5 py-2 rounded-xl bg-indigo-500/80 hover:bg-indigo-500/95 active:scale-[0.97] backdrop-blur-xl border border-indigo-300/35 disabled:bg-white/[0.05] disabled:border-white/10 disabled:text-slate-500 text-white text-sm font-semibold flex items-center gap-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_6px_20px_rgba(99,102,241,0.35)] transition cursor-pointer justify-center"
          >
            {loading.exporting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Download size={15} strokeWidth={2.2} />
            )}
            <span>PNG</span>
          </button>

          <button
            onClick={handleExportPDF}
            disabled={!sheets.length || loading.exporting}
            title="Descargar todas las hojas en un solo PDF"
            className="px-3.5 py-2 rounded-xl bg-rose-500/80 hover:bg-rose-500/95 active:scale-[0.97] backdrop-blur-xl border border-rose-300/35 disabled:bg-white/[0.05] disabled:border-white/10 disabled:text-slate-500 text-white text-sm font-semibold flex items-center gap-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.25),0_6px_20px_rgba(244,63,94,0.3)] transition cursor-pointer justify-center"
          >
            {loading.exporting ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <FileText size={15} strokeWidth={2.2} />
            )}
            <span>PDF ({sheets.length})</span>
          </button>
        </div>
      </header>

      {/* CUERPO PRINCIPAL: IZQUIERDA (PERSONAJES) + CENTRO (GRILLA 4x3) + DERECHA (ROSTROS) */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* SIDEBAR IZQUIERDA: GALERÍA DE PERSONAJES RECORTADOS */}
        <aside className="hidden lg:flex w-[320px] bg-[#0D1018]/90 backdrop-blur-xl border-r border-white/[0.1] flex-col p-3.5 gap-3 z-10 shrink-0">
          <div className="p-3.5 rounded-2xl bg-[#141926]/70 backdrop-blur-2xl border border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_32px_rgba(0,0,0,0.35)] flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center">
                  <Layers size={15} className="text-indigo-300" />
                </div>
                <span className="text-sm font-semibold tracking-tight text-white">
                  1. Personajes ({filteredCharacters.length})
                </span>
              </div>

              <label
                className={`px-3 py-1.5 rounded-xl border backdrop-blur-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                  loading.templates.active
                    ? 'bg-indigo-500/20 border-indigo-400/35 text-indigo-200 cursor-wait'
                    : 'cursor-pointer bg-indigo-500/20 hover:bg-indigo-500/30 border-indigo-300/30 text-indigo-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                }`}
              >
                {loading.templates.active ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    {loading.templates.current}/{loading.templates.total}
                  </>
                ) : (
                  <>
                    <Plus size={13} /> Plantilla
                  </>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  multiple
                  disabled={loading.templates.active}
                  className="hidden"
                  onChange={handleTemplateUpload}
                />
              </label>
            </div>

            {/* Filtro por plantilla */}
            {templateIndices.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-2.5 mb-2">
                <button
                  onClick={() => setTemplateFilter('all')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                    templateFilter === 'all'
                      ? 'bg-indigo-500/85 text-white border border-indigo-300/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                      : 'bg-white/[0.06] border border-white/[0.1] text-slate-300 hover:text-white hover:bg-white/[0.12]'
                  }`}
                >
                  Todos
                </button>
                {templateIndices.map((tIdx) => (
                  <button
                    key={tIdx}
                    onClick={() => setTemplateFilter(tIdx)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                      templateFilter === tIdx
                        ? 'bg-indigo-500/85 text-white border border-indigo-300/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                        : 'bg-white/[0.06] border border-white/[0.1] text-slate-300 hover:text-white hover:bg-white/[0.12]'
                    }`}
                  >
                    P{tIdx + 1}
                  </button>
                ))}
              </div>
            )}

            <p className="text-xs text-slate-300 leading-relaxed mb-2.5">
              Arrastrá un personaje a cualquier casillero de la grilla 4×3.
            </p>

            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              <div className="grid grid-cols-3 gap-2">
                {filteredCharacters.map((char) => (
                  <div
                    key={char.id}
                    draggable
                    onDragStart={() => {
                      setDraggedCharId(char.id);
                      setDraggedPhotoId(null);
                    }}
                    onDragEnd={() => {
                      setDraggedCharId(null);
                      setHoverSlotIdx(null);
                    }}
                    onDoubleClick={() => {
                      if (!activeSheet) return;
                      const emptySlot = activeSheet.slots.find((s) => !s.characterId);
                      const targetIdx = emptySlot ? emptySlot.slotIndex : 0;
                      assignCharacterToSlot(targetIdx, char.id);
                    }}
                    title={`${char.templateName} · Casillero ${char.cellIndex + 1} (doble clic para agregar)`}
                    className="relative aspect-[3/4] rounded-xl overflow-hidden border border-white/10 hover:border-indigo-400 cursor-grab active:cursor-grabbing active:scale-95 transition-transform bg-white"
                  >
                    <img
                      src={char.thumbUrl}
                      alt={`${char.templateName} ${char.cellIndex + 1}`}
                      className="w-full h-full object-contain"
                    />
                    <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/65 text-[9px] font-mono text-white">
                      P{char.templateIndex + 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* WORKSPACE CENTRAL: HOJA EN GRILLA FIJA 4×3 */}
        <main
          className="flex-1 relative bg-[#080A0F] overflow-hidden"
          onDragOver={(e) => {
            e.preventDefault();
            if (!stageRef.current || (!draggedCharId && !draggedPhotoId)) return;
            const stage = stageRef.current;
            stage.setPointersPositions(e.nativeEvent);
            const pointer = stage.getPointerPosition();
            if (!pointer) return;
            const realX = (pointer.x - stage.x()) / stage.scaleX();
            const realY = (pointer.y - stage.y()) / stage.scaleY();
            if (realX >= 0 && realX <= SHEET_WIDTH && realY >= 0 && realY <= SHEET_HEIGHT) {
              const col = Math.min(GRID_COLS - 1, Math.max(0, Math.floor(realX / CELL_W)));
              const row = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor(realY / CELL_H)));
              setHoverSlotIdx(row * GRID_COLS + col);
            } else {
              setHoverSlotIdx(null);
            }
          }}
          onDragLeave={() => setHoverSlotIdx(null)}
          onDrop={(e) => {
            e.preventDefault();
            setHoverSlotIdx(null);
            if (!stageRef.current || !activeSheet) return;
            const stage = stageRef.current;
            stage.setPointersPositions(e.nativeEvent);
            const pointer = stage.getPointerPosition();
            if (!pointer) return;

            const realX = (pointer.x - stage.x()) / stage.scaleX();
            const realY = (pointer.y - stage.y()) / stage.scaleY();
            if (realX < 0 || realX > SHEET_WIDTH || realY < 0 || realY > SHEET_HEIGHT) return;

            const col = Math.min(GRID_COLS - 1, Math.max(0, Math.floor(realX / CELL_W)));
            const row = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor(realY / CELL_H)));
            const targetIdx = row * GRID_COLS + col;

            if (draggedCharId) {
              assignCharacterToSlot(targetIdx, draggedCharId);
              setDraggedCharId(null);
            } else if (draggedPhotoId) {
              assignPhotoToSlot(targetIdx, draggedPhotoId);
              setDraggedPhotoId(null);
            }
          }}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(99,102,241,0.07),transparent_65%)] pointer-events-none" />

          {(loading.preloading || loading.templates.active || loading.exporting) && (
            <div className="absolute inset-0 z-30 bg-[#080A0F]/80 backdrop-blur-md flex flex-col items-center justify-center gap-3">
              <div className="px-6 py-4 rounded-2xl bg-[#151923] border border-white/10 shadow-2xl flex items-center gap-3.5 animate-slow-glow">
                <Loader2 size={22} className="text-amber-400 animate-spin" />
                <div>
                  <p className="text-xs font-semibold text-white">{status}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Preparando el estudio de edición...
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Inspector Flotante de Pivote */}
          {selectedSlot && selectedSlot.characterId && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100vw-24px)] flex flex-wrap items-center justify-center gap-2 lg:gap-3 px-3 lg:px-4 py-2 lg:py-2.5 rounded-2xl bg-[#131826]/75 backdrop-blur-2xl border border-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_16px_40px_rgba(0,0,0,0.55)]">
              <span className="text-sm font-semibold text-amber-300 flex items-center gap-1.5">
                <Crosshair size={15} /> Casillero {selectedSlot.slotIndex + 1}
              </span>

              {selectedSlot.photoId && (
                <>
                  <div className="h-4 w-[1px] bg-white/15" />

                  <div className="flex items-center gap-2">
                    <span className="text-sm text-slate-200 font-medium">Escala</span>
                    <input
                      type="range"
                      min={0.05}
                      max={2.5}
                      step={0.01}
                      value={selectedSlot.scale}
                      onChange={(e) =>
                        updateSlotTransform(selectedSlot.slotIndex, {
                          scale: parseFloat(e.target.value),
                        })
                      }
                      className="w-24 accent-amber-400 cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-sm text-slate-200 font-medium">Giro</span>
                    <input
                      type="range"
                      min={-60}
                      max={60}
                      step={1}
                      value={Math.round(selectedSlot.rotation)}
                      onChange={(e) =>
                        updateSlotTransform(selectedSlot.slotIndex, {
                          rotation: parseFloat(e.target.value),
                        })
                      }
                      className="w-20 accent-indigo-400 cursor-pointer"
                    />
                  </div>

                  <button
                    onClick={() =>
                      updateSlotTransform(selectedSlot.slotIndex, {
                        flipX: !selectedSlot.flipX,
                      })
                    }
                    title="Voltear cara horizontalmente"
                    className={`px-3 py-1.5 rounded-xl backdrop-blur-xl border text-sm font-medium flex items-center gap-1.5 transition cursor-pointer ${
                      selectedSlot.flipX
                        ? 'bg-amber-400/25 border-amber-300/45 text-amber-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]'
                        : 'bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.14] text-slate-100'
                    }`}
                  >
                    <FlipHorizontal2 size={15} />
                    Voltear
                  </button>

                  <button
                    onClick={recenterSelectedFace}
                    className="px-3 py-1.5 rounded-xl bg-indigo-500/25 hover:bg-indigo-500/35 backdrop-blur-xl border border-indigo-300/30 text-sm font-medium text-indigo-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] transition cursor-pointer"
                  >
                    Centrar
                  </button>

                  <button
                    onClick={clearSelectedFace}
                    title="Quitar cara"
                    aria-label="Quitar cara"
                    className="p-2 rounded-xl hover:bg-amber-500/20 border border-transparent hover:border-amber-400/30 text-amber-300 transition cursor-pointer"
                  >
                    <UserMinus size={15} />
                  </button>
                </>
              )}

              <div className="h-4 w-[1px] bg-white/15" />

              <button
                onClick={clearSelectedCharacter}
                title="Quitar personaje del casillero"
                aria-label="Quitar personaje del casillero"
                className="p-2 rounded-xl hover:bg-rose-500/20 border border-transparent hover:border-rose-400/30 text-rose-300 transition cursor-pointer"
              >
                <Trash2 size={15} />
              </button>
            </div>
          )}

          {/* Controles de Zoom */}
          <div className="absolute bottom-5 right-5 z-20 flex items-center gap-1.5 bg-[#131826]/75 backdrop-blur-2xl border border-white/[0.16] p-1.5 rounded-2xl shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_16px_40px_rgba(0,0,0,0.55)]">
            <button
              onClick={() => setStageScale((s) => Math.max(0.05, +(s - 0.03).toFixed(2)))}
              className="p-2 hover:bg-white/15 active:scale-95 rounded-xl text-slate-100 transition cursor-pointer"
              title="Alejar"
              aria-label="Alejar"
            >
              <ZoomOut size={16} />
            </button>
            <span className="text-sm font-mono font-medium px-2 text-indigo-200 min-w-[52px] text-center">
              {Math.round(stageScale * 100)}%
            </span>
            <button
              onClick={() => setStageScale((s) => Math.min(3, +(s + 0.05).toFixed(2)))}
              className="p-2 hover:bg-white/15 active:scale-95 rounded-xl text-slate-100 transition cursor-pointer"
              title="Acercar"
              aria-label="Acercar"
            >
              <ZoomIn size={16} />
            </button>
            <div className="w-[1px] h-4 bg-white/15 mx-0.5" />
            <button
              onClick={() => {
                const fit = Math.min(
                  (canvasSize.height - 60) / SHEET_HEIGHT,
                  (canvasSize.width - 60) / SHEET_WIDTH,
                  0.25
                );
                setStageScale(fit);
                setStagePos({
                  x: Math.max(24, (canvasSize.width - SHEET_WIDTH * fit) / 2),
                  y: Math.max(20, (canvasSize.height - SHEET_HEIGHT * fit) / 2),
                });
              }}
              className="px-3 py-1.5 hover:bg-white/15 active:scale-95 rounded-xl text-slate-100 text-sm font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="Ajustar hoja a pantalla"
            >
              <RotateCcw size={15} />
              <span>Ajustar</span>
            </button>
          </div>

          {activeSheet && (
            <Stage
              ref={stageRef}
              width={canvasSize.width}
              height={canvasSize.height}
              scaleX={stageScale}
              scaleY={stageScale}
              x={stagePos.x}
              y={stagePos.y}
              draggable
              onWheel={handleWheel}
              onDragEnd={(e) => {
                if (e.target === stageRef.current) {
                  setStagePos({ x: e.target.x(), y: e.target.y() });
                }
              }}
              onMouseDown={(e) => {
                if (e.target === stageRef.current || e.target.name() === 'bg-sheet') {
                  setSelectedSlotIdx(null);
                }
              }}
            >
              <Layer>
                {/* Hoja blanca 4964x7020 */}
                <Rect
                  name="bg-sheet"
                  x={0}
                  y={0}
                  width={SHEET_WIDTH}
                  height={SHEET_HEIGHT}
                  fill="#ffffff"
                  shadowColor="black"
                  shadowBlur={40}
                  shadowOpacity={0.75}
                />

                {/* Guías sutiles de la grilla 4x3 (ocultas al exportar PNG) */}
                {!loading.exporting && (
                  <Group listening={false}>
                    {[1, 2].map((col) => (
                      <Line
                        key={`v-${col}`}
                        points={[col * CELL_W, 0, col * CELL_W, SHEET_HEIGHT]}
                        stroke="#CBD5E1"
                        strokeWidth={6}
                        dash={[24, 24]}
                      />
                    ))}
                    {[1, 2, 3].map((row) => (
                      <Line
                        key={`h-${row}`}
                        points={[0, row * CELL_H, SHEET_WIDTH, row * CELL_H]}
                        stroke="#CBD5E1"
                        strokeWidth={6}
                        dash={[24, 24]}
                      />
                    ))}
                    {activeSheet.slots.map((slot) => {
                      const col = slot.slotIndex % GRID_COLS;
                      const row = Math.floor(slot.slotIndex / GRID_COLS);
                      const cx = col * CELL_W;
                      const cy = row * CELL_H;
                      const isHovered = hoverSlotIdx === slot.slotIndex;
                      const isSelectedSlot = selectedSlotIdx === slot.slotIndex;

                      return (
                        <Group key={`guide-${slot.slotIndex}`}>
                          {(isHovered || isSelectedSlot) && (
                            <Rect
                              x={cx + 10}
                              y={cy + 10}
                              width={CELL_W - 20}
                              height={CELL_H - 20}
                              stroke={isHovered ? '#F59E0B' : '#6366F1'}
                              strokeWidth={14}
                              cornerRadius={28}
                              fill={isHovered ? 'rgba(245,158,11,0.08)' : undefined}
                            />
                          )}
                          {!slot.characterId && (
                            <KonvaText
                              x={cx}
                              y={cy + CELL_H / 2 - 48}
                              width={CELL_W}
                              align="center"
                              text={`${slot.slotIndex + 1}`}
                              fontSize={96}
                              fontStyle="bold"
                              fill="#CBD5E1"
                            />
                          )}
                        </Group>
                      );
                    })}
                  </Group>
                )}

                {/* Personajes y Rostros en cada uno de los 12 casilleros */}
                {activeSheet.slots.map((slot) => {
                  const col = slot.slotIndex % GRID_COLS;
                  const row = Math.floor(slot.slotIndex / GRID_COLS);
                  const cellX = col * CELL_W;
                  const cellY = row * CELL_H;

                  const char = slot.characterId
                    ? characters.find((c) => c.id === slot.characterId)
                    : null;
                  if (!char) return null;

                  const photoObj = slot.photoId
                    ? photos.find((p) => p.id === slot.photoId)
                    : null;
                  const isSelected = slot.slotIndex === selectedSlotIdx;

                  const { drawW, drawH, drawX, drawY, holeAbsX, holeAbsY, holeAbsR } =
                    getCharacterSlotLayout(char, cellX, cellY);
                  const anchorX = holeAbsX + slot.panX;
                  const anchorY = holeAbsY + slot.panY;

                  return (
                    <Group key={`slot-content-${slot.slotIndex}-${char.id}`}>
                      {/* Capa de rostro recortada al círculo del hueco */}
                      <Group
                        clipFunc={(ctx) => {
                          ctx.arc(holeAbsX, holeAbsY, holeAbsR, 0, Math.PI * 2, false);
                        }}
                      >
                        {photoObj && (
                          <Group
                            ref={isSelected ? activeGroupRef : null}
                            x={anchorX}
                            y={anchorY}
                            scaleX={slot.scale}
                            scaleY={slot.scale}
                            rotation={slot.rotation}
                            draggable
                            onClick={() => setSelectedSlotIdx(slot.slotIndex)}
                            onTap={() => setSelectedSlotIdx(slot.slotIndex)}
                            onDragStart={(e) => {
                              e.cancelBubble = true;
                              setSelectedSlotIdx(slot.slotIndex);
                            }}
                            onDragMove={(e) => {
                              e.cancelBubble = true;
                              if (pivotDotRef.current) {
                                pivotDotRef.current.position({
                                  x: e.target.x(),
                                  y: e.target.y(),
                                });
                              }
                            }}
                            onDragEnd={(e) => {
                              e.cancelBubble = true;
                              updateSlotTransform(slot.slotIndex, {
                                panX: e.target.x() - holeAbsX,
                                panY: e.target.y() - holeAbsY,
                              });
                            }}
                            onTransform={(e) => {
                              const node = e.target;
                              node.position({ x: anchorX, y: anchorY });
                            }}
                            onTransformEnd={(e) => {
                              const node = e.target;
                              node.position({ x: anchorX, y: anchorY });
                              updateSlotTransform(slot.slotIndex, {
                                scale: Math.abs(node.scaleY()),
                                rotation: node.rotation(),
                              });
                            }}
                          >
                            <KonvaImage
                              image={photoObj.img}
                              x={slot.flipX ? slot.faceCenterX : -slot.faceCenterX}
                              y={-slot.faceCenterY}
                              scaleX={slot.flipX ? -1 : 1}
                            />
                          </Group>
                        )}
                      </Group>

                      {/* Personaje recortado encima */}
                      <KonvaImage
                        image={char.canvas}
                        x={drawX}
                        y={drawY}
                        width={drawW}
                        height={drawH}
                        listening={!photoObj}
                        onClick={() => setSelectedSlotIdx(slot.slotIndex)}
                        onTap={() => setSelectedSlotIdx(slot.slotIndex)}
                      />
                    </Group>
                  );
                })}

                {/* Aro y punto pivote del rostro seleccionado */}
                {!loading.exporting &&
                  selectedSlot &&
                  selectedCharacter &&
                  selectedSlot.photoId && (() => {
                    const selCol = selectedSlot.slotIndex % GRID_COLS;
                    const selRow = Math.floor(selectedSlot.slotIndex / GRID_COLS);
                    const { holeAbsX, holeAbsY, holeAbsR } = getCharacterSlotLayout(
                      selectedCharacter,
                      selCol * CELL_W,
                      selRow * CELL_H
                    );
                    return (
                      <Group listening={false}>
                        <Circle
                          x={holeAbsX}
                          y={holeAbsY}
                          radius={holeAbsR}
                          stroke="#6366F1"
                          strokeWidth={6}
                          dash={[18, 14]}
                        />
                        <Circle
                          ref={pivotDotRef}
                          x={holeAbsX + selectedSlot.panX}
                          y={holeAbsY + selectedSlot.panY}
                          radius={14}
                          fill="#F59E0B"
                          stroke="#090B10"
                          strokeWidth={4}
                        />
                      </Group>
                    );
                  })()}

                <Transformer
                  ref={transformerRef}
                  centeredScaling={false}
                  flipEnabled={false}
                  keepRatio={true}
                  enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
                  rotateAnchorOffset={40}
                  borderStroke="#6366F1"
                  borderStrokeWidth={4}
                  anchorStroke="#6366F1"
                  anchorFill="#F59E0B"
                  anchorCornerRadius={6}
                  anchorSize={20}
                />
              </Layer>
            </Stage>
          )}
        </main>

        {/* SIDEBAR DERECHA: BANDEJA DE ROSTROS */}
        <aside className="hidden lg:flex w-[288px] bg-[#0D1018]/90 backdrop-blur-xl border-l border-white/[0.1] flex-col p-3.5 gap-3 z-10 shrink-0">
          <div className="p-3.5 rounded-2xl bg-[#141926]/70 backdrop-blur-2xl border border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_12px_32px_rgba(0,0,0,0.35)] flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/30 flex items-center justify-center">
                  <ImageIcon size={15} className="text-amber-300" />
                </div>
                <span className="text-sm font-semibold tracking-tight text-white">
                  2. Rostros ({photos.length})
                </span>
              </div>
              <label
                className={`px-3 py-1.5 rounded-xl border backdrop-blur-xl text-xs font-semibold flex items-center gap-1.5 transition ${
                  loading.photos.active
                    ? 'bg-white/[0.08] border-white/20 text-amber-300 cursor-wait'
                    : 'cursor-pointer bg-white/[0.08] hover:bg-white/[0.15] border-white/[0.16] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                }`}
              >
                {loading.photos.active ? (
                  <>
                    <Loader2 size={13} className="animate-spin text-amber-400" />
                    {loading.photos.current}/{loading.photos.total}
                  </>
                ) : (
                  <>
                    <Upload size={13} /> Subir
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={loading.photos.active}
                  className="hidden"
                  onChange={handlePhotosUpload}
                />
              </label>
            </div>

            {loading.photos.active && (
              <div className="mb-3 p-2.5 rounded-xl bg-white/[0.05] border border-amber-400/25">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-amber-300 font-medium flex items-center gap-1.5">
                    <Loader2 size={12} className="animate-spin" />
                    Detectando...
                  </span>
                  <span className="font-mono text-slate-200">{photoProgressPercent}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-indigo-400 transition-all duration-200"
                    style={{ width: `${photoProgressPercent}%` }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleAutoFillActiveSheet}
              disabled={
                !photos.length ||
                !characters.length ||
                loading.autoFill ||
                loading.photos.active
              }
              className="w-full mb-3 py-2.5 px-3.5 rounded-xl bg-amber-400/90 hover:bg-amber-300 active:scale-[0.98] backdrop-blur-xl border border-amber-200/50 disabled:bg-white/[0.05] disabled:border-white/10 disabled:text-slate-500 text-slate-950 text-sm font-bold flex items-center justify-center gap-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_6px_20px_rgba(245,158,11,0.28)] transition cursor-pointer"
            >
              {loading.autoFill ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  Encuadrando...
                </>
              ) : (
                <>
                  <Sparkles size={15} /> Auto-completar hoja
                </>
              )}
            </button>

            <p className="text-xs text-slate-300 leading-relaxed mb-2.5">
              Arrastrá una cara sobre un personaje colocado.
            </p>

            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              <div className="grid grid-cols-3 gap-2">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    draggable
                    onDragStart={() => {
                      setDraggedPhotoId(photo.id);
                      setDraggedCharId(null);
                    }}
                    onDragEnd={() => {
                      setDraggedPhotoId(null);
                      setHoverSlotIdx(null);
                    }}
                    title={photo.name}
                    className="relative aspect-square rounded-xl overflow-hidden border border-white/10 hover:border-amber-400 cursor-grab active:cursor-grabbing active:scale-95 transition-transform bg-black/40"
                  >
                    <img src={photo.url} alt="" className="w-full h-full object-cover" />
                    {photo.faceBox && (
                      <span
                        title="Rostro detectado por IA"
                        className="absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0E1117]"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* BARRA INFERIOR MOBILE (< 1024px) */}
      <nav className="flex lg:hidden h-[64px] px-3 bg-[#0F131D]/85 backdrop-blur-2xl border-t border-white/[0.12] items-center justify-around gap-2 z-20 shrink-0">
        <button
          onClick={() =>
            setMobileDrawer((d) => (d === 'characters' ? 'none' : 'characters'))
          }
          className={`flex-1 min-h-[44px] rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
            mobileDrawer === 'characters'
              ? 'bg-indigo-500/85 border-indigo-300/40 text-white'
              : 'bg-white/[0.07] border-white/[0.14] text-slate-100'
          }`}
        >
          <Layers size={16} />
          <span>Personajes ({characters.length})</span>
        </button>

        <button
          onClick={() =>
            setMobileDrawer((d) => (d === 'photos' ? 'none' : 'photos'))
          }
          className={`flex-1 min-h-[44px] rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
            mobileDrawer === 'photos'
              ? 'bg-amber-400/90 border-amber-200/50 text-slate-950'
              : 'bg-white/[0.07] border-white/[0.14] text-slate-100'
          }`}
        >
          <ImageIcon size={16} />
          <span>Rostros ({photos.length})</span>
        </button>

        <button
          onClick={() => setShowNotesModal(true)}
          aria-label="Notas"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.07] border border-white/[0.14] text-amber-300 flex items-center justify-center cursor-pointer"
        >
          <Info size={18} />
        </button>

        <button
          onClick={() => {
            setTutorialStep(0);
            setShowTutorial(true);
          }}
          aria-label="Guía"
          className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.07] border border-white/[0.14] text-indigo-300 flex items-center justify-center cursor-pointer"
        >
          <HelpCircle size={18} />
        </button>
      </nav>

      {/* DRAWER MOBILE PARA PERSONAJES / ROSTROS */}
      {mobileDrawer !== 'none' && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex flex-col justify-end"
          onClick={() => setMobileDrawer('none')}
        >
          <div
            className="w-full max-h-[75vh] rounded-t-3xl bg-[#131826]/95 backdrop-blur-2xl border-t border-white/[0.16] p-4 flex flex-col gap-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                {mobileDrawer === 'characters' ? (
                  <>
                    <Layers size={16} className="text-indigo-300" />
                    Tocá un personaje para ubicarlo
                  </>
                ) : (
                  <>
                    <ImageIcon size={16} className="text-amber-300" />
                    Tocá una cara para asignarla
                  </>
                )}
              </h3>
              <button
                onClick={() => setMobileDrawer('none')}
                className="w-10 h-10 rounded-full bg-white/[0.08] text-slate-200 flex items-center justify-center"
              >
                <X size={18} />
              </button>
            </div>

            {mobileDrawer === 'characters' ? (
              <>
                {templateIndices.length > 1 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    <button
                      onClick={() => setTemplateFilter('all')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                        templateFilter === 'all'
                          ? 'bg-indigo-500 text-white'
                          : 'bg-white/[0.07] text-slate-300'
                      }`}
                    >
                      Todos
                    </button>
                    {templateIndices.map((tIdx) => (
                      <button
                        key={`m-f-${tIdx}`}
                        onClick={() => setTemplateFilter(tIdx)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                          templateFilter === tIdx
                            ? 'bg-indigo-500 text-white'
                            : 'bg-white/[0.07] text-slate-300'
                        }`}
                      >
                        P{tIdx + 1}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex-1 min-h-0 overflow-y-auto">
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {filteredCharacters.map((char) => (
                      <button
                        key={`m-c-${char.id}`}
                        type="button"
                        onClick={() => {
                          if (!activeSheet) return;
                          const targetIdx =
                            selectedSlotIdx !== null
                              ? selectedSlotIdx
                              : activeSheet.slots.find((s) => !s.characterId)?.slotIndex ?? 0;
                          assignCharacterToSlot(targetIdx, char.id);
                          setMobileDrawer('none');
                        }}
                        className="relative aspect-[3/4] rounded-xl overflow-hidden border border-white/15 bg-white active:scale-95 transition-transform"
                      >
                        <img
                          src={char.thumbUrl}
                          alt={`${char.templateName} ${char.cellIndex + 1}`}
                          className="w-full h-full object-contain"
                        />
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/70 text-[11px] font-mono text-white">
                          P{char.templateIndex + 1}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleAutoFillActiveSheet();
                      setMobileDrawer('none');
                    }}
                    disabled={!photos.length || !characters.length || loading.autoFill}
                    className="flex-1 min-h-[44px] rounded-xl bg-amber-400/90 text-slate-950 text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <Sparkles size={15} /> Auto-completar hoja
                  </button>
                  <label className="min-h-[44px] px-4 rounded-xl bg-white/[0.08] border border-white/[0.14] text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer">
                    <Upload size={15} /> Subir
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={loading.photos.active}
                      className="hidden"
                      onChange={handlePhotosUpload}
                    />
                  </label>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto">
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
                    {photos.map((photo) => (
                      <button
                        key={`m-p-${photo.id}`}
                        type="button"
                        onClick={() => {
                          if (!activeSheet) return;
                          const targetIdx =
                            selectedSlotIdx !== null && activeSheet.slots[selectedSlotIdx]?.characterId
                              ? selectedSlotIdx
                              : activeSheet.slots.find((s) => s.characterId && !s.photoId)?.slotIndex ??
                                activeSheet.slots.find((s) => s.characterId)?.slotIndex;
                          if (targetIdx === undefined) {
                            setStatus('Primero elegí un personaje');
                          } else {
                            assignPhotoToSlot(targetIdx, photo.id);
                          }
                          setMobileDrawer('none');
                        }}
                        className="relative aspect-square rounded-xl overflow-hidden border border-white/15 bg-black/40 active:scale-95 transition-transform"
                      >
                        <img src={photo.url} alt="" className="w-full h-full object-cover" />
                        {photo.faceBox && (
                          <span className="absolute bottom-1 right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0E1117]" />
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* MODAL TUTORIAL */}
      {showTutorial && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-[#131826]/85 backdrop-blur-2xl border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_60px_rgba(0,0,0,0.65)] overflow-hidden">
            <div className="p-7">
              <div className="flex items-center justify-between mb-4">
                <span className="px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-200 border border-indigo-400/30 text-xs font-semibold tracking-wide">
                  Paso {tutorialStep + 1} de {TUTORIAL_STEPS.length}
                </span>
                <button
                  onClick={closeTutorial}
                  className="text-sm text-slate-300 hover:text-white transition cursor-pointer"
                >
                  Omitir
                </button>
              </div>

              <h3 className="text-xl font-semibold text-white tracking-[-0.02em] mb-2.5">
                {TUTORIAL_STEPS[tutorialStep].title}
              </h3>
              <p className="text-sm text-slate-200 leading-relaxed mb-4">
                {TUTORIAL_STEPS[tutorialStep].description}
              </p>

              <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-400/25 text-sm text-amber-100 leading-relaxed">
                {TUTORIAL_STEPS[tutorialStep].tip}
              </div>

              <div className="flex items-center justify-between mt-6 pt-4 border-t border-white/[0.1]">
                <div className="flex gap-1.5">
                  {TUTORIAL_STEPS.map((_, i) => (
                    <span
                      key={i}
                      className={`h-2 rounded-full transition-all ${
                        i === tutorialStep ? 'w-6 bg-indigo-400' : 'w-2 bg-white/20'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {tutorialStep > 0 && (
                    <button
                      onClick={() => setTutorialStep((s) => s - 1)}
                      className="px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.14] text-sm font-medium text-white flex items-center gap-1 transition cursor-pointer"
                    >
                      <ChevronLeft size={15} /> Anterior
                    </button>
                  )}

                  {tutorialStep < TUTORIAL_STEPS.length - 1 ? (
                    <button
                      onClick={() => setTutorialStep((s) => s + 1)}
                      className="px-4 py-2 rounded-xl bg-indigo-500/85 hover:bg-indigo-500 border border-indigo-300/35 text-white text-sm font-semibold flex items-center gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition cursor-pointer"
                    >
                      Siguiente <ChevronRight size={15} />
                    </button>
                  ) : (
                    <button
                      onClick={closeTutorial}
                      className="px-4 py-2 rounded-xl bg-amber-400/95 hover:bg-amber-300 border border-amber-200/50 text-slate-950 text-sm font-bold flex items-center gap-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition cursor-pointer"
                    >
                      <Check size={15} strokeWidth={2.5} /> Comenzar
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE NOTAS */}
      {showNotesModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-[#131826]/85 backdrop-blur-2xl border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_24px_60px_rgba(0,0,0,0.65)] p-7">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-semibold text-white tracking-[-0.02em]">
                Notas y Atajos
              </h3>
              <button
                onClick={() => setShowNotesModal(false)}
                className="p-1.5 rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-slate-300 transition cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-sm text-slate-200 leading-relaxed">
              <div className="p-3.5 rounded-xl bg-white/[0.05] border border-white/[0.1]">
                <strong className="text-emerald-300 block mb-1">Guardado en la nube</strong>
                Tocá Guardar arriba para sincronizar tus hojas 4×3 y continuar desde cualquier PC.
              </div>

              <div className="p-3.5 rounded-xl bg-white/[0.05] border border-white/[0.1]">
                <strong className="text-amber-300 block mb-1">Pivote centrado</strong>
                El punto ámbar en el centro de la cara fija el origen de escala y rotación al arrastrar desde cualquier esquina.
              </div>

              <div className="p-3.5 rounded-xl bg-white/[0.05] border border-white/[0.1]">
                <strong className="text-white block mb-1.5">Atajos de teclado</strong>
                <ul className="space-y-1.5 text-slate-300">
                  <li><span className="text-white font-medium">Ctrl + Z / Ctrl + Alt + Z:</span> Deshacer / Rehacer</li>
                  <li><span className="text-white font-medium">Rueda del mouse:</span> Zoom sobre el cursor</li>
                  <li><span className="text-white font-medium">Arrastrar fondo:</span> Mover la hoja</li>
                  <li><span className="text-white font-medium">Suprimir:</span> Quitar cara seleccionada</li>
                  <li><span className="text-white font-medium">Escape:</span> Deseleccionar</li>
                </ul>
              </div>
            </div>

            <button
              onClick={() => setShowNotesModal(false)}
              className="w-full mt-5 py-2.5 rounded-xl bg-indigo-500/85 hover:bg-indigo-500 border border-indigo-300/35 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
