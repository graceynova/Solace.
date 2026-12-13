import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { useFinance } from '../store/financeStore';
import { convertCurrencyAmount, formatMoney } from '../utils/financeCalc';
import { DropdownSelect } from './DropdownSelect';

export interface AccountRevenuePie3DProps {
  selectedAccountId?: string;
  selectedAccountName?: string;
  accountId?: string;
  accountName?: string;
}

interface PieSliceItem {
  id: string;
  label: string;
  amount: number;
  pct: number;
  color: string;
}

export interface SavedPie3DMaterialConfig {
  roughness: number;
  metalness: number;
  innerRadiusRatio: number;
  extrudeDepth: number;
  bevelSize: number;
  flatShading: boolean;
  donutMode: boolean;
  customColorsById: Record<string, string>;
}

export const PIE3D_STORAGE_KEY = 'grace_finance_pie3d_material_v1';
export const PIE3D_COLORS_UPDATED_EVENT = 'gf-pie3d-colors-updated';

const FACTORY_MATERIAL_CONFIG: SavedPie3DMaterialConfig = {
  roughness: 0.34,
  metalness: 0.12,
  innerRadiusRatio: 0.48,
  extrudeDepth: 0.52,
  bevelSize: 0.045,
  flatShading: false,
  donutMode: true,
  customColorsById: {},
};

const DEFAULT_SLICE_COLORS = [
  '#84CC16',
  '#14B8A6',
  '#8B5CF6',
  '#EC4899',
  '#F59E0B',
  '#3B82F6',
  '#F43F5E',
  '#10B981',
  '#6366F1',
  '#06B6D4',
];

const MONTH_LABELS_TH = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const MONTH_LABELS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function loadSavedMaterialConfig(): SavedPie3DMaterialConfig {
  if (typeof window === 'undefined') return { ...FACTORY_MATERIAL_CONFIG };
  try {
    const raw = window.localStorage.getItem(PIE3D_STORAGE_KEY);
    if (!raw) return { ...FACTORY_MATERIAL_CONFIG };
    const parsed = JSON.parse(raw) as Partial<SavedPie3DMaterialConfig>;
    return {
      roughness:
        typeof parsed.roughness === 'number'
          ? parsed.roughness
          : FACTORY_MATERIAL_CONFIG.roughness,
      metalness:
        typeof parsed.metalness === 'number'
          ? parsed.metalness
          : FACTORY_MATERIAL_CONFIG.metalness,
      innerRadiusRatio:
        typeof parsed.innerRadiusRatio === 'number'
          ? parsed.innerRadiusRatio
          : FACTORY_MATERIAL_CONFIG.innerRadiusRatio,
      extrudeDepth:
        typeof parsed.extrudeDepth === 'number'
          ? parsed.extrudeDepth
          : FACTORY_MATERIAL_CONFIG.extrudeDepth,
      bevelSize:
        typeof parsed.bevelSize === 'number'
          ? parsed.bevelSize
          : FACTORY_MATERIAL_CONFIG.bevelSize,
      flatShading:
        typeof parsed.flatShading === 'boolean'
          ? parsed.flatShading
          : FACTORY_MATERIAL_CONFIG.flatShading,
      donutMode:
        typeof parsed.donutMode === 'boolean'
          ? parsed.donutMode
          : FACTORY_MATERIAL_CONFIG.donutMode,
      customColorsById:
        parsed.customColorsById && typeof parsed.customColorsById === 'object'
          ? parsed.customColorsById
          : {},
    };
  } catch {
    return { ...FACTORY_MATERIAL_CONFIG };
  }
}

function createContactShadowTexture(
  donutMode: boolean,
  innerRadiusRatio: number
): THREE.CanvasTexture {
  const size = 256;
  const half = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);

    if (donutMode) {
      const clampedInner = Math.max(0.2, Math.min(0.72, innerRadiusRatio));
      const outerEdge = 0.72;
      const innerEdge = outerEdge * clampedInner;
      const fadeInStart = Math.max(0.02, innerEdge - 0.08);
      const midRing = (innerEdge + outerEdge) / 2;

      grad.addColorStop(0, 'rgba(24, 24, 27, 0)');
      grad.addColorStop(fadeInStart, 'rgba(24, 24, 27, 0)');
      grad.addColorStop(innerEdge, 'rgba(24, 24, 27, 0.16)');
      grad.addColorStop(midRing, 'rgba(24, 24, 27, 0.24)');
      grad.addColorStop(outerEdge, 'rgba(24, 24, 27, 0.2)');
      grad.addColorStop(0.83, 'rgba(24, 24, 27, 0.07)');
      grad.addColorStop(1, 'rgba(24, 24, 27, 0)');
    } else {
      grad.addColorStop(0, 'rgba(24, 24, 27, 0.22)');
      grad.addColorStop(0.66, 'rgba(24, 24, 27, 0.24)');
      grad.addColorStop(0.74, 'rgba(24, 24, 27, 0.16)');
      grad.addColorStop(0.84, 'rgba(24, 24, 27, 0.06)');
      grad.addColorStop(1, 'rgba(24, 24, 27, 0)');
    }

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

function createSliceShape(
  startAngle: number,
  endAngle: number,
  outerRadius: number,
  innerRadius: number
): THREE.Shape {
  const shape = new THREE.Shape();
  if (innerRadius > 0.01) {
    shape.absarc(0, 0, outerRadius, startAngle, endAngle, false);
    shape.lineTo(
      Math.cos(endAngle) * innerRadius,
      Math.sin(endAngle) * innerRadius
    );
    shape.absarc(0, 0, innerRadius, endAngle, startAngle, true);
    shape.closePath();
  } else {
    shape.moveTo(0, 0);
    shape.lineTo(
      Math.cos(startAngle) * outerRadius,
      Math.sin(startAngle) * outerRadius
    );
    shape.absarc(0, 0, outerRadius, startAngle, endAngle, false);
    shape.closePath();
  }
  return shape;
}

function buildSeparatedSliceLayouts(
  slices: PieSliceItem[],
  outerRadius: number,
  innerRadius: number,
  bevelSize: number
) {
  const total = slices.reduce((s, item) => s + Math.max(0, item.amount), 0);
  if (total <= 0) return [];

  let cursor = Math.PI / 2;
  const smallGap = slices.length > 1 ? 0.014 : 0;

  return slices.map((item) => {
    const fraction = Math.max(0, item.amount) / total;
    const rawSpan = Math.max(0.04, fraction * Math.PI * 2);
    const gap = Math.min(smallGap, rawSpan * 0.25);
    const startAngle = cursor + gap / 2;
    const endAngle = cursor + rawSpan - gap / 2;
    const midAngle = (startAngle + endAngle) / 2;
    cursor += rawSpan;

    const maxBevelByArc =
      (endAngle - startAngle) * Math.max(innerRadius, outerRadius * 0.35) * 0.25;
    const sliceBevelSize = Math.max(
      0,
      Math.min(bevelSize, maxBevelByArc, (outerRadius - innerRadius) * 0.22)
    );

    return {
      ...item,
      startAngle,
      endAngle,
      midAngle,
      explodeAngle: midAngle,
      sliceBevelSize,
    };
  });
}

export const AccountRevenuePie3D: React.FC<AccountRevenuePie3DProps> = ({
  selectedAccountId,
  selectedAccountName,
  accountId,
  accountName,
}) => {
  const { state, activeProfile, selectedYearMonth } = useFinance();
  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;

  const effectiveTargetAccountId = selectedAccountId || accountId || '';
  const resolvedAccountName =
    selectedAccountName ||
    accountName ||
    state.accounts.find((a) => a.id === effectiveTargetAccountId)?.name ||
    '';

  const initialParts = (selectedYearMonth || '2026-12').split('-');
  const [selectedYear, setSelectedYear] = useState<number>(
    Number(initialParts[0]) || new Date().getFullYear()
  );
  const [selectedMonth, setSelectedMonth] = useState<number>(
    Number(initialParts[1]) || new Date().getMonth() + 1
  );
  const [selectedQuarter, setSelectedQuarter] = useState<number>(
    Math.floor(((Number(initialParts[1]) || 1) - 1) / 3) + 1
  );
  const [periodMode, setPeriodMode] = useState<'month' | 'quarter' | 'year'>(
    'month'
  );
  const [scopeMode, setScopeMode] = useState<'selected' | 'all'>('selected');
  const [flowType, setFlowType] = useState<'expense' | 'income'>('expense');

  const initialMaterial = useMemo(() => loadSavedMaterialConfig(), []);
  const [roughness, setRoughness] = useState<number>(initialMaterial.roughness);
  const [metalness, setMetalness] = useState<number>(initialMaterial.metalness);
  const [innerRadiusRatio, setInnerRadiusRatio] = useState<number>(
    initialMaterial.innerRadiusRatio
  );
  const [extrudeDepth, setExtrudeDepth] = useState<number>(
    initialMaterial.extrudeDepth
  );
  const [bevelSize, setBevelSize] = useState<number>(initialMaterial.bevelSize);
  const [flatShading, setFlatShading] = useState<boolean>(
    initialMaterial.flatShading
  );
  const [donutMode, setDonutMode] = useState<boolean>(
    initialMaterial.donutMode
  );
  const [customColorsById, setCustomColorsById] = useState<
    Record<string, string>
  >(initialMaterial.customColorsById);

  const [pauseRotation, setPauseRotation] = useState<boolean>(false);
  const [explodeAll, setExplodeAll] = useState<boolean>(false);
  const [consoleOpen, setConsoleOpen] = useState<boolean>(false);
  const [fullViewOpen, setFullViewOpen] = useState<boolean>(false);
  const [resetViewSignal, setResetViewSignal] = useState<number>(0);
  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);
  const [pinnedSliceId, setPinnedSliceId] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string>('');
  const [colorSaveFeedback, setColorSaveFeedback] = useState<string>('');

  const mountRef = useRef<HTMLDivElement | null>(null);
  const fullViewMountRef = useRef<HTMLDivElement | null>(null);
  const meshesRef = useRef<THREE.Mesh[]>([]);
  const pauseRotationRef = useRef<boolean>(pauseRotation);
  const explodeAllRef = useRef<boolean>(explodeAll);
  const activeHighlightIdRef = useRef<string | null>(null);

  useEffect(() => {
    pauseRotationRef.current = pauseRotation;
  }, [pauseRotation]);

  useEffect(() => {
    explodeAllRef.current = explodeAll;
  }, [explodeAll]);

  useEffect(() => {
    activeHighlightIdRef.current = hoveredSliceId || pinnedSliceId;
  }, [hoveredSliceId, pinnedSliceId]);

  // รับค่าสี/วัสดุ 3D ที่ซิงก์มาจาก Cloud อัตโนมัติ
  useEffect(() => {
    const syncFromStorage = () => {
      const latest = loadSavedMaterialConfig();
      setRoughness(latest.roughness);
      setMetalness(latest.metalness);
      setInnerRadiusRatio(latest.innerRadiusRatio);
      setExtrudeDepth(latest.extrudeDepth);
      setBevelSize(latest.bevelSize);
      setFlatShading(latest.flatShading);
      setDonutMode(latest.donutMode);
      setCustomColorsById(latest.customColorsById);
    };
    window.addEventListener(PIE3D_COLORS_UPDATED_EVENT, syncFromStorage);
    window.addEventListener('storage', syncFromStorage);
    return () => {
      window.removeEventListener(PIE3D_COLORS_UPDATED_EVENT, syncFromStorage);
      window.removeEventListener('storage', syncFromStorage);
    };
  }, []);

  const yearOptions = useMemo(() => {
    const years = new Set<number>([selectedYear, new Date().getFullYear()]);
    for (const tx of state.transactions) {
      if (tx.profileId !== activeProfile.id) continue;
      const y = Number((tx.date || '').slice(0, 4));
      if (Number.isFinite(y) && y > 1990) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [state.transactions, activeProfile.id, selectedYear]);

  const { slices, periodTotal } = useMemo(() => {
    const totalsByCat = new Map<string, number>();

    for (const tx of state.transactions) {
      if (tx.profileId !== activeProfile.id) continue;
      if (tx.type !== flowType) continue;
      if (
        scopeMode === 'selected' &&
        effectiveTargetAccountId &&
        tx.accountId !== effectiveTargetAccountId
      ) {
        continue;
      }

      const [yStr, mStr] = (tx.date || '').split('-');
      const txY = Number(yStr);
      const txM = Number(mStr);
      if (txY !== selectedYear) continue;

      if (periodMode === 'month' && txM !== selectedMonth) continue;
      if (periodMode === 'quarter') {
        const q = Math.floor((txM - 1) / 3) + 1;
        if (q !== selectedQuarter) continue;
      }

      const val =
        typeof tx.baseAmount === 'number' && Number.isFinite(tx.baseAmount)
          ? tx.baseAmount
          : convertCurrencyAmount(
              tx.amount,
              tx.currency,
              baseCurrency,
              state.exchangeRatesToTHB
            );

      const catKey = tx.categoryId || 'uncategorized';
      totalsByCat.set(catKey, (totalsByCat.get(catKey) || 0) + Math.max(0, val));
    }

    const sortedEntries = Array.from(totalsByCat.entries())
      .filter(([, amt]) => amt > 0)
      .sort((a, b) => b[1] - a[1]);

    const totalSum = sortedEntries.reduce((sum, [, amt]) => sum + amt, 0);

    const mapped: PieSliceItem[] = sortedEntries.map(([catId, amount], idx) => {
      const cat = state.categories.find((c) => c.id === catId);
      const label =
        (lang === 'en' && cat?.nameEn ? cat.nameEn : cat?.name) ||
        (catId === 'uncategorized'
          ? lang === 'th'
            ? 'ไม่ระบุหมวดหมู่'
            : 'Uncategorized'
          : catId);
      const color =
        customColorsById[catId] ||
        cat?.color ||
        DEFAULT_SLICE_COLORS[idx % DEFAULT_SLICE_COLORS.length];

      return {
        id: catId,
        label,
        amount,
        pct: totalSum > 0 ? (amount / totalSum) * 100 : 0,
        color,
      };
    });

    return { slices: mapped, periodTotal: totalSum };
  }, [
    state.transactions,
    state.categories,
    state.exchangeRatesToTHB,
    activeProfile.id,
    flowType,
    scopeMode,
    effectiveTargetAccountId,
    selectedYear,
    periodMode,
    selectedMonth,
    selectedQuarter,
    baseCurrency,
    lang,
    customColorsById,
  ]);

  const orbitStateRef = useRef({
    rotY: -0.42,
    rotX: 0.64,
    zoom: 6.1,
    targetRotY: -0.42,
    targetRotX: 0.64,
    targetZoom: 6.1,
  });

  useEffect(() => {
    orbitStateRef.current.targetRotY = -0.42;
    orbitStateRef.current.targetRotX = 0.64;
    orbitStateRef.current.targetZoom = 6.1;
  }, [resetViewSignal]);

  useEffect(() => {
    const container = fullViewOpen ? fullViewMountRef.current : mountRef.current;
    if (!container || slices.length === 0) {
      meshesRef.current = [];
      return;
    }

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 360;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(0, 0, orbitStateRef.current.zoom);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.NoToneMapping;
    if ('outputColorSpace' in renderer && 'SRGBColorSpace' in THREE) {
      (renderer as any).outputColorSpace = (THREE as any).SRGBColorSpace;
    }
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.38);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xf3f4f6, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.05);
    keyLight.position.set(2.4, 6.4, 5.2);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.camera.left = -3.8;
    keyLight.shadow.camera.right = 3.8;
    keyLight.shadow.camera.top = 3.8;
    keyLight.shadow.camera.bottom = -3.8;
    keyLight.shadow.radius = 5;
    keyLight.shadow.bias = -0.0004;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf8fafc, 0.55);
    rimLight.position.set(-5.0, -2.5, 4.5);
    scene.add(rimLight);

    const pivotGroup = new THREE.Group();
    pivotGroup.position.y = 0.04;
    scene.add(pivotGroup);

    const outerRadius = 1.78;
    const innerRadius = donutMode ? outerRadius * innerRadiusRatio : 0;
    const floorZ = -extrudeDepth / 2;

    const shadowPlaneGeo = new THREE.PlaneGeometry(14, 14);
    const shadowPlaneMat = new THREE.ShadowMaterial({
      opacity: 0.22,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.position.set(0, 0, floorZ - 0.004);
    shadowPlane.receiveShadow = true;
    shadowPlane.renderOrder = 0;
    pivotGroup.add(shadowPlane);

    const contactShadowTex = createContactShadowTexture(
      donutMode,
      innerRadiusRatio
    );
    const contactPlaneSize = (outerRadius / 0.72) * 2;
    const contactShadowGeo = new THREE.PlaneGeometry(
      contactPlaneSize,
      contactPlaneSize
    );
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: explodeAllRef.current ? 0.28 : 0.9,
      depthWrite: false,
    });
    const contactShadowMesh = new THREE.Mesh(
      contactShadowGeo,
      contactShadowMat
    );
    contactShadowMesh.position.set(0, 0, floorZ - 0.008);
    contactShadowMesh.renderOrder = 1;
    pivotGroup.add(contactShadowMesh);

    const computedLayouts = buildSeparatedSliceLayouts(
      slices,
      outerRadius,
      innerRadius,
      bevelSize
    );

    const createdGeometries: THREE.BufferGeometry[] = [
      shadowPlaneGeo,
      contactShadowGeo,
    ];
    const createdMaterials: THREE.Material[] = [
      shadowPlaneMat,
      contactShadowMat,
    ];
    const createdMeshes: THREE.Mesh[] = [];
    const explodeDistance = computedLayouts.length > 1 ? 0.34 : 0;

    computedLayouts.forEach((item) => {
      const shape = createSliceShape(
        item.startAngle,
        item.endAngle,
        outerRadius,
        innerRadius
      );

      const sliceBevel = item.sliceBevelSize;
      const bevelThick =
        sliceBevel > 0.002
          ? Math.min(sliceBevel * 1.15, extrudeDepth * 0.25)
          : 0;
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: extrudeDepth,
        bevelEnabled: sliceBevel > 0.002,
        bevelSegments: flatShading ? 1 : 4,
        steps: 1,
        bevelSize: sliceBevel,
        bevelThickness: bevelThick,
        curveSegments: 44,
      });

      geometry.translate(0, 0, floorZ + bevelThick);
      geometry.computeVertexNormals();
      createdGeometries.push(geometry);

      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(item.color),
        roughness,
        metalness,
        flatShading,
        emissive: new THREE.Color(item.color),
        emissiveIntensity: 0.14,
      });
      createdMaterials.push(material);

      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.renderOrder = 2;

      const baseDir = new THREE.Vector3(
        Math.cos(item.midAngle),
        Math.sin(item.midAngle),
        0
      );
      const explodeDir = new THREE.Vector3(
        Math.cos(item.explodeAngle),
        Math.sin(item.explodeAngle),
        0
      );

      const initialExplode = explodeAllRef.current ? explodeDistance : 0;
      mesh.userData = {
        sliceId: item.id,
        baseDir,
        explodeDir,
        explodeDistance,
        currentPos: explodeDir.clone().multiplyScalar(initialExplode),
      };

      mesh.position.copy(mesh.userData.currentPos);
      pivotGroup.add(mesh);
      createdMeshes.push(mesh);
    });

    meshesRef.current = createdMeshes;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-99, -99);
    let isDragging = false;
    let prevX = 0;
    let prevY = 0;
    let downX = 0;
    let downY = 0;
    let totalDragDist = 0;
    let prevPinchDist = 0;

    const activePointers = new Map<number, { x: number; y: number }>();

    const raycastAtClientPoint = (
      clientX: number,
      clientY: number
    ): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(createdMeshes, false);
      return hits.length > 0 ? (hits[0].object.userData.sliceId as string) : null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        isDragging = true;
        prevX = e.clientX;
        prevY = e.clientY;
        downX = e.clientX;
        downY = e.clientY;
        totalDragDist = 0;
      } else if (activePointers.size === 2) {
        isDragging = false;
        totalDragDist = 999;
        const pts = Array.from(activePointers.values());
        prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (e.pointerType === 'mouse') {
        const rect = renderer.domElement.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
          pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        }
      }

      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (prevPinchDist > 0) {
          const delta = (prevPinchDist - dist) * 0.015;
          orbitStateRef.current.targetZoom = Math.max(
            4.1,
            Math.min(10.5, orbitStateRef.current.targetZoom + delta)
          );
        }
        prevPinchDist = dist;
        return;
      }

      if (isDragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        totalDragDist += Math.hypot(dx, dy);
        prevX = e.clientX;
        prevY = e.clientY;
        orbitStateRef.current.targetRotY += dx * 0.0085;
        orbitStateRef.current.targetRotX = Math.max(
          -0.85,
          Math.min(1.25, orbitStateRef.current.targetRotX + dy * 0.0085)
        );
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const movedFromDown = Math.hypot(e.clientX - downX, e.clientY - downY);
      const wasSingleTap =
        activePointers.size === 1 && totalDragDist < 10 && movedFromDown < 10;

      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) prevPinchDist = 0;
      if (activePointers.size === 0) isDragging = false;

      if (wasSingleTap) {
        const hitId = raycastAtClientPoint(e.clientX, e.clientY);
        setPinnedSliceId((prev) => {
          if (!hitId) return null;
          return prev === hitId ? null : hitId;
        });
      }
    };

    const handlePointerLeave = () => {
      activePointers.clear();
      prevPinchDist = 0;
      isDragging = false;
      pointerNdc.set(-99, -99);
      setHoveredSliceId(null);
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbitStateRef.current.targetZoom = Math.max(
        4.1,
        Math.min(10.5, orbitStateRef.current.targetZoom + e.deltaY * 0.004)
      );
    };

    const domEl = renderer.domElement;
    domEl.style.cursor = 'grab';
    domEl.style.touchAction = 'none';
    domEl.addEventListener('pointerdown', handlePointerDown);
    domEl.addEventListener('pointermove', handlePointerMove);
    domEl.addEventListener('pointerup', handlePointerUp);
    domEl.addEventListener('pointercancel', handlePointerUp);
    domEl.addEventListener('pointerleave', handlePointerLeave);
    domEl.addEventListener('wheel', handleWheel, { passive: false });

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!container) return;
            const w = container.clientWidth || 600;
            const h = container.clientHeight || 360;
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            renderer.setSize(w, h);
          })
        : null;
    resizeObserver?.observe(container);

    let frameId = 0;
    const animate = () => {
      frameId = window.requestAnimationFrame(animate);

      const orbit = orbitStateRef.current;
      if (!isDragging && !pauseRotationRef.current) {
        orbit.targetRotY += 0.0032;
      }

      orbit.rotY += (orbit.targetRotY - orbit.rotY) * 0.1;
      orbit.rotX += (orbit.targetRotX - orbit.rotX) * 0.1;
      orbit.zoom += (orbit.targetZoom - orbit.zoom) * 0.12;

      pivotGroup.rotation.x = -Math.PI * 0.34 + orbit.rotX * 0.55;
      pivotGroup.rotation.z = orbit.rotY;
      camera.position.z = orbit.zoom;

      if (!isDragging && pointerNdc.x > -2) {
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(createdMeshes, false);
        const hitId =
          hits.length > 0
            ? (hits[0].object.userData.sliceId as string)
            : null;
        setHoveredSliceId((prev) => (prev === hitId ? prev : hitId));
      }

      const isExploded = explodeAllRef.current;
      const activeHighlight = activeHighlightIdRef.current;

      const targetContactOpacity = isExploded ? 0.24 : 0.9;
      contactShadowMat.opacity +=
        (targetContactOpacity - contactShadowMat.opacity) * 0.12;

      for (const mesh of createdMeshes) {
        const {
          sliceId,
          baseDir,
          explodeDir,
          explodeDistance: expDist,
          currentPos,
        } = mesh.userData as {
          sliceId: string;
          baseDir: THREE.Vector3;
          explodeDir: THREE.Vector3;
          explodeDistance: number;
          currentPos: THREE.Vector3;
        };

        const isHighlighted = activeHighlight === sliceId;
        const targetVec = new THREE.Vector3(0, 0, 0);

        if (isExploded) {
          targetVec.addScaledVector(explodeDir, expDist);
        }
        if (isHighlighted) {
          targetVec.addScaledVector(baseDir, 0.18);
          targetVec.z += 0.2;
        }

        currentPos.lerp(targetVec, 0.14);
        mesh.position.copy(currentPos);
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      domEl.removeEventListener('pointerdown', handlePointerDown);
      domEl.removeEventListener('pointermove', handlePointerMove);
      domEl.removeEventListener('pointerup', handlePointerUp);
      domEl.removeEventListener('pointercancel', handlePointerUp);
      domEl.removeEventListener('pointerleave', handlePointerLeave);
      domEl.removeEventListener('wheel', handleWheel);
      contactShadowTex.dispose();
      createdGeometries.forEach((g) => g.dispose());
      createdMaterials.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [
    slices,
    donutMode,
    innerRadiusRatio,
    extrudeDepth,
    bevelSize,
    roughness,
    metalness,
    flatShading,
    fullViewOpen,
    consoleOpen,
  ]);

  const activeSlice = useMemo(() => {
    const id = hoveredSliceId || pinnedSliceId;
    if (!id) return null;
    return slices.find((s) => s.id === id) || null;
  }, [slices, hoveredSliceId, pinnedSliceId]);

  const monthNames = lang === 'th' ? MONTH_LABELS_TH : MONTH_LABELS_EN;

  const persistMaterialAndColors = (targetFeedback: 'all' | 'colors') => {
    const payload: SavedPie3DMaterialConfig = {
      roughness,
      metalness,
      innerRadiusRatio,
      extrudeDepth,
      bevelSize,
      flatShading,
      donutMode,
      customColorsById,
    };
    try {
      window.localStorage.setItem(PIE3D_STORAGE_KEY, JSON.stringify(payload));
      window.dispatchEvent(new Event(PIE3D_COLORS_UPDATED_EVENT));
      if (targetFeedback === 'colors') {
        setColorSaveFeedback(
          lang === 'th' ? '✓ บันทึกสีแล้ว' : '✓ Colors saved'
        );
        window.setTimeout(() => setColorSaveFeedback(''), 2200);
      } else {
        setSaveFeedback(
          lang === 'th' ? '✓ บันทึกค่าเริ่มต้นแล้ว' : '✓ Saved as default'
        );
        window.setTimeout(() => setSaveFeedback(''), 2200);
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleResetMaterial = () => {
    setRoughness(FACTORY_MATERIAL_CONFIG.roughness);
    setMetalness(FACTORY_MATERIAL_CONFIG.metalness);
    setInnerRadiusRatio(FACTORY_MATERIAL_CONFIG.innerRadiusRatio);
    setExtrudeDepth(FACTORY_MATERIAL_CONFIG.extrudeDepth);
    setBevelSize(FACTORY_MATERIAL_CONFIG.bevelSize);
    setFlatShading(FACTORY_MATERIAL_CONFIG.flatShading);
    setDonutMode(FACTORY_MATERIAL_CONFIG.donutMode);
    setCustomColorsById({});
    try {
      window.localStorage.removeItem(PIE3D_STORAGE_KEY);
      window.dispatchEvent(new Event(PIE3D_COLORS_UPDATED_EVENT));
    } catch {
      // ignore
    }
  };

  return (
    <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-4">
      {/* Row 1: Title + Single-Row Horizontally Scrollable Tactile Toolbar */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl tracking-tight text-[#18181B]">
                {lang === 'th'
                  ? 'สัดส่วนการใช้จ่ายและรายรับ (3D)'
                  : 'Spending Breakdown (3D)'}
              </h2>
              <span className="rounded-full bg-[#F7F7F6] ring-1 ring-[#18181B]/8 px-2.5 py-0.5 text-xs text-[#71717A]">
                {scopeMode === 'selected'
                  ? resolvedAccountName ||
                    (lang === 'th' ? 'บัญชีที่เลือก' : 'Selected Card')
                  : lang === 'th'
                    ? 'ทุกบัญชีรวมกัน'
                    : 'All Accounts'}
              </span>
            </div>
            <p className="text-xs text-[#71717A] mt-0.5">
              {lang === 'th'
                ? 'แตะที่ชิ้นส่วนเพื่อดูยอด · เปิดเต็มจอเพื่อหมุนและซูม 2 นิ้ว'
                : 'Tap any slice to inspect · Open Full View to rotate & pinch-zoom'}
            </p>
          </div>
        </div>

        {/* แถบปุ่มเครื่องมือ 6 ปุ่ม แบบ Tactile เรียงแถวเดียว Slide Horizontally */}
        <div className="w-full overflow-x-auto py-2.5 px-1 -mx-1">
          <div className="inline-flex items-center gap-2.5 flex-nowrap min-w-max">
            <button
              type="button"
              onClick={() => setFullViewOpen(true)}
              className="rounded-full gf-tactile-light px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              ⛶ {lang === 'th' ? 'เต็มจอ' : 'Full View'}
            </button>

            <button
              type="button"
              onClick={() => setResetViewSignal((n) => n + 1)}
              className="rounded-full gf-tactile-light px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              {lang === 'th' ? 'รีเซ็ตมุมมอง' : 'Reset View'}
            </button>

            <button
              type="button"
              onClick={() => setPauseRotation((prev) => !prev)}
              className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                pauseRotation ? 'gf-tactile-dark' : 'gf-tactile-light'
              }`}
            >
              {pauseRotation
                ? lang === 'th'
                  ? 'เล่นการหมุน'
                  : 'Resume Rotation'
                : lang === 'th'
                  ? 'หยุดหมุน'
                  : 'Pause Rotation'}
            </button>

            <button
              type="button"
              onClick={() => setExplodeAll((prev) => !prev)}
              className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                explodeAll ? 'gf-tactile-dark' : 'gf-tactile-light'
              }`}
            >
              {lang === 'th' ? 'แยกชิ้นกราฟ' : 'Explode All'}
            </button>

            <button
              type="button"
              onClick={() => setDonutMode((prev) => !prev)}
              className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                donutMode ? 'gf-tactile-dark' : 'gf-tactile-light'
              }`}
            >
              {lang === 'th' ? 'โหมดโดนัท' : 'Donut Mode'}
            </button>

            <button
              type="button"
              onClick={() => setConsoleOpen((prev) => !prev)}
              className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer whitespace-nowrap shrink-0 ${
                consoleOpen ? 'gf-tactile-dark' : 'gf-tactile-light'
              }`}
            >
              {lang === 'th' ? 'ตั้งค่า 3D (Console)' : 'Console'}
            </button>
          </div>
        </div>
      </div>

      {/* Row 2: Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
            <button
              type="button"
              onClick={() => setScopeMode('selected')}
              className={`rounded-xl px-3 py-1 transition cursor-pointer ${
                scopeMode === 'selected'
                  ? 'bg-[#18181B] text-white shadow-2xs'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'บัตรนี้' : 'This Card'}
            </button>
            <button
              type="button"
              onClick={() => setScopeMode('all')}
              className={`rounded-xl px-3 py-1 transition cursor-pointer ${
                scopeMode === 'all'
                  ? 'bg-[#18181B] text-white shadow-2xs'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'ทุกบัญชี' : 'All Accounts'}
            </button>
          </div>

          <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
            <button
              type="button"
              onClick={() => setFlowType('expense')}
              className={`rounded-xl px-3 py-1 transition cursor-pointer ${
                flowType === 'expense'
                  ? 'bg-[#18181B] text-white shadow-2xs'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'รายจ่าย' : 'Expenses'}
            </button>
            <button
              type="button"
              onClick={() => setFlowType('income')}
              className={`rounded-xl px-3 py-1 transition cursor-pointer ${
                flowType === 'income'
                  ? 'bg-[#18181B] text-white shadow-2xs'
                  : 'text-[#71717A] hover:text-[#18181B]'
              }`}
            >
              {lang === 'th' ? 'รายรับ' : 'Revenue'}
            </button>
          </div>

          <div className="inline-flex rounded-2xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8 text-xs">
            {(
              [
                { id: 'month', th: 'รายเดือน', en: 'Month' },
                { id: 'quarter', th: 'ไตรมาส', en: 'Quarter' },
                { id: 'year', th: 'ทั้งปี', en: 'Full Year' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriodMode(opt.id)}
                className={`rounded-xl px-3 py-1 transition cursor-pointer ${
                  periodMode === opt.id
                    ? 'bg-[#18181B] text-white shadow-2xs'
                    : 'text-[#71717A] hover:text-[#18181B]'
                }`}
              >
                {lang === 'th' ? opt.th : opt.en}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
          {periodMode === 'month' && (
            <div className="w-36">
              <DropdownSelect
                value={String(selectedMonth)}
                onChange={(val) => setSelectedMonth(Number(val))}
                ariaLabel="Month"
                options={monthNames.map((name, idx) => ({
                  value: String(idx + 1),
                  label: name,
                }))}
              />
            </div>
          )}

          {periodMode === 'quarter' && (
            <div className="w-28">
              <DropdownSelect
                value={String(selectedQuarter)}
                onChange={(val) => setSelectedQuarter(Number(val))}
                ariaLabel="Quarter"
                options={[1, 2, 3, 4].map((q) => ({
                  value: String(q),
                  label: `Q${q}`,
                }))}
              />
            </div>
          )}

          <div className="w-24">
            <DropdownSelect
              value={String(selectedYear)}
              onChange={(val) => setSelectedYear(Number(val))}
              ariaLabel="Year"
              options={yearOptions.map((y) => ({
                value: String(y),
                label: String(y),
              }))}
            />
          </div>

          <span className="rounded-full bg-[#F7F7F6] px-3 py-1.5 text-xs text-[#52525B] ring-1 ring-[#18181B]/8 whitespace-nowrap">
            {lang === 'th' ? 'ยอดรวมช่วงนี้:' : 'Period Total:'}{' '}
            <strong className="text-[#18181B]">
              {formatMoney(periodTotal, baseCurrency, locale)}
            </strong>
          </span>
        </div>
      </div>

      {/* Row 3: 3D Stage + Optional Console */}
      <div
        className={`grid grid-cols-1 gap-4 items-stretch ${
          consoleOpen ? 'lg:grid-cols-12' : ''
        }`}
      >
        <div
          className={`${
            consoleOpen ? 'lg:col-span-8' : 'w-full'
          } relative rounded-3xl bg-[#F7F7F6] ring-1 ring-[#18181B]/6 overflow-hidden min-h-[340px] sm:min-h-[380px] flex flex-col`}
        >
          <div className="absolute left-3.5 top-3.5 z-10 flex items-center gap-2">
            {activeSlice ? (
              <div className="rounded-2xl bg-white/95 backdrop-blur-md px-3.5 py-2 ring-1 ring-[#18181B]/12 shadow-md flex items-center gap-3 tabular-nums">
                <span
                  style={{ backgroundColor: activeSlice.color }}
                  className="h-3 w-3 rounded-full ring-1 ring-black/10 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#18181B] leading-tight truncate max-w-[140px]">
                    {activeSlice.label}
                  </p>
                  <p className="text-[11px] text-[#52525B] mt-0.5 whitespace-nowrap">
                    {formatMoney(activeSlice.amount, baseCurrency, locale)} ·{' '}
                    <strong className="text-[#18181B]">
                      {activeSlice.pct.toFixed(1)}%
                    </strong>
                  </p>
                </div>
                {pinnedSliceId && (
                  <button
                    type="button"
                    onClick={() => setPinnedSliceId(null)}
                    aria-label="Clear slice selection"
                    className="h-5 w-5 rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] text-[10px] text-[#71717A] hover:text-[#18181B] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    ✕
                  </button>
                )}
              </div>
            ) : (
              <span className="pointer-events-none rounded-full bg-white/90 backdrop-blur-xs px-3 py-1 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/8 shadow-2xs">
                {lang === 'th'
                  ? 'แตะที่ชิ้นส่วนเพื่อดูข้อมูล หรือเปิดเต็มจอ'
                  : 'Tap a slice to inspect or open Full View'}
              </span>
            )}
          </div>

          {slices.length === 0 ? (
            <div className="flex-1 flex items-center justify-center p-8 text-xs text-[#71717A]">
              {lang === 'th'
                ? 'ไม่มีข้อมูลธุรกรรมในช่วงเวลาและบัญชีที่เลือก'
                : 'No transactions in this account & period'}
            </div>
          ) : (
            <div
              ref={mountRef}
              className="relative z-[1] w-full flex-1 min-h-[340px] sm:min-h-[380px]"
            />
          )}
        </div>

        {/* 3D Chart & Material Console */}
        {consoleOpen && (
          <div className="lg:col-span-4 rounded-3xl bg-[#F7F7F6] p-4 sm:p-5 ring-1 ring-[#18181B]/8 flex flex-col justify-between space-y-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-medium text-[#18181B]">
                  3D Chart & Material Console
                </h3>
                <button
                  type="button"
                  onClick={handleResetMaterial}
                  className="text-xs text-[#71717A] hover:text-[#18181B] underline cursor-pointer"
                >
                  Factory
                </button>
              </div>

              <button
                type="button"
                onClick={() => persistMaterialAndColors('all')}
                className="w-full rounded-2xl gf-tactile-dark py-2 text-xs text-white cursor-pointer"
              >
                {saveFeedback ||
                  (lang === 'th' ? 'บันทึกเป็นค่าเริ่มต้น' : 'Save to Default')}
              </button>

              <div className="space-y-2.5 text-xs tabular-nums">
                <label className="block space-y-1">
                  <div className="flex justify-between text-[#52525B]">
                    <span>Roughness</span>
                    <span className="text-[#18181B]">
                      {roughness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.05}
                    max={1}
                    step={0.01}
                    value={roughness}
                    onChange={(e) => setRoughness(Number(e.target.value))}
                    className="w-full accent-[#18181B] cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[#52525B]">
                    <span>Metalness</span>
                    <span className="text-[#18181B]">
                      {metalness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.9}
                    step={0.01}
                    value={metalness}
                    onChange={(e) => setMetalness(Number(e.target.value))}
                    className="w-full accent-[#18181B] cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[#52525B]">
                    <span>Inner Radius</span>
                    <span className="text-[#18181B]">
                      {Math.round(innerRadiusRatio * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={0.72}
                    step={0.01}
                    value={innerRadiusRatio}
                    onChange={(e) =>
                      setInnerRadiusRatio(Number(e.target.value))
                    }
                    className="w-full accent-[#18181B] cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[#52525B]">
                    <span>Depth (Thickness)</span>
                    <span className="text-[#18181B]">
                      {extrudeDepth.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.18}
                    max={1.1}
                    step={0.02}
                    value={extrudeDepth}
                    onChange={(e) => setExtrudeDepth(Number(e.target.value))}
                    className="w-full accent-[#18181B] cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex justify-between text-[#52525B]">
                    <span>Bevel</span>
                    <span className="text-[#18181B]">
                      {bevelSize.toFixed(3)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.12}
                    step={0.005}
                    value={bevelSize}
                    onChange={(e) => setBevelSize(Number(e.target.value))}
                    className="w-full accent-[#18181B] cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between pt-1 cursor-pointer">
                  <span className="text-[#52525B]">Flat Shading</span>
                  <input
                    type="checkbox"
                    checked={flatShading}
                    onChange={(e) => setFlatShading(e.target.checked)}
                    className="h-4 w-4 accent-[#18181B] cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Slice Colors ครบทุกชิ้นส่วน + ปุ่มเซฟสีโดยตรง */}
            {slices.length > 0 && (
              <div className="pt-3 border-t border-[#18181B]/8 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-medium text-[#52525B]">
                    {lang === 'th'
                      ? `สีแต่ละหมวดหมู่ (${slices.length} ชิ้น)`
                      : `Slice Colors (${slices.length})`}
                  </p>
                  <button
                    type="button"
                    onClick={() => persistMaterialAndColors('colors')}
                    className="rounded-xl gf-tactile-dark px-3 py-1 text-[11px] text-white cursor-pointer whitespace-nowrap"
                  >
                    {colorSaveFeedback ||
                      (lang === 'th' ? 'บันทึกสี' : 'Save Colors')}
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                  {slices.map((s) => (
                    <label
                      key={s.id}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-2 py-1 text-[11px] ring-1 ring-[#18181B]/8 cursor-pointer"
                    >
                      <span
                        style={{ backgroundColor: s.color }}
                        className="relative h-4 w-4 rounded-full ring-1 ring-black/15 overflow-hidden shrink-0"
                      >
                        <input
                          type="color"
                          value={s.color}
                          onChange={(e) =>
                            setCustomColorsById((prev) => ({
                              ...prev,
                              [s.id]: e.target.value,
                            }))
                          }
                          className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                        />
                      </span>
                      <span className="truncate max-w-[90px] text-[#18181B]">
                        {s.label}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Row 4: Separate BREAKDOWN Panel */}
      {slices.length > 0 && (
        <div className="rounded-2xl bg-[#F7F7F6] p-4 ring-1 ring-[#18181B]/6 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-[#71717A]">
            <span>
              {lang === 'th' ? 'สัดส่วนหมวดหมู่ (BREAKDOWN)' : 'BREAKDOWN'}
            </span>
            <span className="tabular-nums">
              {slices.length} {lang === 'th' ? 'หมวดหมู่' : 'categories'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 tabular-nums">
            {slices.map((item) => {
              const isActive = (hoveredSliceId || pinnedSliceId) === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setHoveredSliceId(item.id);
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setHoveredSliceId(null);
                  }}
                  onClick={() =>
                    setPinnedSliceId((prev) =>
                      prev === item.id ? null : item.id
                    )
                  }
                  className={`rounded-xl px-3 py-2 text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                    isActive
                      ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium shadow-2xs'
                      : 'bg-white/85 hover:bg-white text-[#18181B] ring-1 ring-[#18181B]/6'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      style={{ backgroundColor: item.color }}
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                    />
                    <span className="truncate">{item.label}</span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[#18181B]">
                      {formatMoney(item.amount, baseCurrency, locale)}
                    </span>
                    <span className="text-[11px] text-[#71717A] w-10 text-right">
                      {item.pct.toFixed(1)}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Full View Modal */}
      {fullViewOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setFullViewOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="3D Spending Breakdown Full View"
            className="fixed inset-0 z-[9990] bg-black/55 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full h-[100dvh] sm:h-[90dvh] sm:max-w-5xl rounded-none sm:rounded-[30px] bg-[#F7F7F6] ring-1 ring-[#18181B]/12 shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="shrink-0 bg-white px-4 py-3 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base text-[#18181B] truncate">
                    {lang === 'th'
                      ? 'สัดส่วนการใช้จ่ายและรายรับ (3D เต็มจอ)'
                      : 'Spending Breakdown (3D Full View)'}
                  </h3>
                  <p className="text-[11px] text-[#71717A] truncate">
                    {activeSlice
                      ? `${activeSlice.label} · ${formatMoney(
                          activeSlice.amount,
                          baseCurrency,
                          locale
                        )} (${activeSlice.pct.toFixed(1)}%)`
                      : lang === 'th'
                        ? 'แตะชิ้นส่วนเพื่อดูยอด · ลาก 1 นิ้วเพื่อหมุน · ใช้ 2 นิ้วจีบเพื่อซูม'
                        : 'Tap a slice to inspect · Drag to rotate · Pinch to zoom'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setResetViewSignal((n) => n + 1)}
                    className="rounded-full bg-[#F7F7F6] hover:bg-[#EFEFEE] px-3 py-1.5 text-xs text-[#18181B] ring-1 ring-[#18181B]/10 cursor-pointer"
                  >
                    {lang === 'th' ? 'รีเซ็ตมุม' : 'Reset'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setFullViewOpen(false)}
                    aria-label="Close"
                    className="h-8 w-8 rounded-full bg-[#18181B] text-white text-xs flex items-center justify-center cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div
                ref={fullViewMountRef}
                className="flex-1 min-h-0 w-full relative"
              />

              {slices.length > 0 && (
                <div className="shrink-0 bg-white border-t border-[#18181B]/8 px-4 py-3">
                  <div className="flex items-center gap-2 overflow-x-auto py-1 tabular-nums">
                    {slices.map((s) => {
                      const isSel = (hoveredSliceId || pinnedSliceId) === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() =>
                            setPinnedSliceId((prev) =>
                              prev === s.id ? null : s.id
                            )
                          }
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition cursor-pointer shrink-0 whitespace-nowrap ${
                            isSel
                              ? 'bg-white text-[#18181B] ring-2 ring-[#18181B] font-medium'
                              : 'bg-[#F7F7F6] text-[#52525B] ring-1 ring-[#18181B]/10'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: s.color }}
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                          />
                          <span>{s.label}</span>
                          <span className="text-[#71717A]">
                            {s.pct.toFixed(1)}%
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </section>
  );
};