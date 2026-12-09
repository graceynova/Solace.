import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFinance } from '../store/financeStore';
import { convertCurrencyAmount, formatMoney } from '../utils/financeCalc';
import { DropdownSelect } from './DropdownSelect';

interface AccountRevenuePie3DProps {
  selectedAccountId: string;
  selectedAccountName: string;
}

type PeriodMode = 'month' | 'quarter' | 'year';
type FlowType = 'expense' | 'income';
type ScopeMode = 'selected' | 'all';

interface SliceDatum {
  id: string;
  label: string;
  amount: number;
  percent: number;
  color: string;
}

interface ComputedSliceGeometry extends SliceDatum {
  startAngle: number;
  endAngle: number;
  midAngle: number;
  explodeAngle: number;
  sliceBevelSize: number;
}

const DEFAULT_SLICE_PALETTE = [
  '#F59E0B',
  '#06B6D4',
  '#EF4444',
  '#2563EB',
  '#8B5CF6',
  '#10B981',
  '#EC4899',
  '#F97316',
  '#14B8A6',
  '#84CC16',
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

function createSliceShape(
  startAngle: number,
  endAngle: number,
  outerRadius: number,
  innerRadius: number
): THREE.Shape {
  const shape = new THREE.Shape();
  const sweep = Math.max(0.01, endAngle - startAngle);
  const fullCircle = sweep >= Math.PI * 2 - 0.002;

  if (fullCircle) {
    shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);
    if (innerRadius > 0.01) {
      const hole = new THREE.Path();
      hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    return shape;
  }

  if (innerRadius > 0.01) {
    shape.moveTo(
      Math.cos(startAngle) * outerRadius,
      Math.sin(startAngle) * outerRadius
    );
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
    shape.lineTo(0, 0);
    shape.closePath();
  }

  return shape;
}

/**
 * คำนวณมุมของแต่ละชิ้น:
 * - ปกติ (ไม่ Explode): วางชิดกันแบบพอดี มีช่องไฟบางๆ และกันขอบ Bevel ของชิ้นเล็กไม่ให้ชนกัน
 * - ตอน Explode All: กระจายมุมของแต่ละชิ้นให้มีช่องว่างเล็กๆ คั่นทุกชิ้นแม้เป็นชิ้นเล็ก
 */
function buildSeparatedSliceLayouts(
  slices: SliceDatum[],
  outerRadius: number,
  innerRadius: number,
  baseBevelSize: number
): ComputedSliceGeometry[] {
  const count = slices.length;
  if (count === 0) return [];

  if (count === 1) {
    return [
      {
        ...slices[0],
        startAngle: 0,
        endAngle: Math.PI * 2,
        midAngle: 0,
        explodeAngle: 0,
        sliceBevelSize: baseBevelSize,
      },
    ];
  }

  // ช่องไฟบางๆ ตอนวางชิดกัน (~0.8° ต่อรอยต่อ)
  const gapAngle = Math.min(0.014, (Math.PI * 2 * 0.08) / count);
  const totalAvailableSweep = Math.max(0.5, Math.PI * 2 - gapAngle * count);

  // กำหนดมุมขั้นต่ำให้ชิ้นเล็กมองเห็นขอบได้ชัดโดยไม่เสียสัดส่วนของชิ้นใหญ่
  const minDisplaySweep = Math.min(0.08, (totalAvailableSweep / count) * 0.48);

  const rawWeights = slices.map((s) => Math.max(0, s.amount));
  const totalWeight =
    rawWeights.reduce((acc, w) => acc + w, 0) || slices.length;

  const initialSweeps = rawWeights.map(
    (w) => (w / totalWeight) * totalAvailableSweep
  );

  const sweeps = [...initialSweeps];
  let deficit = 0;
  let surplusTotal = 0;

  for (let i = 0; i < count; i++) {
    if (sweeps[i] < minDisplaySweep) {
      deficit += minDisplaySweep - sweeps[i];
      sweeps[i] = minDisplaySweep;
    } else {
      surplusTotal += sweeps[i] - minDisplaySweep;
    }
  }

  if (deficit > 0 && surplusTotal > 0) {
    const scaleDown = Math.max(0, (surplusTotal - deficit) / surplusTotal);
    for (let i = 0; i < count; i++) {
      if (initialSweeps[i] > minDisplaySweep) {
        sweeps[i] =
          minDisplaySweep + (initialSweeps[i] - minDisplaySweep) * scaleDown;
      }
    }
  }

  const effectiveInnerR = Math.max(0.45, innerRadius);
  const results: ComputedSliceGeometry[] = [];
  let cursor = Math.PI * 0.5;

  for (let i = 0; i < count; i++) {
    const sweep = sweeps[i];
    const endAngle = cursor;
    const startAngle = cursor - sweep;
    const midAngle = (startAngle + endAngle) / 2;

    // ปรับ Bevel ของชิ้นเล็กให้พอดีกับความกว้างวงในเพื่อไม่ให้ขอบนูนล้นไปทับชิ้นข้างเคียง
    const innerArcLength = effectiveInnerR * sweep;
    const maxSafeBevel = Math.max(0.006, innerArcLength * 0.22);
    const sliceBevelSize = Math.min(baseBevelSize, maxSafeBevel);

    results.push({
      ...slices[i],
      startAngle,
      endAngle,
      midAngle,
      explodeAngle: midAngle,
      sliceBevelSize,
    });

    cursor = startAngle - gapAngle;
  }

  // กระจายทิศทางพุ่งออกตอน Explode All เพื่อให้ชิ้นเล็กที่อยู่ติดกันมีช่องว่างเล็กๆ คั่นกัน
  const minAngularSpacing = 0.2;
  const explodeAngles = results.map((r) => r.midAngle);

  for (let pass = 0; pass < 4; pass++) {
    for (let i = 0; i < count; i++) {
      const nextIdx = (i + 1) % count;
      let diff = explodeAngles[i] - explodeAngles[nextIdx];
      while (diff <= -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;

      if (diff > 0 && diff < minAngularSpacing) {
        const push = (minAngularSpacing - diff) * 0.42;
        explodeAngles[i] += push;
        explodeAngles[nextIdx] -= push;
      }
    }
  }

  for (let i = 0; i < count; i++) {
    results[i].explodeAngle = explodeAngles[i];
  }

  return results;
}

export const AccountRevenuePie3D: React.FC<AccountRevenuePie3DProps> = ({
  selectedAccountId,
  selectedAccountName,
}) => {
  const { state, activeProfile } = useFinance();
  const lang = activeProfile.language;
  const locale = lang === 'th' ? 'th-TH' : 'en-US';
  const baseCurrency = activeProfile.baseCurrency;

  const now = useMemo(() => new Date(), []);
  const [scopeMode, setScopeMode] = useState<ScopeMode>('selected');
  const [flowType, setFlowType] = useState<FlowType>('expense');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('month');
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(
    now.getMonth() + 1
  );
  const [selectedQuarter, setSelectedQuarter] = useState<number>(
    Math.floor(now.getMonth() / 3) + 1
  );

  // โหมดและ Console ปรับแต่ง 3D Pie / Donut Chart
  const [donutMode, setDonutMode] = useState<boolean>(true);
  const [explodeAll, setExplodeAll] = useState<boolean>(false);
  const [pauseRotation, setPauseRotation] = useState<boolean>(false);
  const [showConsole, setShowConsole] = useState<boolean>(false);
  const [resetViewSignal, setResetViewSignal] = useState<number>(0);

  // พารามิเตอร์ Material & Geometry
  const [roughness, setRoughness] = useState<number>(0.34);
  const [metalness, setMetalness] = useState<number>(0.12);
  const [innerRadiusRatio, setInnerRadiusRatio] = useState<number>(0.48);
  const [extrudeDepth, setExtrudeDepth] = useState<number>(0.52);
  const [bevelSize, setBevelSize] = useState<number>(0.045);
  const [flatShading, setFlatShading] = useState<boolean>(false);
  const [customColorsById, setCustomColorsById] = useState<
    Record<string, string>
  >({});

  const [hoveredSliceId, setHoveredSliceId] = useState<string | null>(null);

  const mountRef = useRef<HTMLDivElement | null>(null);
  const meshesRef = useRef<THREE.Mesh[]>([]);
  const hoveredIdRef = useRef<string | null>(null);
  const explodeAllRef = useRef<boolean>(explodeAll);
  const pauseRotationRef = useRef<boolean>(pauseRotation);

  useEffect(() => {
    hoveredIdRef.current = hoveredSliceId;
  }, [hoveredSliceId]);

  useEffect(() => {
    explodeAllRef.current = explodeAll;
  }, [explodeAll]);

  useEffect(() => {
    pauseRotationRef.current = pauseRotation;
  }, [pauseRotation]);

  const availableYears = useMemo(() => {
    const years = new Set<number>([now.getFullYear(), selectedYear]);
    for (const tx of state.transactions) {
      if (tx.profileId !== activeProfile.id) continue;
      const y = Number(tx.date.slice(0, 4));
      if (Number.isFinite(y) && y > 2000) years.add(y);
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [state.transactions, activeProfile.id, now, selectedYear]);

  const effectiveTargetAccountId = useMemo(() => {
    if (!selectedAccountId) return '';
    const accObj = state.accounts.find((a) => a.id === selectedAccountId);
    return accObj?.linkedAccountId || selectedAccountId;
  }, [state.accounts, selectedAccountId]);

  const { slices, totalAmount } = useMemo(() => {
    const catMap = new Map<
      string,
      { label: string; color?: string }
    >();
    for (const c of state.categories) {
      catMap.set(c.id, {
        label: (lang === 'en' && c.nameEn ? c.nameEn : c.name) || c.id,
        color: c.color,
      });
    }

    const byCategory = new Map<string, number>();

    for (const tx of state.transactions) {
      if (tx.profileId !== activeProfile.id) continue;
      if (tx.type !== flowType) continue;

      if (scopeMode === 'selected' && effectiveTargetAccountId) {
        if (tx.accountId !== effectiveTargetAccountId) continue;
      }

      const txYear = Number(tx.date.slice(0, 4));
      const txMonth = Number(tx.date.slice(5, 7));
      if (txYear !== selectedYear) continue;

      if (periodMode === 'month' && txMonth !== selectedMonth) continue;
      if (periodMode === 'quarter') {
        const txQuarter = Math.floor((txMonth - 1) / 3) + 1;
        if (txQuarter !== selectedQuarter) continue;
      }

      const amountInBase = Number.isFinite(tx.baseAmount)
        ? tx.baseAmount
        : convertCurrencyAmount(
            tx.amount,
            tx.currency,
            baseCurrency,
            state.exchangeRatesToTHB
          );

      if (amountInBase <= 0) continue;
      const catKey = tx.categoryId || 'uncategorized';
      byCategory.set(catKey, (byCategory.get(catKey) || 0) + amountInBase);
    }

    const total = Array.from(byCategory.values()).reduce((s, v) => s + v, 0);
    if (total <= 0) {
      return { slices: [] as SliceDatum[], totalAmount: 0 };
    }

    const sorted = Array.from(byCategory.entries())
      .map(([catId, amount], idx) => {
        const meta = catMap.get(catId);
        const defaultClr =
          meta?.color && meta.color !== '#18181B'
            ? meta.color
            : DEFAULT_SLICE_PALETTE[idx % DEFAULT_SLICE_PALETTE.length];
        return {
          id: catId,
          label:
            meta?.label ||
            (lang === 'th' ? 'ไม่ระบุหมวดหมู่' : 'Uncategorized'),
          amount,
          percent: (amount / total) * 100,
          color: customColorsById[catId] || defaultClr,
        };
      })
      .sort((a, b) => b.amount - a.amount);

    return { slices: sorted, totalAmount: total };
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
    zoom: 6.3,
    targetRotY: -0.42,
    targetRotX: 0.64,
    targetZoom: 6.3,
  });

  useEffect(() => {
    orbitStateRef.current.targetRotY = -0.42;
    orbitStateRef.current.targetRotX = 0.64;
    orbitStateRef.current.targetZoom = 6.3;
  }, [resetViewSignal]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || slices.length === 0) {
      meshesRef.current = [];
      return;
    }

    const width = container.clientWidth || 600;
    const height = container.clientHeight || 400;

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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.35);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
    keyLight.position.set(4.5, 7.5, 6.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf8fafc, 0.75);
    rimLight.position.set(-5.5, -3.5, 4.5);
    scene.add(rimLight);

    const pivotGroup = new THREE.Group();
    scene.add(pivotGroup);

    const outerRadius = 1.78;
    const innerRadius = donutMode ? outerRadius * innerRadiusRatio : 0;

    const computedLayouts = buildSeparatedSliceLayouts(
      slices,
      outerRadius,
      innerRadius,
      bevelSize
    );

    const createdGeometries: THREE.BufferGeometry[] = [];
    const createdMaterials: THREE.Material[] = [];
    const createdMeshes: THREE.Mesh[] = [];

    // ระยะพุ่งออกเมื่อกด Explode All เท่านั้น ส่วนสถานะปกติจะวางชิดกัน (0)
    const explodeDistance = computedLayouts.length > 1 ? 0.34 : 0;

    computedLayouts.forEach((item) => {
      const shape = createSliceShape(
        item.startAngle,
        item.endAngle,
        outerRadius,
        innerRadius
      );

      const sliceBevel = item.sliceBevelSize;
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: extrudeDepth,
        bevelEnabled: sliceBevel > 0.002,
        bevelSegments: flatShading ? 1 : 4,
        steps: 1,
        bevelSize: sliceBevel,
        bevelThickness: Math.min(sliceBevel * 1.15, extrudeDepth * 0.25),
        curveSegments: 44,
      });

      geometry.translate(0, 0, -extrudeDepth / 2);
      geometry.computeVertexNormals();
      createdGeometries.push(geometry);

      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(item.color),
        roughness,
        metalness,
        flatShading,
      });
      createdMaterials.push(material);

      const mesh = new THREE.Mesh(geometry, material);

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

    const handlePointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      prevY = e.clientY;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      }

      if (isDragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        prevX = e.clientX;
        prevY = e.clientY;
        orbitStateRef.current.targetRotY += dx * 0.0085;
        orbitStateRef.current.targetRotX = Math.max(
          -1.25,
          Math.min(1.25, orbitStateRef.current.targetRotX + dy * 0.0085)
        );
      }
    };

    const handlePointerUp = () => {
      isDragging = false;
    };

    const handlePointerLeave = () => {
      isDragging = false;
      pointerNdc.set(-99, -99);
      if (hoveredIdRef.current !== null) {
        setHoveredSliceId(null);
      }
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
    domEl.addEventListener('pointerdown', handlePointerDown);
    domEl.addEventListener('pointermove', handlePointerMove);
    domEl.addEventListener('pointerup', handlePointerUp);
    domEl.addEventListener('pointerleave', handlePointerLeave);
    domEl.addEventListener('wheel', handleWheel, { passive: false });

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 600;
      const h = container.clientHeight || 400;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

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
        if (hitId !== hoveredIdRef.current) {
          setHoveredSliceId(hitId);
        }
      }

      const isExploded = explodeAllRef.current;
      const activeHover = hoveredIdRef.current;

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

        const isHovered = activeHover === sliceId;
        const targetVec = new THREE.Vector3(0, 0, 0);

        if (isExploded) {
          targetVec.addScaledVector(explodeDir, expDist);
        }
        if (isHovered) {
          targetVec.addScaledVector(baseDir, 0.18);
          targetVec.z += 0.22;
        }

        currentPos.lerp(targetVec, 0.14);
        mesh.position.copy(currentPos);
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', handleResize);
      domEl.removeEventListener('pointerdown', handlePointerDown);
      domEl.removeEventListener('pointermove', handlePointerMove);
      domEl.removeEventListener('pointerup', handlePointerUp);
      domEl.removeEventListener('pointerleave', handlePointerLeave);
      domEl.removeEventListener('wheel', handleWheel);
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
  ]);

  const hoveredSlice = useMemo(
    () => slices.find((s) => s.id === hoveredSliceId) || null,
    [slices, hoveredSliceId]
  );

  const monthNames = lang === 'th' ? MONTH_LABELS_TH : MONTH_LABELS_EN;

  const handleResetMaterial = () => {
    setRoughness(0.34);
    setMetalness(0.12);
    setInnerRadiusRatio(0.48);
    setExtrudeDepth(0.52);
    setBevelSize(0.045);
    setFlatShading(false);
    setCustomColorsById({});
  };

  return (
    <section className="rounded-3xl bg-white p-5 sm:p-6 ring-1 ring-[#18181B]/8 space-y-5">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg sm:text-xl tracking-tight text-[#18181B]">
              {lang === 'th'
                ? 'สัดส่วนการใช้จ่ายและรายรับ (3D)'
                : 'Spending Breakdown (3D)'}
            </h2>
            <span className="rounded-full bg-[#F7F7F6] ring-1 ring-[#18181B]/8 px-2.5 py-0.5 text-xs text-[#71717A]">
              {scopeMode === 'selected'
                ? selectedAccountName ||
                  (lang === 'th' ? 'บัญชีที่เลือก' : 'Selected Card')
                : lang === 'th'
                  ? 'ทุกบัญชีรวมกัน'
                  : 'All Accounts'}
            </span>
          </div>
          <p className="text-xs text-[#71717A] mt-0.5">
            {lang === 'th'
              ? 'ลากเพื่อหมุน 360° · เลื่อนลูกกลิ้งเพื่อซูม · ชี้ที่ชิ้นกราฟเพื่อยกดูรายละเอียด'
              : 'Drag to rotate · Scroll to zoom · Hover any slice to lift up'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setResetViewSignal((n) => n + 1)}
            className="rounded-full gf-tactile-light px-3.5 py-1.5 text-xs cursor-pointer"
          >
            {lang === 'th' ? 'รีเซ็ตมุมมอง' : 'Reset View'}
          </button>

          <button
            type="button"
            onClick={() => setPauseRotation((p) => !p)}
            className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer ${
              pauseRotation ? 'gf-tactile-dark' : 'gf-tactile-light'
            }`}
          >
            {pauseRotation
              ? lang === 'th'
                ? 'หมุนต่อ'
                : 'Resume Rotation'
              : lang === 'th'
                ? 'หยุดหมุน'
                : 'Pause Rotation'}
          </button>

          <button
            type="button"
            onClick={() => setExplodeAll((e) => !e)}
            className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer ${
              explodeAll ? 'gf-tactile-dark' : 'gf-tactile-light'
            }`}
          >
            {lang === 'th' ? 'แยกทุกชิ้น' : 'Explode All'}
          </button>

          <button
            type="button"
            onClick={() => setDonutMode((d) => !d)}
            className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer ${
              donutMode ? 'gf-tactile-dark' : 'gf-tactile-light'
            }`}
          >
            {lang === 'th' ? 'โหมดโดนัท' : 'Donut Mode'}
          </button>

          <button
            type="button"
            onClick={() => setShowConsole((s) => !s)}
            className={`rounded-full px-3.5 py-1.5 text-xs cursor-pointer ${
              showConsole ? 'gf-tactile-dark' : 'gf-tactile-light'
            }`}
          >
            {lang === 'th' ? 'คอนโซลปรับแต่ง' : 'Console'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-[#18181B]/6">
        <div className="inline-flex rounded-xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8">
          <button
            type="button"
            onClick={() => setScopeMode('selected')}
            className={`rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
              scopeMode === 'selected'
                ? 'bg-white text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {lang === 'th' ? 'บัญชี/บัตรนี้' : 'This Card'}
          </button>
          <button
            type="button"
            onClick={() => setScopeMode('all')}
            className={`rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
              scopeMode === 'all'
                ? 'bg-white text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {lang === 'th' ? 'ทุกบัญชี' : 'All Accounts'}
          </button>
        </div>

        <div className="inline-flex rounded-xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8">
          <button
            type="button"
            onClick={() => setFlowType('expense')}
            className={`rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
              flowType === 'expense'
                ? 'bg-white text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {lang === 'th' ? 'รายจ่าย' : 'Expenses'}
          </button>
          <button
            type="button"
            onClick={() => setFlowType('income')}
            className={`rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
              flowType === 'income'
                ? 'bg-white text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {lang === 'th' ? 'รายรับ' : 'Revenue'}
          </button>
        </div>

        <div className="inline-flex rounded-xl bg-[#F7F7F6] p-1 ring-1 ring-[#18181B]/8">
          <button
            type="button"
            onClick={() => setPeriodMode('month')}
            className={`rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
              periodMode === 'month'
                ? 'bg-white text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {lang === 'th' ? 'รายเดือน' : 'Month'}
          </button>
          <button
            type="button"
            onClick={() => setPeriodMode('quarter')}
            className={`rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
              periodMode === 'quarter'
                ? 'bg-white text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {lang === 'th' ? 'รายไตรมาส' : 'Quarter'}
          </button>
          <button
            type="button"
            onClick={() => setPeriodMode('year')}
            className={`rounded-lg px-2.5 py-1 text-xs transition cursor-pointer ${
              periodMode === 'year'
                ? 'bg-white text-[#18181B] shadow-xs'
                : 'text-[#71717A] hover:text-[#18181B]'
            }`}
          >
            {lang === 'th' ? 'ทั้งปี' : 'Full Year'}
          </button>
        </div>

        {periodMode === 'month' && (
          <div className="w-36">
            <DropdownSelect
              value={String(selectedMonth)}
              onChange={(val) => setSelectedMonth(Number(val))}
              ariaLabel={lang === 'th' ? 'เลือกเดือน' : 'Select month'}
              options={monthNames.map((mName, idx) => ({
                value: String(idx + 1),
                label: mName,
              }))}
            />
          </div>
        )}

        {periodMode === 'quarter' && (
          <div className="w-40">
            <DropdownSelect
              value={String(selectedQuarter)}
              onChange={(val) => setSelectedQuarter(Number(val))}
              ariaLabel={lang === 'th' ? 'เลือกไตรมาส' : 'Select quarter'}
              options={[
                {
                  value: '1',
                  label:
                    lang === 'th' ? 'Q1 (ม.ค. - มี.ค.)' : 'Q1 (Jan - Mar)',
                },
                {
                  value: '2',
                  label:
                    lang === 'th' ? 'Q2 (เม.ย. - มิ.ย.)' : 'Q2 (Apr - Jun)',
                },
                {
                  value: '3',
                  label:
                    lang === 'th' ? 'Q3 (ก.ค. - ก.ย.)' : 'Q3 (Jul - Sep)',
                },
                {
                  value: '4',
                  label:
                    lang === 'th' ? 'Q4 (ต.ค. - ธ.ค.)' : 'Q4 (Oct - Dec)',
                },
              ]}
            />
          </div>
        )}

        <div className="w-28">
          <DropdownSelect
            value={String(selectedYear)}
            onChange={(val) => setSelectedYear(Number(val))}
            ariaLabel={lang === 'th' ? 'เลือกปี' : 'Select year'}
            options={availableYears.map((yr) => ({
              value: String(yr),
              label: String(yr),
            }))}
          />
        </div>

        <div className="ml-auto text-xs text-[#71717A] tabular-nums">
          {lang === 'th' ? 'ยอดรวมช่วงนี้:' : 'Period Total:'}{' '}
          <span className="text-[#18181B]">
            {formatMoney(totalAmount, baseCurrency, locale)}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div
          className={`${
            showConsole ? 'lg:col-span-8' : 'lg:col-span-12'
          } relative rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/6 min-h-[360px] sm:min-h-[420px] overflow-hidden flex flex-col justify-between`}
        >
          {slices.length > 0 ? (
            <>
              <div ref={mountRef} className="w-full h-[360px] sm:h-[420px]" />

              <div className="pointer-events-none absolute top-4 left-4 z-10">
                {hoveredSlice ? (
                  <div className="rounded-2xl bg-white/95 backdrop-blur-xs ring-1 ring-[#18181B]/10 shadow-sm px-3.5 py-2.5 tabular-nums">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: hoveredSlice.color }}
                      />
                      <span className="text-xs text-[#18181B]">
                        {hoveredSlice.label}
                      </span>
                    </div>
                    <div className="text-base text-[#18181B] mt-0.5">
                      {formatMoney(hoveredSlice.amount, baseCurrency, locale)}{' '}
                      <span className="text-xs text-[#71717A]">
                        ({hoveredSlice.percent.toFixed(1)}%)
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white/85 backdrop-blur-xs ring-1 ring-[#18181B]/8 px-3 py-1.5 text-xs text-[#71717A]">
                    {lang === 'th'
                      ? 'เลื่อนเมาส์ชี้แต่ละชิ้นเพื่อยกขึ้นดูสัดส่วน'
                      : 'Hover any slice to lift and inspect'}
                  </div>
                )}
              </div>

              <div className="sm:absolute sm:bottom-4 sm:right-4 z-10 m-3 sm:m-0 rounded-2xl bg-white/92 backdrop-blur-xs ring-1 ring-[#18181B]/10 p-3.5 max-w-full sm:w-60 max-h-48 overflow-y-auto space-y-1.5">
                <div className="text-[11px] uppercase tracking-wider text-[#71717A]">
                  {lang === 'th' ? 'สัดส่วนหมวดหมู่ (Breakdown)' : 'Breakdown'}
                </div>
                {slices.map((slice) => {
                  const isActiveHover = hoveredSliceId === slice.id;
                  return (
                    <button
                      key={slice.id}
                      type="button"
                      onMouseEnter={() => setHoveredSliceId(slice.id)}
                      onMouseLeave={() => setHoveredSliceId(null)}
                      className={`w-full flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-xs transition cursor-pointer tabular-nums ${
                        isActiveHover
                          ? 'bg-[#18181B]/6 text-[#18181B]'
                          : 'text-[#18181B]/85 hover:bg-[#18181B]/4'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span className="truncate">{slice.label}</span>
                      </span>
                      <span className="shrink-0 text-[#71717A]">
                        {slice.percent.toFixed(1)}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-1.5">
              <p className="text-sm text-[#18181B]">
                {lang === 'th'
                  ? 'ยังไม่มีรายการในช่วงเวลาที่เลือก'
                  : 'No transactions found for this period'}
              </p>
              <p className="text-xs text-[#71717A]">
                {lang === 'th'
                  ? 'ลองสลับช่วงเวลาเป็นรายไตรมาส/ทั้งปี หรือสลับไปดู "ทุกบัญชี" เพื่อดูสัดส่วน 3D'
                  : 'Try switching to Quarter/Full Year or "All Accounts" to inspect the 3D breakdown.'}
              </p>
            </div>
          )}
        </div>

        {showConsole && (
          <div className="lg:col-span-4 rounded-2xl bg-[#F7F7F6] ring-1 ring-[#18181B]/8 p-4 space-y-4 max-h-[420px] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm text-[#18181B]">
                {lang === 'th'
                  ? 'Console ปรับสี & พื้นผิว 3D'
                  : '3D Chart & Material Console'}
              </h3>
              <button
                type="button"
                onClick={handleResetMaterial}
                className="text-xs text-[#71717A] hover:text-[#18181B] cursor-pointer"
              >
                {lang === 'th' ? 'คืนค่าเริ่มต้น' : 'Reset'}
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#71717A]">Roughness</span>
                  <span className="text-[#18181B] tabular-nums">
                    {roughness.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="1"
                  step="0.01"
                  value={roughness}
                  onChange={(e) => setRoughness(Number(e.target.value))}
                  className="w-full accent-[#18181B] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#71717A]">Metalness</span>
                  <span className="text-[#18181B] tabular-nums">
                    {metalness.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.9"
                  step="0.01"
                  value={metalness}
                  onChange={(e) => setMetalness(Number(e.target.value))}
                  className="w-full accent-[#18181B] cursor-pointer"
                />
              </div>

              {donutMode && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#71717A]">Inner Radius</span>
                    <span className="text-[#18181B] tabular-nums">
                      {Math.round(innerRadiusRatio * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.22"
                    max="0.72"
                    step="0.02"
                    value={innerRadiusRatio}
                    onChange={(e) =>
                      setInnerRadiusRatio(Number(e.target.value))
                    }
                    className="w-full accent-[#18181B] cursor-pointer"
                  />
                </div>
              )}

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#71717A]">Depth (Thickness)</span>
                  <span className="text-[#18181B] tabular-nums">
                    {extrudeDepth.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.24"
                  max="1.1"
                  step="0.02"
                  value={extrudeDepth}
                  onChange={(e) => setExtrudeDepth(Number(e.target.value))}
                  className="w-full accent-[#18181B] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#71717A]">Bevel</span>
                  <span className="text-[#18181B] tabular-nums">
                    {bevelSize.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.12"
                  step="0.01"
                  value={bevelSize}
                  onChange={(e) => setBevelSize(Number(e.target.value))}
                  className="w-full accent-[#18181B] cursor-pointer"
                />
              </div>

              <label className="flex items-center justify-between text-xs pt-1 cursor-pointer">
                <span className="text-[#71717A]">
                  {lang === 'th'
                    ? 'พื้นผิวแบบเหลี่ยม (Flat Shading)'
                    : 'Flat Shading'}
                </span>
                <input
                  type="checkbox"
                  checked={flatShading}
                  onChange={(e) => setFlatShading(e.target.checked)}
                  className="h-4 w-4 accent-[#18181B] cursor-pointer"
                />
              </label>
            </div>

            {slices.length > 0 && (
              <div className="space-y-2 pt-3 border-t border-[#18181B]/10">
                <div className="text-xs text-[#71717A]">
                  {lang === 'th' ? 'ปรับสีแต่ละหมวดหมู่' : 'Slice Colors'}
                </div>
                <div className="space-y-1.5">
                  {slices.map((slice) => (
                    <div
                      key={slice.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-[#18181B]/6"
                    >
                      <span className="text-xs text-[#18181B] truncate">
                        {slice.label}
                      </span>
                      <label className="relative h-6 w-6 rounded-lg overflow-hidden ring-1 ring-[#18181B]/15 cursor-pointer shrink-0">
                        <input
                          type="color"
                          value={slice.color}
                          onChange={(e) =>
                            setCustomColorsById((prev) => ({
                              ...prev,
                              [slice.id]: e.target.value,
                            }))
                          }
                          aria-label={`Color for ${slice.label}`}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                        <span
                          className="block h-full w-full"
                          style={{ backgroundColor: slice.color }}
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};