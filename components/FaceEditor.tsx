'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Stage, Layer, Image as KonvaImage, Group, Circle, Transformer, Rect } from 'react-konva';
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
} from 'lucide-react';

// ============================================================================
// CONFIGURACIÓN DE ARCHIVOS PRECARGADOS (ubicados en /public/templates y /public/faces)
// ============================================================================
const PRELOADED_TEMPLATES = [
  './templates/plantilla-1.png',
  './templates/plantilla-2.png',
  './templates/plantilla-3.png',
  './templates/plantilla-4.png',
  './templates/plantilla-5.png',
  './templates/plantilla-6.png',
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

// true = deja las caras ya puestas en los personajes al abrir la web
// false = deja las 17 fotos listas en la bandeja izquierda para asignarlas manualmente o con 1 clic
const AUTO_FILL_ON_LOAD = true;

interface HoleSlot {
  id: string;
  x: number;
  y: number;
  r: number;
  photoId: string | null;
  faceCenterX: number;
  faceCenterY: number;
  panX: number;
  panY: number;
  scale: number;
  rotation: number;
}

interface TemplateSheet {
  id: string;
  name: string;
  width: number;
  height: number;
  cleanCanvas: HTMLCanvasElement;
  slots: HoleSlot[];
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

const TUTORIAL_STEPS = [
  {
    title: '1. Planillas y rostros precargados',
    description:
      'Ya tenés listas las 7 plantillas navideñas en la barra superior y las 17 fotos en el panel izquierdo. Podés navegar entre cada planilla para revisarlas o editarlas.',
    tip: 'También podés sumar más plantillas o fotos nuevas en cualquier momento con los botones Cargar y Subir.',
  },
  {
    title: '2. Cambiar o reasignar personas',
    description:
      'Si querés cambiar quién va en cada personaje, arrastrá cualquier foto desde la bandeja izquierda y soltala directamente encima del cuerpo.',
    tip: 'Con el botón "Auto-completar con IA" podés volver a distribuir todas las fotos automáticamente.',
  },
  {
    title: '3. Ajuste fino desde el pivote central',
    description:
      'Hacé clic sobre cualquier cara para abrir el marco de edición. Estirá desde las esquinas para escalar o girá desde el nodo superior; todo ocurre sobre el pivote central.',
    tip: 'Cuando termines cada hoja, tocá "Exportar PNG" arriba a la derecha para descargarla en calidad original.',
  },
];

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

  const [sheets, setSheets] = useState<TemplateSheet[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);

  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [draggedPhotoId, setDraggedPhotoId] = useState<string | null>(null);

  const [showTutorial, setShowTutorial] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);
  const [showNotesModal, setShowNotesModal] = useState(false);

  const [stageScale, setStageScale] = useState(0.5);
  const [stagePos, setStagePos] = useState({ x: 80, y: 24 });
  const [canvasSize, setCanvasSize] = useState({ width: 900, height: 700 });

  const stageRef = useRef<Konva.Stage>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const activeGroupRef = useRef<Konva.Group>(null);
  const pivotDotRef = useRef<Konva.Circle>(null);
  const hasBootstrappedRef = useRef(false);

  const activeSheet = sheets[activeSheetIdx] || null;
  const selectedSlot = activeSheet?.slots.find((s) => s.id === selectedSlotId) || null;
  const isAnyBusy =
    loading.preloading ||
    loading.templates.active ||
    loading.photos.active ||
    loading.autoFill ||
    loading.exporting;

  useEffect(() => {
    const seen = localStorage.getItem('holiday_face_studio_preloaded_v1');
    if (!seen) {
      setShowTutorial(true);
    }
  }, []);

  const closeTutorial = () => {
    localStorage.setItem('holiday_face_studio_preloaded_v1', 'true');
    setShowTutorial(false);
    setTutorialStep(0);
  };

  useEffect(() => {
    const updateSize = () => {
      setCanvasSize({
        width: Math.max(300, window.innerWidth - 328),
        height: Math.max(300, window.innerHeight - 84),
      });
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

  // Bootstrapping completo: 1) Modelos IA -> 2) 7 Plantillas -> 3) 17 Fotos -> 4) Auto-encuadre
  useEffect(() => {
    if (hasBootstrappedRef.current) return;
    hasBootstrappedRef.current = true;

    const initStudio = async () => {
      try {
        // Paso 1: Modelos IA
        setStatus('Descargando modelos de IA facial...');
        const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';
        await Promise.all([
          faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        ]);
        setAiReady(true);
        setLoading((prev) => ({ ...prev, models: false }));

        // Paso 2: Precargar las 7 plantillas
        const loadedSheets: TemplateSheet[] = [];
        for (let i = 0; i < PRELOADED_TEMPLATES.length; i++) {
          setStatus(`Cargando plantilla ${i + 1} de ${PRELOADED_TEMPLATES.length}...`);
          await new Promise((r) => setTimeout(r, 20));
          try {
            const img = await loadImage(PRELOADED_TEMPLATES[i]);
            const { cleanCanvas, slots } = extractSlotsFromTemplate(img);
            loadedSheets.push({
              id: `preset-sheet-${i}`,
              name: `Planilla ${i + 1}`,
              width: img.width,
              height: img.height,
              cleanCanvas,
              slots,
            });
          } catch {
            console.warn('No se encontró plantilla precargada:', PRELOADED_TEMPLATES[i]);
          }
        }

        if (loadedSheets.length > 0) {
          const first = loadedSheets[0];
          const fitScale = Math.min((window.innerHeight - 140) / first.height, 0.72);
          setStageScale(fitScale);
          setStagePos({
            x: Math.max(40, (window.innerWidth - 328 - first.width * fitScale) / 2),
            y: 28,
          });
        }

        // Paso 3: Precargar y analizar las 17 fotos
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

        // Paso 4: Autocompletar si está activado (rotando las 17 fotos si hay más huecos)
        if (AUTO_FILL_ON_LOAD && loadedSheets.length > 0 && loadedPhotos.length > 0) {
          let cursor = 0;
          const populatedSheets = loadedSheets.map((sheet) => ({
            ...sheet,
            slots: sheet.slots.map((slot) => {
              const photo = loadedPhotos[cursor % loadedPhotos.length];
              cursor++;
              return { ...slot, ...fitPhotoToSlot(slot, photo) };
            }),
          }));
          setSheets(populatedSheets);
          setStatus(
            `Listo · ${loadedSheets.length} planillas y ${loadedPhotos.length} rostros cargados`
          );
        } else {
          setSheets(loadedSheets);
          setStatus(
            `Listo · ${loadedSheets.length} planillas y ${loadedPhotos.length} fotos disponibles`
          );
        }
      } catch (e) {
        console.error(e);
        setStatus('Error al inicializar el estudio');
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
  }, []);

  useEffect(() => {
    if (transformerRef.current) {
      if (selectedSlotId && activeGroupRef.current) {
        transformerRef.current.nodes([activeGroupRef.current]);
      } else {
        transformerRef.current.nodes([]);
      }
      transformerRef.current.getLayer()?.batchDraw();
    }
  }, [selectedSlotId, sheets, activeSheetIdx]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedSlotId(null);
        setShowTutorial(false);
        setShowNotesModal(false);
      }
      if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        selectedSlotId &&
        !showTutorial &&
        !showNotesModal
      ) {
        clearSelectedSlot();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedSlotId, activeSheetIdx, showTutorial, showNotesModal]);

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

    const baseCount = sheets.length;

    for (let idx = 0; idx < files.length; idx++) {
      setLoading((prev) => ({
        ...prev,
        templates: { active: true, current: idx + 1, total: files.length },
      }));
      setStatus(`Escaneando plantilla ${idx + 1} de ${files.length}...`);

      await new Promise((r) => setTimeout(r, 30));

      const dataUrl = await readFileAsDataURL(files[idx]);
      const img = await loadImage(dataUrl);
      const { cleanCanvas, slots } = extractSlotsFromTemplate(img);

      const newSheet: TemplateSheet = {
        id: `sheet-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        name: `Planilla ${baseCount + idx + 1}`,
        width: img.width,
        height: img.height,
        cleanCanvas,
        slots,
      };

      setSheets((prev) => {
        const updated = [...prev, newSheet];
        if (prev.length === 0) {
          const fitScale = Math.min((window.innerHeight - 140) / img.height, 0.72);
          setStageScale(fitScale);
          setStagePos({
            x: Math.max(40, (window.innerWidth - 328 - img.width * fitScale) / 2),
            y: 28,
          });
        }
        return updated;
      });
    }

    setLoading((prev) => ({
      ...prev,
      templates: { active: false, current: 0, total: 0 },
    }));
    setStatus('Plantillas actualizadas');
  };

  function extractSlotsFromTemplate(img: HTMLImageElement) {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = img.width;
    tempCanvas.height = img.height;
    const ctx = tempCanvas.getContext('2d')!;
    ctx.drawImage(img, 0, 0);

    const imgData = ctx.getImageData(0, 0, img.width, img.height);
    const data = imgData.data;
    const w = img.width;
    const h = img.height;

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
      for (let i = 0; i < w * h; i++) {
        if (isHole(i)) data[i * 4 + 3] = 0;
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const visited = new Uint8Array(w * h);
    const found: HoleSlot[] = [];

    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w; x += 4) {
        const idx = y * w + x;
        if (!visited[idx] && isHole(idx)) {
          let minX = x, maxX = x, minY = y, maxY = y;
          const queue = [[x, y]];
          visited[idx] = 1;

          while (queue.length > 0) {
            const [cx, cy] = queue.pop()!;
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
              if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
                const nIdx = ny * w + nx;
                if (!visited[nIdx] && isHole(nIdx)) {
                  visited[nIdx] = 1;
                  queue.push([nx, ny]);
                }
              }
            }
          }

          const width = maxX - minX;
          const height = maxY - minY;
          if (width > w * 0.04 && height > w * 0.04 && Math.abs(width - height) < width * 0.4) {
            found.push({
              id: `slot-${found.length}-${Math.random().toString(36).slice(2, 7)}`,
              x: (minX + maxX) / 2,
              y: (minY + maxY) / 2,
              r: (Math.max(width, height) / 2) * 1.15,
              photoId: null,
              faceCenterX: 0,
              faceCenterY: 0,
              panX: 0,
              panY: 0,
              scale: 1,
              rotation: 0,
            });
          }
        }
      }
    }

    found.sort((a, b) => (Math.abs(a.y - b.y) > h * 0.08 ? a.y - b.y : a.x - b.x));
    return { cleanCanvas: tempCanvas, slots: found };
  }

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

  const fitPhotoToSlot = (slot: HoleSlot, photo: UploadedPhoto): Partial<HoleSlot> => {
    if (photo.faceBox) {
      const targetDiameter = slot.r * 1.85;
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
      };
    } else {
      const scale = (slot.r * 2.2) / Math.min(photo.img.width, photo.img.height);
      return {
        photoId: photo.id,
        faceCenterX: photo.img.width / 2,
        faceCenterY: photo.img.height * 0.35,
        panX: 0,
        panY: 0,
        scale,
        rotation: 0,
      };
    }
  };

  const handleAutoFillAll = async () => {
    if (!photos.length || !sheets.length) return;

    setLoading((prev) => ({ ...prev, autoFill: true }));
    setStatus('Encuadrando rostros en todas las planillas...');

    await new Promise((r) => setTimeout(r, 180));

    let photoCursor = 0;
    let assignedCount = 0;

    const updatedSheets = sheets.map((sheet) => ({
      ...sheet,
      slots: sheet.slots.map((slot) => {
        const photo = photos[photoCursor % photos.length];
        photoCursor++;
        assignedCount++;
        return { ...slot, ...fitPhotoToSlot(slot, photo) };
      }),
    }));

    setSheets(updatedSheets);
    setSelectedSlotId(null);
    setLoading((prev) => ({ ...prev, autoFill: false }));
    setStatus(`${assignedCount} personajes encuadrados`);
  };

  const assignPhotoToSpecificSlot = (slotId: string, photoId: string) => {
    const photo = photos.find((p) => p.id === photoId);
    if (!photo || !activeSheet) return;

    setSheets((prev) =>
      prev.map((s, idx) => {
        if (idx !== activeSheetIdx) return s;
        return {
          ...s,
          slots: s.slots.map((slot) =>
            slot.id === slotId ? { ...slot, ...fitPhotoToSlot(slot, photo) } : slot
          ),
        };
      })
    );
    setSelectedSlotId(slotId);
  };

  const updateSlotTransform = (slotId: string, attrs: Partial<HoleSlot>) => {
    setSheets((prev) =>
      prev.map((s, idx) => {
        if (idx !== activeSheetIdx) return s;
        return {
          ...s,
          slots: s.slots.map((slot) => (slot.id === slotId ? { ...slot, ...attrs } : slot)),
        };
      })
    );
  };

  const recenterSelectedFace = () => {
    if (!selectedSlot || !selectedSlot.photoId) return;
    const photo = photos.find((p) => p.id === selectedSlot.photoId);
    if (!photo) return;
    updateSlotTransform(selectedSlot.id, fitPhotoToSlot(selectedSlot, photo));
  };

  const clearSelectedSlot = () => {
    if (!selectedSlotId) return;
    updateSlotTransform(selectedSlotId, {
      photoId: null,
      panX: 0,
      panY: 0,
      scale: 1,
      rotation: 0,
    });
    setSelectedSlotId(null);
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

  const handleExportSheet = () => {
    if (!stageRef.current || !activeSheet || loading.exporting) return;
    setSelectedSlotId(null);
    setLoading((prev) => ({ ...prev, exporting: true }));
    setStatus(`Renderizando ${activeSheet.name} en alta resolución...`);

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
          width: activeSheet.width,
          height: activeSheet.height,
          pixelRatio: 1,
        });

        stage.scale({ x: oldScale, y: oldScale });
        stage.position(oldPos);

        const link = document.createElement('a');
        link.download = `${activeSheet.name.toLowerCase().replace(/\s+/g, '-')}-holiday.png`;
        link.href = dataURL;
        link.click();

        setStatus(`${activeSheet.name} descargada con éxito`);
      } finally {
        setLoading((prev) => ({ ...prev, exporting: false }));
      }
    }, 120);
  };

  const photoProgressPercent =
    loading.photos.total > 0
      ? Math.round((loading.photos.current / loading.photos.total) * 100)
      : 0;

  return (
    <div className="flex flex-col h-screen w-screen bg-[#090B10] text-[#F4F5F7] overflow-hidden select-none font-sans antialiased">
      {/* BARRA SUPERIOR */}
      <header className="h-[84px] px-6 bg-[#10131B]/85 backdrop-blur-2xl border-b border-white/[0.08] flex items-center justify-between z-20 shrink-0 relative">
        <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-indigo-400/30 to-transparent pointer-events-none" />

        <div className="flex items-center gap-4">
          <div
            className={`w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-500/20 to-indigo-500/20 border overflow-hidden flex items-center justify-center shrink-0 transition-all duration-500 ${
              loading.models || isAnyBusy
                ? 'border-amber-400/60 animate-slow-glow'
                : 'border-white/15 shadow-lg'
            }`}
          >
            <img
              src="./logo.png"
              alt="Holiday Face Studio"
              className="w-full h-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          </div>

          <div className="flex items-center gap-4">
            <h1 className="text-[24px] font-bold tracking-[-0.025em] text-white leading-none">
              Holiday Face Studio
            </h1>

            <div
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl border transition-all duration-500 ${
                loading.models || isAnyBusy
                  ? 'bg-amber-500/10 border-amber-400/40 text-amber-200 animate-slow-glow'
                  : 'bg-white/[0.04] border-white/[0.08] text-slate-300'
              }`}
            >
              {loading.models || isAnyBusy ? (
                <Loader2 size={14} className="text-amber-400 animate-spin shrink-0" />
              ) : (
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    aiReady ? 'bg-emerald-400 shadow-[0_0_8px_#34D399]' : 'bg-rose-400'
                  }`}
                />
              )}
              <span className="text-xs font-medium tracking-tight whitespace-nowrap">
                {status}
              </span>
            </div>
          </div>
        </div>

        {/* Selector de Planillas */}
        {sheets.length > 0 && (
          <div className="flex items-center bg-[#090B10]/80 p-1 rounded-xl border border-white/[0.08] max-w-[460px] overflow-x-auto">
            {sheets.map((s, idx) => {
              const filledCount = s.slots.filter((sl) => sl.photoId).length;
              const isActive = idx === activeSheetIdx;
              return (
                <button
                  key={s.id}
                  onClick={() => {
                    setActiveSheetIdx(idx);
                    setSelectedSlotId(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-150 active:scale-[0.97] flex items-center gap-1.5 cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-950/60'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <span>{s.name}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded font-mono ${
                      isActive ? 'bg-black/25 text-indigo-100' : 'bg-white/[0.06] text-slate-400'
                    }`}
                  >
                    {filledCount}/{s.slots.length}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Acciones Derecha */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNotesModal(true)}
            className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] active:scale-[0.97] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Info size={13} className="text-amber-400" />
            Notas
          </button>

          <button
            onClick={() => {
              setTutorialStep(0);
              setShowTutorial(true);
            }}
            className="px-3 py-1.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] active:scale-[0.97] border border-white/[0.08] text-xs font-medium text-slate-200 flex items-center gap-1.5 transition cursor-pointer"
          >
            <HelpCircle size={13} className="text-indigo-400" />
            Guía
          </button>

          <button
            onClick={handleExportSheet}
            disabled={!activeSheet || loading.exporting}
            className="px-4 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.97] disabled:bg-white/[0.05] disabled:text-slate-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-indigo-950/50 transition cursor-pointer min-w-[126px] justify-center"
          >
            {loading.exporting ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                Generando...
              </>
            ) : (
              <>
                <Download size={13} strokeWidth={2.2} />
                Exportar PNG
              </>
            )}
          </button>
        </div>
      </header>

      {/* CUERPO PRINCIPAL */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* SIDEBAR IZQUIERDA */}
        <aside className="w-[328px] bg-[#0E1117] border-r border-white/[0.08] flex flex-col p-3.5 gap-3.5 z-10 shrink-0">
          {/* Bloque 1: Plantillas */}
          <div className="p-3.5 rounded-2xl bg-[#151923] border border-white/[0.07]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-indigo-500/15 border border-indigo-400/20 flex items-center justify-center">
                  <Layers size={13} className="text-indigo-400" />
                </div>
                <span className="text-xs font-semibold tracking-tight text-white">
                  1. Plantillas ({sheets.length})
                </span>
              </div>
              <label
                className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${
                  loading.templates.active
                    ? 'bg-indigo-500/20 border-indigo-400/30 text-indigo-200 cursor-wait'
                    : 'cursor-pointer bg-indigo-500/15 hover:bg-indigo-500/25 active:scale-[0.97] border-indigo-400/25 text-indigo-300'
                }`}
              >
                {loading.templates.active ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    {loading.templates.current}/{loading.templates.total}
                  </>
                ) : (
                  <>
                    <Plus size={13} /> Agregar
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
            <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
              Cambía entre las planillas arriba o sumá nuevas hojas.
            </p>
          </div>

          {/* Bloque 2: Bandeja de Fotos */}
          <div className="p-3.5 rounded-2xl bg-[#151923] border border-white/[0.07] flex-1 flex flex-col min-h-0">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-400/20 flex items-center justify-center">
                  <ImageIcon size={13} className="text-amber-400" />
                </div>
                <span className="text-xs font-semibold tracking-tight text-white">
                  2. Rostros ({photos.length})
                </span>
              </div>
              <label
                className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition ${
                  loading.photos.active
                    ? 'bg-white/[0.08] border-white/15 text-amber-300 cursor-wait'
                    : 'cursor-pointer bg-white/[0.07] hover:bg-white/[0.12] active:scale-[0.97] border-white/10 text-white'
                }`}
              >
                {loading.photos.active ? (
                  <>
                    <Loader2 size={12} className="animate-spin text-amber-400" />
                    {loading.photos.current}/{loading.photos.total}
                  </>
                ) : (
                  <>
                    <Upload size={12} /> Subir más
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
              <div className="mb-3 p-2.5 rounded-xl bg-[#0E1117] border border-amber-400/20">
                <div className="flex items-center justify-between text-[11px] mb-1.5">
                  <span className="text-amber-300 font-medium flex items-center gap-1.5">
                    <Loader2 size={11} className="animate-spin" />
                    Detectando rostros...
                  </span>
                  <span className="font-mono text-slate-300">
                    {loading.photos.current}/{loading.photos.total} ({photoProgressPercent}%)
                  </span>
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
              onClick={handleAutoFillAll}
              disabled={!photos.length || !sheets.length || loading.autoFill || loading.photos.active}
              className="w-full mb-3 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 active:scale-[0.98] disabled:from-white/[0.05] disabled:to-white/[0.05] disabled:text-slate-600 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/15 transition cursor-pointer"
            >
              {loading.autoFill ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Encuadrando rostros...
                </>
              ) : (
                <>
                  <Sparkles size={14} /> Auto-completar con IA
                </>
              )}
            </button>

            <p className="text-[11px] text-slate-400 mb-2">
              Arrastrá una foto hacia cualquier personaje para reemplazar su cara.
            </p>
            <div className="grid grid-cols-3 gap-2 overflow-y-auto pr-1 flex-1 content-start">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  draggable
                  onDragStart={() => setDraggedPhotoId(photo.id)}
                  onDragEnd={() => setDraggedPhotoId(null)}
                  className="relative aspect-square rounded-xl overflow-hidden border border-white/10 hover:border-amber-400 cursor-grab active:cursor-grabbing active:scale-95 transition-transform group bg-black/40"
                >
                  <img src={photo.url} alt="" className="w-full h-full object-cover" />
                  {photo.faceBox && (
                    <span
                      title="Rostro detectado por IA"
                      className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0E1117]"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* WORKSPACE CENTRAL */}
        <main
          className="flex-1 relative bg-[#080A0F] overflow-hidden"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (!draggedPhotoId || !stageRef.current || !activeSheet) return;
            const stage = stageRef.current;
            stage.setPointersPositions(e.nativeEvent);
            const pointer = stage.getPointerPosition();
            if (!pointer) return;

            const realX = (pointer.x - stage.x()) / stage.scaleX();
            const realY = (pointer.y - stage.y()) / stage.scaleY();

            const hitSlot = activeSheet.slots.find(
              (s) => Math.hypot(realX - s.x, realY - s.y) <= s.r * 1.3
            );
            if (hitSlot) {
              assignPhotoToSpecificSlot(hitSlot.id, draggedPhotoId);
            }
          }}
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(99,102,241,0.07),transparent_65%)] pointer-events-none" />

          {/* OVERLAY DE LOADING */}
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

          {/* INSPECTOR FLOTANTE */}
          {selectedSlot && selectedSlot.photoId && (
            <div className="absolute top-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-2xl bg-[#151923]/90 backdrop-blur-2xl border border-indigo-400/25 shadow-2xl">
              <span className="text-[11px] font-semibold text-amber-400 flex items-center gap-1">
                <Crosshair size={13} /> Pivote
              </span>

              <div className="h-3.5 w-[1px] bg-white/10" />

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">Escala</span>
                <input
                  type="range"
                  min={0.05}
                  max={2.5}
                  step={0.01}
                  value={selectedSlot.scale}
                  onChange={(e) =>
                    updateSlotTransform(selectedSlot.id, { scale: parseFloat(e.target.value) })
                  }
                  className="w-24 accent-amber-400 cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-400">Giro</span>
                <input
                  type="range"
                  min={-60}
                  max={60}
                  step={1}
                  value={Math.round(selectedSlot.rotation)}
                  onChange={(e) =>
                    updateSlotTransform(selectedSlot.id, { rotation: parseFloat(e.target.value) })
                  }
                  className="w-20 accent-indigo-400 cursor-pointer"
                />
              </div>

              <div className="h-3.5 w-[1px] bg-white/10" />

              <button
                onClick={recenterSelectedFace}
                className="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 active:scale-95 border border-indigo-400/25 text-[11px] font-medium text-indigo-200 transition cursor-pointer"
              >
                Centrar
              </button>

              <button
                onClick={clearSelectedSlot}
                title="Quitar foto"
                className="p-1.5 rounded-lg hover:bg-rose-500/20 active:scale-95 text-rose-400 transition cursor-pointer"
              >
                <Trash2 size={13} />
              </button>
            </div>
          )}

          {/* CONTROLES DE ZOOM */}
          <div className="absolute bottom-5 right-5 z-20 flex items-center gap-1 bg-[#151923]/90 backdrop-blur-2xl border border-white/10 p-1 rounded-xl shadow-xl">
            <button
              onClick={() => setStageScale((s) => Math.max(0.05, +(s - 0.05).toFixed(2)))}
              className="p-1.5 hover:bg-white/10 active:scale-95 rounded-lg text-slate-200 transition cursor-pointer"
              title="Alejar"
            >
              <ZoomOut size={14} />
            </button>
            <span className="text-[11px] font-mono px-2 text-indigo-300 min-w-[44px] text-center">
              {Math.round(stageScale * 100)}%
            </span>
            <button
              onClick={() => setStageScale((s) => Math.min(3, +(s + 0.1).toFixed(2)))}
              className="p-1.5 hover:bg-white/10 active:scale-95 rounded-lg text-slate-200 transition cursor-pointer"
              title="Acercar"
            >
              <ZoomIn size={14} />
            </button>
            <div className="w-[1px] h-3.5 bg-white/10 mx-0.5" />
            <button
              onClick={() => {
                if (!activeSheet) return;
                const fit = Math.min((canvasSize.height - 60) / activeSheet.height, 0.72);
                setStageScale(fit);
                setStagePos({
                  x: Math.max(40, (canvasSize.width - activeSheet.width * fit) / 2),
                  y: 28,
                });
              }}
              className="px-2.5 py-1.5 hover:bg-white/10 active:scale-95 rounded-lg text-slate-200 text-[11px] font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="Volver a tamaño original"
            >
              <RotateCcw size={13} />
              <span>Volver a tamaño original</span>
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
                  setSelectedSlotId(null);
                }
              }}
            >
              <Layer>
                <Rect
                  name="bg-sheet"
                  x={0}
                  y={0}
                  width={activeSheet.width}
                  height={activeSheet.height}
                  fill="#ffffff"
                  shadowColor="black"
                  shadowBlur={40}
                  shadowOpacity={0.75}
                />

                {activeSheet.slots.map((slot) => {
                  const photoObj = photos.find((p) => p.id === slot.photoId);
                  const isSelected = slot.id === selectedSlotId;
                  const anchorX = slot.x + slot.panX;
                  const anchorY = slot.y + slot.panY;

                  return (
                    <Group
                      key={`${slot.id}-${slot.photoId || 'empty'}-${slot.scale.toFixed(3)}`}
                      clipFunc={(ctx) => {
                        ctx.arc(slot.x, slot.y, slot.r, 0, Math.PI * 2, false);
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
                          onClick={() => setSelectedSlotId(slot.id)}
                          onTap={() => setSelectedSlotId(slot.id)}
                          onDragStart={(e) => {
                            e.cancelBubble = true;
                            setSelectedSlotId(slot.id);
                          }}
                          onDragMove={(e) => {
                            e.cancelBubble = true;
                            if (pivotDotRef.current) {
                              pivotDotRef.current.position({ x: e.target.x(), y: e.target.y() });
                            }
                          }}
                          onDragEnd={(e) => {
                            e.cancelBubble = true;
                            updateSlotTransform(slot.id, {
                              panX: e.target.x() - slot.x,
                              panY: e.target.y() - slot.y,
                            });
                          }}
                          onTransform={(e) => {
                            const node = e.target;
                            node.position({ x: anchorX, y: anchorY });
                          }}
                          onTransformEnd={(e) => {
                            const node = e.target;
                            node.position({ x: anchorX, y: anchorY });
                            updateSlotTransform(slot.id, {
                              scale: node.scaleX(),
                              rotation: node.rotation(),
                            });
                          }}
                        >
                          <KonvaImage
                            image={photoObj.img}
                            x={-slot.faceCenterX}
                            y={-slot.faceCenterY}
                          />
                        </Group>
                      )}
                    </Group>
                  );
                })}

                <KonvaImage image={activeSheet.cleanCanvas} x={0} y={0} listening={false} />

                {selectedSlot && selectedSlot.photoId && (
                  <Group listening={false}>
                    <Circle
                      x={selectedSlot.x}
                      y={selectedSlot.y}
                      radius={selectedSlot.r}
                      stroke="#6366F1"
                      strokeWidth={2.5}
                      dash={[8, 6]}
                    />
                    <Circle
                      ref={pivotDotRef}
                      x={selectedSlot.x + selectedSlot.panX}
                      y={selectedSlot.y + selectedSlot.panY}
                      radius={5.5}
                      fill="#F59E0B"
                      stroke="#090B10"
                      strokeWidth={1.5}
                    />
                  </Group>
                )}

                <Transformer
                  ref={transformerRef}
                  centeredScaling={false}
                  keepRatio={true}
                  enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
                  rotateAnchorOffset={26}
                  borderStroke="#6366F1"
                  borderStrokeWidth={1.5}
                  anchorStroke="#6366F1"
                  anchorFill="#F59E0B"
                  anchorCornerRadius={3}
                  anchorSize={9}
                />
              </Layer>
            </Stage>
          )}
        </main>
      </div>

      {/* MODAL TUTORIAL */}
      {showTutorial && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#131722] border border-white/10 shadow-2xl overflow-hidden">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-400/25 text-[11px] font-semibold tracking-wide">
                  Paso {tutorialStep + 1} de {TUTORIAL_STEPS.length}
                </span>
                <button
                  onClick={closeTutorial}
                  className="text-xs text-slate-400 hover:text-white transition cursor-pointer"
                >
                  Omitir
                </button>
              </div>

              <h3 className="text-lg font-semibold text-white tracking-[-0.02em] mb-2">
                {TUTORIAL_STEPS[tutorialStep].title}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed mb-4">
                {TUTORIAL_STEPS[tutorialStep].description}
              </p>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/20 text-xs text-amber-200 leading-relaxed">
                💡 {TUTORIAL_STEPS[tutorialStep].tip}
              </div>

              <div className="flex items-center justify-between mt-6 pt-4 border-t border-white/[0.08]">
                <div className="flex gap-1.5">
                  {TUTORIAL_STEPS.map((_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 rounded-full transition-all ${
                        i === tutorialStep ? 'w-5 bg-indigo-500' : 'w-1.5 bg-white/15'
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {tutorialStep > 0 && (
                    <button
                      onClick={() => setTutorialStep((s) => s - 1)}
                      className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] active:scale-95 text-xs font-medium text-white flex items-center gap-1 transition cursor-pointer"
                    >
                      <ChevronLeft size={13} /> Anterior
                    </button>
                  )}

                  {tutorialStep < TUTORIAL_STEPS.length - 1 ? (
                    <button
                      onClick={() => setTutorialStep((s) => s + 1)}
                      className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                    >
                      Siguiente <ChevronRight size={13} />
                    </button>
                  ) : (
                    <button
                      onClick={closeTutorial}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Check size={13} strokeWidth={2.5} /> Comenzar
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
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#131722] border border-white/10 shadow-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-white tracking-[-0.02em]">
                Notas y Atajos
              </h3>
              <button
                onClick={() => setShowNotesModal(false)}
                className="p-1 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-slate-400 transition cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-2.5 text-xs text-slate-300 leading-relaxed">
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <strong className="text-amber-400 block mb-0.5">Pivote centrado</strong>
                El punto ámbar en el centro de la cara fija el origen de escala y rotación al arrastrar desde cualquier esquina.
              </div>

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <strong className="text-indigo-300 block mb-0.5">Exportación 1:1</strong>
                La descarga en PNG respeta la resolución original de la plantilla sin pérdida de calidad.
              </div>

              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                <strong className="text-white block mb-1">Atajos de teclado</strong>
                <ul className="space-y-1 text-slate-400">
                  <li><span className="text-slate-200">Rueda del mouse:</span> Zoom sobre el cursor</li>
                  <li><span className="text-slate-200">Arrastrar fondo:</span> Mover la hoja</li>
                  <li><span className="text-slate-200">Suprimir:</span> Quitar foto seleccionada</li>
                  <li><span className="text-slate-200">Escape:</span> Deseleccionar</li>
                </ul>
              </div>
            </div>

            <button
              onClick={() => setShowNotesModal(false)}
              className="w-full mt-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-xs font-semibold text-white transition cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}