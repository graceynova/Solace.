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

type GradientDirection = 'vertical' | 'radial' | 'flat';

interface DualColorPair {
  base: string; // สีด้านล่าง/ฐานของไล่เฉด
  top: string; // สีหลักด้านบนที่ผู้ใช้เลือก
}

type DualColorMap = Record<string, DualColorPair>;
type LabelNodeMap = Record<string, HTMLDivElement | null>;
type LeaderLineMap = Record<string, SVGLineElement | null>;

interface PieSliceItem {
  id: string;
  label: string;
  amount: number;
  pct: number;
  color: string;
  baseColor: string;
}

interface SavedPie3DSceneConfig {
  innerRadiusRatio: number; // 0..0.72
  gap: number; // 0..40
  bevel: number; // 0..12
  extrudeDepth: number; // 0.24..1.0
  sideSegments: number; // 16..64
  bevelSegments: number; // 1..6
  smoothShading: boolean;
  donutMode: boolean;
  gradientDirection: GradientDirection;
  gradientFromY: number; // 0..1
  gradientToY: number; // 0..1
  gradientPower: number; // 0.2..2.5
  roughness: number; // 0..100
  metalness: number; // 0..100
  envMapIntensity: number; // 0..200
  shadowEnabled: boolean;
  shadowIntensity: number; // 0..100
  customDualColors: DualColorMap;
}

const PIE3D_STORAGE_KEY = 'grace_finance_pie3d_studio_v2';

const FACTORY_SCENE_CONFIG: SavedPie3DSceneConfig = {
  innerRadiusRatio: 0.44,
  gap: 10,
  bevel: 4,
  extrudeDepth: 0.56,
  sideSegments: 48,
  bevelSegments: 4,
  smoothShading: true,
  donutMode: false,
  gradientDirection: 'vertical',
  gradientFromY: 0.0,
  gradientToY: 1.0,
  gradientPower: 0.85,
  roughness: 18,
  metalness: 10,
  envMapIntensity: 115,
  shadowEnabled: true,
  shadowIntensity: 32,
  customDualColors: {},
};

const DEFAULT_STUDIO_PALETTE = [
  '#E7A5EC', // Pastel Orchid Pink
  '#9BBDE8', // Pastel Sky Blue
  '#8CE0A7', // Pastel Mint Green
  '#F9B872', // Soft Apricot
  '#F58C8C', // Soft Coral Red
  '#C5A3F5', // Lavender
  '#7DD3D8', // Soft Aqua
  '#F4D06F', // Warm Butter Yellow
  '#A5D67B', // Matcha Lime
  '#F29CC3', // Rose Pink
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

function normalizeHex(hex: string | undefined, fallback: string): string {
  const cleaned = (hex || '').trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(cleaned)) return cleaned.toUpperCase();
  return fallback;
}

function deriveRichBaseColor(topHex: string): string {
  const safe = normalizeHex(topHex, '#9BBDE8');
  const col = new THREE.Color(safe);
  const hsl = { h: 0, s: 0, l: 0 };
  col.getHSL(hsl);
  const nextS = Math.min(0.95, hsl.s * 1.18 + 0.06);
  const nextL = Math.max(0.24, hsl.l * 0.72);
  const derived = new THREE.Color().setHSL(hsl.h, nextS, nextL);
  return `#${derived.getHexString().toUpperCase()}`;
}

function loadSavedSceneConfig(): SavedPie3DSceneConfig {
  if (typeof window === 'undefined') return { ...FACTORY_SCENE_CONFIG };
  try {
    const raw = window.localStorage.getItem(PIE3D_STORAGE_KEY);
    if (!raw) return { ...FACTORY_SCENE_CONFIG };
    const p = JSON.parse(raw) as Partial<SavedPie3DSceneConfig>;
    return {
      innerRadiusRatio:
        typeof p.innerRadiusRatio === 'number'
          ? p.innerRadiusRatio
          : FACTORY_SCENE_CONFIG.innerRadiusRatio,
      gap: typeof p.gap === 'number' ? p.gap : FACTORY_SCENE_CONFIG.gap,
      bevel: typeof p.bevel === 'number' ? p.bevel : FACTORY_SCENE_CONFIG.bevel,
      extrudeDepth:
        typeof p.extrudeDepth === 'number'
          ? p.extrudeDepth
          : FACTORY_SCENE_CONFIG.extrudeDepth,
      sideSegments:
        typeof p.sideSegments === 'number'
          ? p.sideSegments
          : FACTORY_SCENE_CONFIG.sideSegments,
      bevelSegments:
        typeof p.bevelSegments === 'number'
          ? p.bevelSegments
          : FACTORY_SCENE_CONFIG.bevelSegments,
      smoothShading:
        typeof p.smoothShading === 'boolean'
          ? p.smoothShading
          : FACTORY_SCENE_CONFIG.smoothShading,
      donutMode:
        typeof p.donutMode === 'boolean'
          ? p.donutMode
          : FACTORY_SCENE_CONFIG.donutMode,
      gradientDirection:
        p.gradientDirection === 'vertical' ||
        p.gradientDirection === 'radial' ||
        p.gradientDirection === 'flat'
          ? p.gradientDirection
          : FACTORY_SCENE_CONFIG.gradientDirection,
      gradientFromY:
        typeof p.gradientFromY === 'number'
          ? p.gradientFromY
          : FACTORY_SCENE_CONFIG.gradientFromY,
      gradientToY:
        typeof p.gradientToY === 'number'
          ? p.gradientToY
          : FACTORY_SCENE_CONFIG.gradientToY,
      gradientPower:
        typeof p.gradientPower === 'number'
          ? p.gradientPower
          : FACTORY_SCENE_CONFIG.gradientPower,
      roughness:
        typeof p.roughness === 'number'
          ? p.roughness
          : FACTORY_SCENE_CONFIG.roughness,
      metalness:
        typeof p.metalness === 'number'
          ? p.metalness
          : FACTORY_SCENE_CONFIG.metalness,
      envMapIntensity:
        typeof p.envMapIntensity === 'number'
          ? p.envMapIntensity
          : FACTORY_SCENE_CONFIG.envMapIntensity,
      shadowEnabled:
        typeof p.shadowEnabled === 'boolean'
          ? p.shadowEnabled
          : FACTORY_SCENE_CONFIG.shadowEnabled,
      shadowIntensity:
        typeof p.shadowIntensity === 'number'
          ? p.shadowIntensity
          : FACTORY_SCENE_CONFIG.shadowIntensity,
      customDualColors:
        p.customDualColors && typeof p.customDualColors === 'object'
          ? p.customDualColors
          : {},
    };
  } catch {
    return { ...FACTORY_SCENE_CONFIG };
  }
}

function createBrightStudioEnvironment(
  renderer: THREE.WebGLRenderer
): { envTexture: THREE.Texture; dispose: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const bgGrad = ctx.createLinearGradient(0, 0, 0, 128);
    bgGrad.addColorStop(0, '#FFFFFF');
    bgGrad.addColorStop(0.45, '#FDFCFA');
    bgGrad.addColorStop(0.75, '#F5F3EE');
    bgGrad.addColorStop(1, '#EDEAE3');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 256, 128);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(24, 8, 86, 32);
    ctx.fillRect(142, 12, 92, 28);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fillRect(72, 48, 112, 22);
  }

  const equirectTex = new THREE.CanvasTexture(canvas);
  equirectTex.mapping = THREE.EquirectangularReflectionMapping;
  if ('colorSpace' in equirectTex && 'SRGBColorSpace' in THREE) {
    (equirectTex as any).colorSpace = (THREE as any).SRGBColorSpace;
  }

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromEquirectangular(equirectTex);

  return {
    envTexture: envRT.texture,
    dispose: () => {
      equirectTex.dispose();
      envRT.dispose();
      pmrem.dispose();
    },
  };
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
  bevelWorld: number
) {
  const total = slices.reduce((s, item) => s + Math.max(0, item.amount), 0);
  if (total <= 0) return [];

  let cursor = Math.PI * 0.68;
  const smallAngularGap = slices.length > 1 ? 0.012 : 0;

  return slices.map((item) => {
    const fraction = Math.max(0, item.amount) / total;
    const rawSpan = Math.max(0.05, fraction * Math.PI * 2);
    const angularGap = Math.min(smallAngularGap, rawSpan * 0.22);
    const startAngle = cursor + angularGap / 2;
    const endAngle = cursor + rawSpan - angularGap / 2;
    const midAngle = (startAngle + endAngle) / 2;
    cursor += rawSpan;

    const maxBevelByArc =
      (endAngle - startAngle) * Math.max(innerRadius, outerRadius * 0.34) * 0.24;
    const sliceBevelSize = Math.max(
      0,
      Math.min(bevelWorld, maxBevelByArc, (outerRadius - innerRadius) * 0.22)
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

function applySliceVertexGradient(
  geometry: THREE.BufferGeometry,
  topHex: string,
  baseHex: string,
  direction: GradientDirection,
  fromY: number,
  toY: number,
  power: number,
  outerRadius: number,
  innerRadius: number
) {
  geometry.computeBoundingBox();
  const bbox = geometry.boundingBox;
  const posAttr = geometry.attributes.position;
  if (!bbox || !posAttr) return;

  const zMin = bbox.min.z;
  const zMax = bbox.max.z;
  const zSpan = Math.max(0.0001, zMax - zMin);
  const rSpan = Math.max(0.0001, outerRadius - innerRadius);

  const topCol = new THREE.Color(topHex);
  const baseCol = new THREE.Color(baseHex);
  const tempCol = new THREE.Color();

  const colors = new Float32Array(posAttr.count * 3);
  const safeFrom = Math.min(0.95, Math.max(0, fromY));
  const safeTo = Math.max(safeFrom + 0.05, Math.min(1, toY));
  const safePower = Math.max(0.15, Math.min(3, power));

  for (let i = 0; i < posAttr.count; i += 1) {
    let tNorm = 1;
    if (direction === 'vertical') {
      const z = posAttr.getZ(i);
      const u = (z - zMin) / zSpan;
      const mapped = Math.max(
        0,
        Math.min(1, (u - safeFrom) / (safeTo - safeFrom))
      );
      tNorm = Math.pow(mapped, safePower);
    } else if (direction === 'radial') {
      const x = posAttr.getX(i);
      const y = posAttr.getY(i);
      const r = Math.hypot(x, y);
      const u = (r - innerRadius) / rSpan;
      const mapped = Math.max(
        0,
        Math.min(1, (u - safeFrom) / (safeTo - safeFrom))
      );
      tNorm = Math.pow(mapped, safePower);
    } else {
      tNorm = 1;
    }

    tempCol.lerpColors(baseCol, topCol, tNorm);
    colors[i * 3] = tempCol.r;
    colors[i * 3 + 1] = tempCol.g;
    colors[i * 3 + 2] = tempCol.b;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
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

  const initialCfg = useMemo(() => loadSavedSceneConfig(), []);
  const [innerRadiusRatio, setInnerRadiusRatio] = useState<number>(
    initialCfg.innerRadiusRatio
  );
  const [gap, setGap] = useState<number>(initialCfg.gap);
  const [bevel, setBevel] = useState<number>(initialCfg.bevel);
  const [extrudeDepth, setExtrudeDepth] = useState<number>(
    initialCfg.extrudeDepth
  );
  const [sideSegments, setSideSegments] = useState<number>(
    initialCfg.sideSegments
  );
  const [bevelSegments, setBevelSegments] = useState<number>(
    initialCfg.bevelSegments
  );
  const [smoothShading, setSmoothShading] = useState<boolean>(
    initialCfg.smoothShading
  );
  const [donutMode, setDonutMode] = useState<boolean>(initialCfg.donutMode);

  const [gradientDirection, setGradientDirection] =
    useState<GradientDirection>(initialCfg.gradientDirection);
  const [gradientFromY, setGradientFromY] = useState<number>(
    initialCfg.gradientFromY
  );
  const [gradientToY, setGradientToY] = useState<number>(
    initialCfg.gradientToY
  );
  const [gradientPower, setGradientPower] = useState<number>(
    initialCfg.gradientPower
  );

  const [roughness, setRoughness] = useState<number>(initialCfg.roughness);
  const [metalness, setMetalness] = useState<number>(initialCfg.metalness);
  const [envMapIntensity, setEnvMapIntensity] = useState<number>(
    initialCfg.envMapIntensity
  );

  const [shadowEnabled, setShadowEnabled] = useState<boolean>(
    initialCfg.shadowEnabled
  );
  const [shadowIntensity, setShadowIntensity] = useState<number>(
    initialCfg.shadowIntensity
  );

  const [customDualColors, setCustomDualColors] = useState<DualColorMap>(
    initialCfg.customDualColors
  );

  const [pauseRotation, setPauseRotation] = useState<boolean>(false);
  const [explodeAll, setExplodeAll] = useState<boolean>(false);
  const [consoleOpen, setConsoleOpen] = useState<boolean>(false);
  const [fullViewOpen, setFullViewOpen] = useState<boolean>(false);
  const [resetViewSignal, setResetViewSignal] = useState<number>(0);
  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);
  const [pinnedSliceId, setPinnedSliceId] = useState<string | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<string>('');

  const mountRef = useRef<HTMLDivElement | null>(null);
  const fullViewMountRef = useRef<HTMLDivElement | null>(null);
  const labelNodesRef = useRef<LabelNodeMap>({});
  const leaderLinesRef = useRef<LeaderLineMap>({});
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

      const defaultTop = normalizeHex(
        cat?.color,
        DEFAULT_STUDIO_PALETTE[idx % DEFAULT_STUDIO_PALETTE.length]
      );
      const customPair = customDualColors[catId];
      const topColor = customPair?.top
        ? normalizeHex(customPair.top, defaultTop)
        : defaultTop;
      const baseColor = customPair?.base
        ? normalizeHex(customPair.base, deriveRichBaseColor(topColor))
        : deriveRichBaseColor(topColor);

      return {
        id: catId,
        label,
        amount,
        pct: totalSum > 0 ? (amount / totalSum) * 100 : 0,
        color: topColor,
        baseColor,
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
    customDualColors,
  ]);

  const orbitStateRef = useRef({
    rotY: -0.35,
    rotX: 0.62,
    zoom: 6.45,
    targetRotY: -0.35,
    targetRotX: 0.62,
    targetZoom: 6.45,
  });

  useEffect(() => {
    orbitStateRef.current.targetRotY = -0.35;
    orbitStateRef.current.targetRotX = 0.62;
    orbitStateRef.current.targetZoom = 6.45;
  }, [resetViewSignal]);

  useEffect(() => {
    const container = fullViewOpen ? fullViewMountRef.current : mountRef.current;
    if (!container || slices.length === 0) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 480;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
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
    renderer.shadowMap.enabled = shadowEnabled;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const studioEnv = createBrightStudioEnvironment(renderer);
    scene.environment = studioEnv.envTexture;

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.38);
    scene.add(ambientLight);

    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xf6f4ef, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 0.88);
    keyLight.position.set(3.2, 8.0, 5.5);
    keyLight.castShadow = shadowEnabled;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.radius = 5;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.48);
    rimLight.position.set(-5.0, 3.5, 4.5);
    scene.add(rimLight);

    const shadowPlaneGeo = new THREE.PlaneGeometry(12, 12);
    const shadowPlaneMat = new THREE.ShadowMaterial({
      opacity: shadowEnabled ? (shadowIntensity / 100) * 0.24 : 0,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.position.set(0, -1.55, -0.35);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const pivotGroup = new THREE.Group();
    pivotGroup.position.y = 0.08;
    scene.add(pivotGroup);

    const outerRadius = 1.72;
    const effectiveInnerRatio = donutMode
      ? Math.max(0.22, innerRadiusRatio)
      : 0;
    const innerRadius = outerRadius * effectiveInnerRatio;
    const bevelWorld = (bevel / 12) * 0.095;
    const baseGapOffset = slices.length > 1 ? (gap / 40) * 0.22 : 0;
    const extraExplodeOffset = slices.length > 1 ? 0.3 : 0;

    const computedLayouts = buildSeparatedSliceLayouts(
      slices,
      outerRadius,
      innerRadius,
      bevelWorld
    );

    const createdGeometries: THREE.BufferGeometry[] = [shadowPlaneGeo];
    const createdMaterials: THREE.Material[] = [shadowPlaneMat];
    const createdMeshes: THREE.Mesh[] = [];

    const roughnessVal = Math.max(0.04, Math.min(1, roughness / 100));
    const metalnessVal = Math.max(0, Math.min(0.85, (metalness / 100) * 0.72));
    const envIntensityVal = (envMapIntensity / 100) * 0.85;

    computedLayouts.forEach((item) => {
      const shape = createSliceShape(
        item.startAngle,
        item.endAngle,
        outerRadius,
        innerRadius
      );

      const sliceBevel = item.sliceBevelSize;
      const bevelThick = Math.min(sliceBevel * 1.15, extrudeDepth * 0.28);
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: extrudeDepth,
        bevelEnabled: sliceBevel > 0.002,
        bevelSegments: smoothShading ? Math.max(1, bevelSegments) : 1,
        steps: 1,
        bevelSize: sliceBevel,
        bevelThickness: bevelThick,
        curveSegments: Math.max(16, Math.min(64, Math.round(sideSegments))),
      });

      geometry.translate(0, 0, -extrudeDepth / 2);
      geometry.computeVertexNormals();

      applySliceVertexGradient(
        geometry,
        item.color,
        item.baseColor,
        gradientDirection,
        gradientFromY,
        gradientToY,
        gradientPower,
        outerRadius,
        innerRadius
      );

      createdGeometries.push(geometry);

      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: roughnessVal,
        metalness: metalnessVal,
        envMapIntensity: envIntensityVal,
        flatShading: !smoothShading,
        emissive: new THREE.Color(item.color),
        emissiveIntensity: 0.16,
      });
      createdMaterials.push(material);

      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = shadowEnabled;
      mesh.receiveShadow = false;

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

      const initialRadial =
        baseGapOffset + (explodeAllRef.current ? extraExplodeOffset : 0);

      const isSmallSlice = item.pct < 11.5;
      const faceRadius =
        innerRadius > 0.05
          ? (innerRadius + outerRadius) * 0.52
          : outerRadius * 0.58;
      const topZ = extrudeDepth / 2 + bevelThick + 0.03;

      mesh.userData = {
        sliceId: item.id,
        pct: item.pct,
        isSmallSlice,
        baseDir,
        explodeDir,
        baseGapOffset,
        extraExplodeOffset,
        faceLocalPos: new THREE.Vector3(
          Math.cos(item.midAngle) * faceRadius,
          Math.sin(item.midAngle) * faceRadius,
          topZ
        ),
        rimLocalPos: new THREE.Vector3(
          Math.cos(item.midAngle) * (outerRadius * 0.92),
          Math.sin(item.midAngle) * (outerRadius * 0.92),
          topZ
        ),
        outerLabelLocalPos: new THREE.Vector3(
          Math.cos(item.midAngle) * (outerRadius + 0.62),
          Math.sin(item.midAngle) * (outerRadius + 0.62),
          topZ + 0.24
        ),
        currentPos: explodeDir.clone().multiplyScalar(initialRadial),
      };

      mesh.position.copy(mesh.userData.currentPos);
      pivotGroup.add(mesh);
      createdMeshes.push(mesh);
    });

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
            4.2,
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
          -1.15,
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
        4.2,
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

    let stageW = width;
    let stageH = height;

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            if (!container) return;
            stageW = container.clientWidth || 640;
            stageH = container.clientHeight || 480;
            camera.aspect = stageW / stageH;
            camera.updateProjectionMatrix();
            renderer.setSize(stageW, stageH);
          })
        : null;
    resizeObserver?.observe(container);

    const projVec = new THREE.Vector3();
    const rimProjVec = new THREE.Vector3();
    const outerProjVec = new THREE.Vector3();

    const projectWorldToStage = (worldPos: THREE.Vector3, out: THREE.Vector3) => {
      out.copy(worldPos).project(camera);
      return {
        x: (out.x * 0.5 + 0.5) * stageW,
        y: (-out.y * 0.5 + 0.5) * stageH,
      };
    };

    let frameId = 0;
    const animate = () => {
      frameId = window.requestAnimationFrame(animate);

      const orbit = orbitStateRef.current;
      if (!isDragging && !pauseRotationRef.current) {
        orbit.targetRotY += 0.0026;
      }

      orbit.rotY += (orbit.targetRotY - orbit.rotY) * 0.1;
      orbit.rotX += (orbit.targetRotX - orbit.rotX) * 0.1;
      orbit.zoom += (orbit.targetZoom - orbit.zoom) * 0.12;

      pivotGroup.rotation.x = -Math.PI * 0.34 + orbit.rotX * 0.52;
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

      for (const mesh of createdMeshes) {
        const ud = mesh.userData as {
          sliceId: string;
          baseDir: THREE.Vector3;
          explodeDir: THREE.Vector3;
          baseGapOffset: number;
          extraExplodeOffset: number;
          currentPos: THREE.Vector3;
        };

        const isHighlighted = activeHighlight === ud.sliceId;
        const targetVec = new THREE.Vector3(0, 0, 0);
        const radialDist =
          ud.baseGapOffset + (isExploded ? ud.extraExplodeOffset : 0);

        if (radialDist > 0) {
          targetVec.addScaledVector(ud.explodeDir, radialDist);
        }
        if (isHighlighted) {
          targetVec.addScaledVector(ud.baseDir, 0.16);
          targetVec.z += 0.2;
        }

        ud.currentPos.lerp(targetVec, 0.14);
        mesh.position.copy(ud.currentPos);
      }

      pivotGroup.updateMatrixWorld(true);
      camera.updateMatrixWorld();

      renderer.render(scene, camera);

      const smallLabels: Array<{
        sliceId: string;
        rimX: number;
        rimY: number;
        labelX: number;
        labelY: number;
      }> = [];

      for (const mesh of createdMeshes) {
        const ud = mesh.userData as {
          sliceId: string;
          isSmallSlice: boolean;
          faceLocalPos: THREE.Vector3;
          rimLocalPos: THREE.Vector3;
          outerLabelLocalPos: THREE.Vector3;
        };

        const labelEl = labelNodesRef.current[ud.sliceId];
        const lineEl = leaderLinesRef.current[ud.sliceId];
        if (!labelEl) continue;

        if (!ud.isSmallSlice) {
          const worldFace = ud.faceLocalPos.clone().applyMatrix4(mesh.matrixWorld);
          const pt = projectWorldToStage(worldFace, projVec);
          labelEl.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
          labelEl.style.opacity = '1';
          if (lineEl) lineEl.style.opacity = '0';
        } else {
          const worldRim = ud.rimLocalPos.clone().applyMatrix4(mesh.matrixWorld);
          const worldOut = ud.outerLabelLocalPos
            .clone()
            .applyMatrix4(mesh.matrixWorld);
          const rimPt = projectWorldToStage(worldRim, rimProjVec);
          const outPt = projectWorldToStage(worldOut, outerProjVec);

          smallLabels.push({
            sliceId: ud.sliceId,
            rimX: rimPt.x,
            rimY: rimPt.y,
            labelX: Math.max(54, Math.min(stageW - 54, outPt.x)),
            labelY: Math.max(66, Math.min(stageH - 68, outPt.y)),
          });
        }
      }

      smallLabels.sort((a, b) => a.labelY - b.labelY);
      for (let i = 1; i < smallLabels.length; i += 1) {
        const prev = smallLabels[i - 1];
        const cur = smallLabels[i];
        if (
          Math.abs(cur.labelX - prev.labelX) < 88 &&
          cur.labelY - prev.labelY < 32
        ) {
          cur.labelY = Math.min(stageH - 68, prev.labelY + 32);
        }
      }

      for (const item of smallLabels) {
        const labelEl = labelNodesRef.current[item.sliceId];
        const lineEl = leaderLinesRef.current[item.sliceId];
        if (labelEl) {
          labelEl.style.transform = `translate3d(${item.labelX.toFixed(1)}px, ${item.labelY.toFixed(1)}px, 0) translate(-50%, -50%)`;
          labelEl.style.opacity = '1';
        }
        if (lineEl) {
          const dx = item.labelX - item.rimX;
          const dy = item.labelY - item.rimY;
          const dist = Math.hypot(dx, dy) || 1;
          const shorten = Math.min(18, dist * 0.35);
          const x2 = item.labelX - (dx / dist) * shorten;
          const y2 = item.labelY - (dy / dist) * shorten;
          lineEl.setAttribute('x1', item.rimX.toFixed(1));
          lineEl.setAttribute('y1', item.rimY.toFixed(1));
          lineEl.setAttribute('x2', x2.toFixed(1));
          lineEl.setAttribute('y2', y2.toFixed(1));
          lineEl.style.opacity = '1';
        }
      }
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
      createdGeometries.forEach((g) => g.dispose());
      createdMaterials.forEach((m) => m.dispose());
      studioEnv.dispose();
      renderer.dispose();
    };
  }, [
    slices,
    donutMode,
    innerRadiusRatio,
    gap,
    bevel,
    extrudeDepth,
    sideSegments,
    bevelSegments,
    smoothShading,
    gradientDirection,
    gradientFromY,
    gradientToY,
    gradientPower,
    roughness,
    metalness,
    envMapIntensity,
    shadowEnabled,
    shadowIntensity,
    fullViewOpen,
    consoleOpen,
  ]);

  const activeSlice = useMemo(() => {
    const id = hoveredSliceId || pinnedSliceId;
    if (!id) return null;
    return slices.find((s) => s.id === id) || null;
  }, [slices, hoveredSliceId, pinnedSliceId]);

  const monthNames = lang === 'th' ? MONTH_LABELS_TH : MONTH_LABELS_EN;

  const handleUpdateDualColor = (
    catId: string,
    which: 'base' | 'top',
    hex: string,
    fallbackTop: string,
    fallbackBase: string
  ) => {
    setCustomDualColors((prev) => {
      const existing = prev[catId] || { base: fallbackBase, top: fallbackTop };
      return {
        ...prev,
        [catId]: {
          ...existing,
          [which]: hex,
        },
      };
    });
  };

  const handleSaveDefaultConfig = () => {
    const payload: SavedPie3DSceneConfig = {
      innerRadiusRatio,
      gap,
      bevel,
      extrudeDepth,
      sideSegments,
      bevelSegments,
      smoothShading,
      donutMode,
      gradientDirection,
      gradientFromY,
      gradientToY,
      gradientPower,
      roughness,
      metalness,
      envMapIntensity,
      shadowEnabled,
      shadowIntensity,
      customDualColors,
    };
    try {
      window.localStorage.setItem(PIE3D_STORAGE_KEY, JSON.stringify(payload));
      setSaveFeedback(
        lang === 'th' ? '✓ บันทึกค่าเริ่มต้นแล้ว' : '✓ Saved as default'
      );
      window.setTimeout(() => setSaveFeedback(''), 2200);
    } catch {
      // ignore storage errors
    }
  };

  const handleResetFactoryConfig = () => {
    setInnerRadiusRatio(FACTORY_SCENE_CONFIG.innerRadiusRatio);
    setGap(FACTORY_SCENE_CONFIG.gap);
    setBevel(FACTORY_SCENE_CONFIG.bevel);
    setExtrudeDepth(FACTORY_SCENE_CONFIG.extrudeDepth);
    setSideSegments(FACTORY_SCENE_CONFIG.sideSegments);
    setBevelSegments(FACTORY_SCENE_CONFIG.bevelSegments);
    setSmoothShading(FACTORY_SCENE_CONFIG.smoothShading);
    setDonutMode(FACTORY_SCENE_CONFIG.donutMode);
    setGradientDirection(FACTORY_SCENE_CONFIG.gradientDirection);
    setGradientFromY(FACTORY_SCENE_CONFIG.gradientFromY);
    setGradientToY(FACTORY_SCENE_CONFIG.gradientToY);
    setGradientPower(FACTORY_SCENE_CONFIG.gradientPower);
    setRoughness(FACTORY_SCENE_CONFIG.roughness);
    setMetalness(FACTORY_SCENE_CONFIG.metalness);
    setEnvMapIntensity(FACTORY_SCENE_CONFIG.envMapIntensity);
    setShadowEnabled(FACTORY_SCENE_CONFIG.shadowEnabled);
    setShadowIntensity(FACTORY_SCENE_CONFIG.shadowIntensity);
    setCustomDualColors({});
    try {
      window.localStorage.removeItem(PIE3D_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const chartTitle =
    flowType === 'expense'
      ? lang === 'th'
        ? '3D Pie Chart — รายจ่าย'
        : '3D Pie Chart — Expenses'
      : lang === 'th'
        ? '3D Pie Chart — รายรับ'
        : '3D Pie Chart — Revenue';

  const renderFloatingLabelsLayer = () => (
    <>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible"
      >
        {slices.slice(0, 10).map((s) => (
          <line
            key={`line-${s.id}`}
            ref={(el) => {
              leaderLinesRef.current[s.id] = el;
            }}
            stroke="#18181B"
            strokeOpacity="0.28"
            strokeWidth="1"
            style={{ opacity: 0 }}
          />
        ))}
      </svg>

      <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none">
        {slices.slice(0, 10).map((s) => {
          const isSmall = s.pct < 11.5;
          return (
            <div
              key={`lbl-${s.id}`}
              ref={(el) => {
                labelNodesRef.current[s.id] = el;
              }}
              style={{
                opacity: 0,
                willChange: 'transform',
                textShadow: '0 1px 6px rgba(255,255,255,0.65)',
              }}
              className="absolute left-0 top-0 text-center leading-tight tabular-nums"
            >
              <div
                className={`font-semibold text-[#18181B] whitespace-nowrap ${
                  isSmall ? 'text-[10.5px] sm:text-xs' : 'text-xs sm:text-[13px]'
                }`}
              >
                {s.label.length > 14 ? `${s.label.slice(0, 13)}…` : s.label}
              </div>
              <div className="text-[10px] sm:text-[11px] font-medium text-[#3F3F46] whitespace-nowrap">
                {s.pct.toFixed(1)}%
              </div>
            </div>
          );
        })}
      </div>
    </>
  );

  const renderSceneSettingsPanel = () => (
    <aside className="w-full lg:w-[292px] xl:w-[306px] shrink-0 bg-white/95 backdrop-blur-md border-t lg:border-t-0 lg:border-l border-[#18181B]/8 flex flex-col max-h-[540px] lg:max-h-[620px]">
      <div className="shrink-0 px-4 py-3 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#18181B]">Scene Settings</h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetFactoryConfig}
            className="rounded-lg bg-[#F4F4F5] hover:bg-[#E4E4E7] px-2 py-1 text-[10.5px] text-[#52525B] cursor-pointer transition"
          >
            Factory
          </button>
          <button
            type="button"
            onClick={() => setConsoleOpen(false)}
            aria-label="Close Scene Settings"
            className="h-7 w-7 rounded-lg bg-[#F4F4F5] hover:bg-[#E4E4E7] text-xs text-[#18181B] flex items-center justify-center cursor-pointer transition"
          >
            ✕
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-4 text-[11.5px] tabular-nums">
        {/* Geometry Controls */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Inner Radius</span>
            <input
              type="range"
              min={0}
              max={0.7}
              step={0.01}
              value={donutMode ? innerRadiusRatio : 0}
              onChange={(e) => {
                const v = Number(e.target.value);
                setDonutMode(v > 0.02);
                setInnerRadiusRatio(v);
              }}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">
              {Math.round((donutMode ? innerRadiusRatio : 0) * 100)}
            </span>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Gap</span>
            <input
              type="range"
              min={0}
              max={40}
              step={1}
              value={gap}
              onChange={(e) => setGap(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">{gap}</span>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Bevel</span>
            <input
              type="range"
              min={0}
              max={12}
              step={1}
              value={bevel}
              onChange={(e) => setBevel(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">{bevel}</span>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Depth</span>
            <input
              type="range"
              min={0.24}
              max={1.0}
              step={0.02}
              value={extrudeDepth}
              onChange={(e) => setExtrudeDepth(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">
              {extrudeDepth.toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Side Segments</span>
            <input
              type="range"
              min={16}
              max={64}
              step={4}
              value={sideSegments}
              onChange={(e) => setSideSegments(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">{sideSegments}</span>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Bevel Segments</span>
            <input
              type="range"
              min={1}
              max={6}
              step={1}
              value={bevelSegments}
              onChange={(e) => setBevelSegments(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">{bevelSegments}</span>
          </div>

          <div className="flex items-center justify-between pt-0.5">
            <span className="text-[#52525B]">Smooth Shading</span>
            <button
              type="button"
              role="switch"
              aria-checked={smoothShading}
              onClick={() => setSmoothShading((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition cursor-pointer ${
                smoothShading ? 'bg-[#5B7CFA]' : 'bg-[#D4D4D8]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition ${
                  smoothShading ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        </div>

        {/* GRADIENT Section */}
        <div className="pt-3 border-t border-[#18181B]/8 space-y-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
            GRADIENT
          </p>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[#52525B]">Direction</span>
            <div className="w-36">
              <DropdownSelect
                value={gradientDirection}
                onChange={(val) =>
                  setGradientDirection(val as GradientDirection)
                }
                ariaLabel="Gradient Direction"
                options={[
                  { value: 'vertical', label: 'Vertical (Y)' },
                  { value: 'radial', label: 'Radial' },
                  { value: 'flat', label: 'Flat Solid' },
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">From Y</span>
            <input
              type="range"
              min={0}
              max={0.9}
              step={0.05}
              value={gradientFromY}
              onChange={(e) => setGradientFromY(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">
              {gradientFromY.toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">To Y</span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={gradientToY}
              onChange={(e) => setGradientToY(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">
              {gradientToY.toFixed(2)}
            </span>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Curve (Power)</span>
            <input
              type="range"
              min={0.2}
              max={2.4}
              step={0.05}
              value={gradientPower}
              onChange={(e) => setGradientPower(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">
              {gradientPower.toFixed(2)}
            </span>
          </div>

          {slices.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {slices.slice(0, 8).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="text-[#52525B] truncate max-w-[120px]">
                    {s.label}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <input
                      type="color"
                      value={s.baseColor}
                      title="Base gradient color"
                      onChange={(e) =>
                        handleUpdateDualColor(
                          s.id,
                          'base',
                          e.target.value,
                          s.color,
                          s.baseColor
                        )
                      }
                      className="h-5 w-7 rounded border border-black/15 bg-transparent cursor-pointer p-0"
                    />
                    <span className="text-[#A1A1AA] text-[10px]">–</span>
                    <input
                      type="color"
                      value={s.color}
                      title="Main top color"
                      onChange={(e) =>
                        handleUpdateDualColor(
                          s.id,
                          'top',
                          e.target.value,
                          s.color,
                          s.baseColor
                        )
                      }
                      className="h-5 w-7 rounded border border-black/15 bg-transparent cursor-pointer p-0"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* MATERIAL Section */}
        <div className="pt-3 border-t border-[#18181B]/8 space-y-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
            MATERIAL
          </p>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Roughness</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={roughness}
              onChange={(e) => setRoughness(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">{roughness}</span>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Metalness</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={metalness}
              onChange={(e) => setMetalness(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">{metalness}</span>
          </div>

          <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
            <span className="text-[#52525B]">Env Intensity</span>
            <input
              type="range"
              min={0}
              max={200}
              step={5}
              value={envMapIntensity}
              onChange={(e) => setEnvMapIntensity(Number(e.target.value))}
              className="w-full accent-[#5B7CFA] cursor-pointer h-1"
            />
            <span className="text-right text-[#71717A]">{envMapIntensity}</span>
          </div>
        </div>

        {/* GROUND SHADOW Section */}
        <div className="pt-3 border-t border-[#18181B]/8 space-y-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
            GROUND SHADOW
          </p>

          <div className="flex items-center justify-between">
            <span className="text-[#52525B]">Enabled</span>
            <button
              type="button"
              role="switch"
              aria-checked={shadowEnabled}
              onClick={() => setShadowEnabled((prev) => !prev)}
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition cursor-pointer ${
                shadowEnabled ? 'bg-[#5B7CFA]' : 'bg-[#D4D4D8]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition ${
                  shadowEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>

          {shadowEnabled && (
            <div className="grid grid-cols-[96px_1fr_34px] items-center gap-2">
              <span className="text-[#52525B]">Intensity</span>
              <input
                type="range"
                min={0}
                max={100}
                step={2}
                value={shadowIntensity}
                onChange={(e) => setShadowIntensity(Number(e.target.value))}
                className="w-full accent-[#5B7CFA] cursor-pointer h-1"
              />
              <span className="text-right text-[#71717A]">
                {shadowIntensity}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="shrink-0 p-3.5 border-t border-[#18181B]/8 bg-white">
        <button
          type="button"
          onClick={handleSaveDefaultConfig}
          className="w-full rounded-xl gf-tactile-dark py-2 text-xs text-white cursor-pointer"
        >
          {saveFeedback ||
            (lang === 'th' ? 'บันทึกเป็นค่าเริ่มต้น' : 'Save to Default')}
        </button>
      </div>
    </aside>
  );

  return (
    <section
      style={{
        background:
          'radial-gradient(circle at 50% 42%, #F9F7F3 0%, #F1EEE8 62%, #EAE6DE 100%)',
      }}
      className="rounded-[28px] sm:rounded-[32px] ring-1 ring-[#18181B]/8 shadow-[0_20px_50px_-24px_rgba(24,24,27,0.16)] overflow-hidden"
    >
      <div className="flex flex-col lg:flex-row relative">
        {/* ==================== MAIN 3D STUDIO STAGE ==================== */}
        <div className="flex-1 min-w-0 relative min-h-[480px] sm:min-h-[540px] lg:min-h-[590px] flex flex-col justify-between">
          {/* 1. Top Overlay */}
          <div className="relative z-20 p-4 sm:p-5 flex items-start justify-between gap-3 pointer-events-none">
            <div className="pointer-events-auto min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#18181B]">
                  {chartTitle}
                </h2>
                <span className="rounded-full bg-white/75 backdrop-blur-xs ring-1 ring-[#18181B]/8 px-2.5 py-0.5 text-[11px] text-[#52525B]">
                  {scopeMode === 'selected'
                    ? resolvedAccountName ||
                      (lang === 'th' ? 'บัตรที่เลือก' : 'Selected Card')
                    : lang === 'th'
                      ? 'ทุกบัญชีรวมกัน'
                      : 'All Accounts'}
                </span>
              </div>

              <p className="text-[11px] text-[#71717A] leading-snug">
                {slices.length}{' '}
                {lang === 'th'
                  ? 'หมวดหมู่ · ลากเพื่อหมุน 360° · เลื่อนเพื่อซูม · แตะชิ้นกราฟเพื่อดูยอด'
                  : 'categories · Drag to rotate · Scroll to zoom · Tap slice to inspect'}
              </p>

              <div className="w-full overflow-x-auto py-1.5 -mx-1 px-1">
                <div className="inline-flex items-center gap-2 flex-nowrap min-w-max">
                  <button
                    type="button"
                    onClick={() => setResetViewSignal((n) => n + 1)}
                    className="rounded-xl gf-tactile-light px-3 py-1.5 text-[11px] text-[#18181B] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {lang === 'th' ? 'รีเซ็ตมุม' : 'Reset View'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setPauseRotation((prev) => !prev)}
                    className={`rounded-xl px-3 py-1.5 text-[11px] cursor-pointer whitespace-nowrap shrink-0 ${
                      pauseRotation
                        ? 'gf-tactile-dark text-white'
                        : 'gf-tactile-light text-[#18181B]'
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
                    className={`rounded-xl px-3 py-1.5 text-[11px] cursor-pointer whitespace-nowrap shrink-0 ${
                      explodeAll
                        ? 'gf-tactile-dark text-white'
                        : 'gf-tactile-light text-[#18181B]'
                    }`}
                  >
                    {lang === 'th' ? 'แยกชิ้นกราฟ' : 'Explode All'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDonutMode((prev) => !prev)}
                    className={`rounded-xl px-3 py-1.5 text-[11px] cursor-pointer whitespace-nowrap shrink-0 ${
                      donutMode
                        ? 'gf-tactile-dark text-white'
                        : 'gf-tactile-light text-[#18181B]'
                    }`}
                  >
                    {lang === 'th' ? 'โหมดโดนัท' : 'Donut Mode'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setFullViewOpen(true)}
                    className="rounded-xl gf-tactile-light px-3 py-1.5 text-[11px] text-[#18181B] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    ⛶ {lang === 'th' ? 'เต็มจอ' : 'Full View'}
                  </button>
                </div>
              </div>
            </div>

            <div className="pointer-events-auto shrink-0">
              <button
                type="button"
                onClick={() => setConsoleOpen((prev) => !prev)}
                aria-label="Toggle Scene Settings"
                title="Scene Settings"
                className={`h-9 w-9 rounded-full flex items-center justify-center text-sm cursor-pointer transition ${
                  consoleOpen
                    ? 'gf-tactile-dark text-white'
                    : 'gf-tactile-light text-[#18181B]'
                }`}
              >
                {consoleOpen ? '✕' : '⚙'}
              </button>
            </div>
          </div>

          {activeSlice && (
            <div className="pointer-events-auto absolute left-4 sm:left-5 top-[132px] sm:top-[136px] z-20">
              <div className="rounded-2xl bg-white/94 backdrop-blur-md px-3.5 py-2 ring-1 ring-[#18181B]/10 shadow-md flex items-center gap-2.5 tabular-nums">
                <span
                  style={{ backgroundColor: activeSlice.color }}
                  className="h-3 w-3 rounded-full ring-1 ring-black/10 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#18181B] leading-tight truncate max-w-[140px]">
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
                    aria-label="Close slice detail"
                    className="h-5 w-5 rounded-full bg-[#F4F4F5] hover:bg-[#E4E4E7] text-[10px] text-[#52525B] flex items-center justify-center cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 2. Center 3D WebGL Canvas */}
          <div className="relative flex-1 min-h-[300px] sm:min-h-[340px] w-full">
            {slices.length === 0 ? (
              <div className="absolute inset-0 flex items-center justify-center p-8 text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'ไม่มีข้อมูลธุรกรรมในช่วงเวลาและบัญชีที่เลือก'
                  : 'No transactions in this account & period'}
              </div>
            ) : (
              <div className="relative h-full w-full min-h-[300px] sm:min-h-[340px]">
                {shadowEnabled && (
                  <div
                    aria-hidden="true"
                    style={{
                      opacity: Math.max(0.05, (shadowIntensity / 100) * 0.72),
                      background:
                        'radial-gradient(ellipse at center, rgba(24,24,27,0.18) 0%, rgba(24,24,27,0.07) 44%, transparent 72%)',
                      filter: 'blur(10px)',
                    }}
                    className="pointer-events-none absolute left-1/2 bottom-6 -translate-x-1/2 w-[54%] max-w-[290px] h-11 rounded-full z-0"
                  />
                )}
                <div
                  ref={mountRef}
                  className="relative z-[1] h-full w-full min-h-[300px] sm:min-h-[340px]"
                />
                {!fullViewOpen && renderFloatingLabelsLayer()}
              </div>
            )}
          </div>

          {/* 3. Bottom Overlay */}
          <div className="relative z-20 p-3.5 sm:p-5 pt-1 flex flex-col md:flex-row md:items-end justify-between gap-3 pointer-events-none">
            <div className="pointer-events-auto flex flex-wrap items-center gap-2 max-w-full">
              <div className="inline-flex rounded-full bg-white/85 backdrop-blur-md p-0.5 ring-1 ring-[#18181B]/8 shadow-2xs text-[11px]">
                <button
                  type="button"
                  onClick={() => setScopeMode('selected')}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    scopeMode === 'selected'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'บัตรนี้' : 'This Card'}
                </button>
                <button
                  type="button"
                  onClick={() => setScopeMode('all')}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    scopeMode === 'all'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'ทุกบัญชี' : 'All Accounts'}
                </button>
              </div>

              <div className="inline-flex rounded-full bg-white/85 backdrop-blur-md p-0.5 ring-1 ring-[#18181B]/8 shadow-2xs text-[11px]">
                <button
                  type="button"
                  onClick={() => setFlowType('expense')}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    flowType === 'expense'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายจ่าย' : 'Expenses'}
                </button>
                <button
                  type="button"
                  onClick={() => setFlowType('income')}
                  className={`rounded-full px-3 py-1 transition cursor-pointer ${
                    flowType === 'income'
                      ? 'bg-[#18181B] text-white'
                      : 'text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {lang === 'th' ? 'รายรับ' : 'Revenue'}
                </button>
              </div>

              <div className="inline-flex rounded-full bg-white/85 backdrop-blur-md p-0.5 ring-1 ring-[#18181B]/8 shadow-2xs text-[11px]">
                {(
                  [
                    { id: 'month', th: 'เดือน', en: 'Month' },
                    { id: 'quarter', th: 'ไตรมาส', en: 'Quarter' },
                    { id: 'year', th: 'ทั้งปี', en: 'Year' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriodMode(opt.id)}
                    className={`rounded-full px-2.5 py-1 transition cursor-pointer ${
                      periodMode === opt.id
                        ? 'bg-[#18181B] text-white'
                        : 'text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    {lang === 'th' ? opt.th : opt.en}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] tabular-nums">
                {periodMode === 'month' && (
                  <div className="w-32">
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
                  <div className="w-24">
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

                <div className="w-22">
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

                <span className="rounded-full bg-white/85 backdrop-blur-md px-3 py-1.5 text-[11px] text-[#52525B] ring-1 ring-[#18181B]/8 shadow-2xs whitespace-nowrap">
                  {lang === 'th' ? 'รวม:' : 'Total:'}{' '}
                  <strong className="text-[#18181B]">
                    {formatMoney(periodTotal, baseCurrency, locale)}
                  </strong>
                </span>
              </div>
            </div>

            {slices.length > 0 && !consoleOpen && (
              <div className="pointer-events-auto hidden md:block w-[206px] shrink-0 rounded-2xl bg-white/86 backdrop-blur-md p-3 ring-1 ring-[#18181B]/8 shadow-sm space-y-2 tabular-nums">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                  BREAKDOWN
                </p>
                <div className="space-y-1 max-h-[168px] overflow-y-auto pr-0.5">
                  {slices.map((item) => {
                    const isActive =
                      (hoveredSliceId || pinnedSliceId) === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onPointerEnter={(e) => {
                          if (e.pointerType === 'mouse') {
                            setHoveredSliceId(item.id);
                          }
                        }}
                        onPointerLeave={(e) => {
                          if (e.pointerType === 'mouse') setHoveredSliceId(null);
                        }}
                        onClick={() =>
                          setPinnedSliceId((prev) =>
                            prev === item.id ? null : item.id
                          )
                        }
                        className={`w-full rounded-lg px-2 py-1 text-[11px] flex items-center justify-between gap-2 transition cursor-pointer ${
                          isActive
                            ? 'bg-[#18181B]/8 text-[#18181B] font-medium'
                            : 'hover:bg-[#18181B]/4 text-[#3F3F46]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            style={{ backgroundColor: item.color }}
                            className="h-2.5 w-2.5 rounded-full shrink-0 ring-1 ring-black/10"
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="text-[#71717A] shrink-0">
                          {item.pct.toFixed(1)}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ==================== RIGHT DOCKED SCENE SETTINGS PANEL ==================== */}
        {consoleOpen && renderSceneSettingsPanel()}
      </div>

      {/* Compact Breakdown Strip สำหรับมือถือ หรือเมื่อเปิด Scene Settings */}
      {slices.length > 0 && (
        <div
          className={`${
            consoleOpen ? 'block' : 'block md:hidden'
          } bg-white/75 backdrop-blur-xs border-t border-[#18181B]/8 px-4 py-3 space-y-2 tabular-nums`}
        >
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
            <span>BREAKDOWN</span>
            <span>
              {slices.length} {lang === 'th' ? 'หมวดหมู่' : 'categories'}
            </span>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {slices.map((item) => {
              const isActive = (hoveredSliceId || pinnedSliceId) === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setPinnedSliceId((prev) =>
                      prev === item.id ? null : item.id
                    )
                  }
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs transition cursor-pointer shrink-0 whitespace-nowrap ${
                    isActive
                      ? 'bg-[#18181B] text-white'
                      : 'bg-white text-[#18181B] ring-1 ring-[#18181B]/8'
                  }`}
                >
                  <span
                    style={{ backgroundColor: item.color }}
                    className="h-2.5 w-2.5 rounded-full shrink-0 ring-1 ring-black/10"
                  />
                  <span>{item.label}</span>
                  <span
                    className={isActive ? 'text-white/80' : 'text-[#71717A]'}
                  >
                    {formatMoney(item.amount, baseCurrency, locale)} (
                    {item.pct.toFixed(1)}%)
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== FULL VIEW MODAL ==================== */}
      {fullViewOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setFullViewOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="3D Pie Chart Full View"
            className="fixed inset-0 z-[9990] bg-black/55 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                background:
                  'radial-gradient(circle at 50% 42%, #F9F7F3 0%, #F1EEE8 62%, #EAE6DE 100%)',
              }}
              className="w-full h-[100dvh] sm:h-[90dvh] sm:max-w-5xl rounded-none sm:rounded-[30px] ring-1 ring-[#18181B]/12 shadow-2xl flex flex-col overflow-hidden"
            >
              <div className="shrink-0 bg-white/92 backdrop-blur-md px-4 py-3 border-b border-[#18181B]/8 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-semibold text-[#18181B] truncate">
                    {chartTitle}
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
                    className="rounded-full gf-tactile-light px-3 py-1.5 text-xs text-[#18181B] cursor-pointer"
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

              <div className="flex-1 min-h-0 w-full relative">
                {shadowEnabled && (
                  <div
                    aria-hidden="true"
                    style={{
                      opacity: Math.max(0.05, (shadowIntensity / 100) * 0.72),
                      background:
                        'radial-gradient(ellipse at center, rgba(24,24,27,0.18) 0%, rgba(24,24,27,0.07) 44%, transparent 72%)',
                      filter: 'blur(12px)',
                    }}
                    className="pointer-events-none absolute left-1/2 bottom-10 -translate-x-1/2 w-[52%] max-w-[340px] h-12 rounded-full z-0"
                  />
                )}
                <div
                  ref={fullViewMountRef}
                  className="relative z-[1] w-full h-full"
                />
                {renderFloatingLabelsLayer()}
              </div>

              {slices.length > 0 && (
                <div className="shrink-0 bg-white/92 backdrop-blur-md border-t border-[#18181B]/8 px-4 py-3">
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
                              ? 'bg-[#18181B] text-white'
                              : 'bg-[#F7F7F6] text-[#52525B] ring-1 ring-[#18181B]/10'
                          }`}
                        >
                          <span
                            style={{ backgroundColor: s.color }}
                            className="h-2.5 w-2.5 rounded-full shrink-0 ring-1 ring-black/10"
                          />
                          <span>{s.label}</span>
                          <span
                            className={
                              isSel ? 'text-white/80' : 'text-[#71717A]'
                            }
                          >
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