import * as THREE from 'three';

export interface AtlasPaletteEntry {
  c: number;
  r: number;
  m: number;
}

export interface AtlasKinConfig {
  cr: number;
  rod: number;
  phase: number[];
  fireAt: number[];
  camY: number;
  camZ: number;
  axis: { in: [number, number, number]; ex: [number, number, number] };
  inOpen: [number, number];
  exOpen: [number, number];
  lift: number;
}

export interface AtlasPartSpec {
  mat: string | null;
  layer: number;
  ex: Array<[number, number, number, number]>;
  kin:
    | { t: 'crank' }
    | { t: 'cam'; kind: 'in' | 'ex' }
    | { t: 'spin'; axis: [number, number]; ratio: number }
    | { t: 'belt' }
    | { t: 'chain' }
    | { t: 'piston'; cyl: number }
    | { t: 'rod'; cyl: number }
    | { t: 'valve'; cyl: number; kind: 'in' | 'ex' }
    | { t: 'spring'; cyl: number; kind: 'in' | 'ex'; free: number; seat: [number, number, number] }
    | null;
}

export interface Inline4AtlasRig {
  source: string;
  palette: Record<string, AtlasPaletteEntry>;
  kin: AtlasKinConfig;
  parts: Record<string, AtlasPartSpec>;
}

export interface Inline62JzRig {
  source: string;
  cr: number;
  rod: number;
  sgn: number;
  zCyls: number[];
  phi0Deg: number[];
  fireOrder: number[];
  camLeftXY: [number, number];
  camRightXY: [number, number];
  idlerXY: [number, number];
}

export type EngineRigMode =
  | 'inline4_atlas'
  | 'inline6_2jz'
  | 'inline6_2jz_full'
  | 'two_cyl_khronos'
  | 'native_anim'
  | 'inline6_turbo'
  | 'boxer_flat6'
  | 'vtwin_moto'
  | 'radial_7cyl'
  | 'v12_supercar'
  | 'bldc_hub'
  | 'closed_cad_dyno';

export interface SpinAxisSpec {
  axis: 'x' | 'y' | 'z';
  pivot: [number, number, number];
  ratio: number;
}

export function detectEngineRigMode(glbUrl: string): EngineRigMode {
  if (glbUrl.includes('inline4-atlas.glb')) return 'inline4_atlas';
  if (glbUrl.includes('inline6-2jz-gte-full.glb')) return 'inline6_2jz_full';
  if (glbUrl.includes('inline6-2jz.glb')) return 'inline6_2jz';
  if (glbUrl.includes('2cyl-inline.glb')) return 'two_cyl_khronos';
  if (
    glbUrl.includes('v8-animated.glb') ||
    glbUrl.includes('bldc-outrunner.glb') ||
    glbUrl.includes('ac-motor.glb')
  ) {
    return 'native_anim';
  }
  if (glbUrl.includes('inline6-turbo.glb')) return 'inline6_turbo';
  if (glbUrl.includes('boxer-flat6.glb')) return 'boxer_flat6';
  if (glbUrl.includes('vtwin-moto.glb')) return 'vtwin_moto';
  if (glbUrl.includes('radial-7cyl.glb')) return 'radial_7cyl';
  if (glbUrl.includes('v12-supercar.glb')) return 'v12_supercar';
  if (glbUrl.includes('bldc-hub.glb')) return 'bldc_hub';
  return 'closed_cad_dyno';
}

export function describeRigMode(mode: EngineRigMode): string {
  switch (mode) {
    case 'inline4_atlas':
      return 'MIT Engine-Atlas 211-Part Exact 4-Stroke + Fixed Pulleys & Belt Rig';
    case 'inline6_2jz':
      return '2JZ Straight-6 Exact Z-Crank + Dual Cam + Moving Timing Belt Rig';
    case 'inline6_2jz_full':
      return 'Toyota 2JZ-GTE Full Turbo PBR CAD + Dual HKS 0.5x Cam Gears, Crank/Alt/PS Pulleys & 3 Belts';
    case 'two_cyl_khronos':
      return 'Khronos 2-Cyl Opposed X Slider-Crank + 0.5x Cam Gear + Drive Coupling';
    case 'native_anim':
      return 'Native Embedded Multi-Channel Mechanical Animation';
    case 'inline6_turbo':
      return 'Inline-6 Turbo Rotating Front Damper, Distributor & Block Rig';
    case 'boxer_flat6':
      return 'Flat-6 Boxer Rotating Front Pulleys + Intake Shroud Cutaway Rig';
    case 'vtwin_moto':
      return '90 deg V-Twin Internal Slider-Crank + Clutch Basket & Cutaway Shell Rig';
    case 'radial_7cyl':
      return '7-Cylinder Radial Rotating Prop Hub Spinner + Radial Cutaway Rig';
    case 'v12_supercar':
      return '6.5L V12 Bay Cutaway + Rotating Output Shaft & Pulley Rig';
    case 'bldc_hub':
      return 'Direct-Drive Hub Motor Spinning Outer Rotor Bell + Stationary Stator';
    case 'closed_cad_dyno':
      return 'Textured CAD Shell + Synchronized Crank/Rotor Dyno Coupling';
  }
}

const rigJsonCache = new Map<string, Promise<unknown>>();

export function loadRigJson<T>(url: string): Promise<T> {
  const cached = rigJsonCache.get(url);
  if (cached) return cached as Promise<T>;
  const p = fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`Failed to load rig JSON: ${url}`);
      return r.json() as Promise<T>;
    })
    .catch((err) => {
      rigJsonCache.delete(url);
      throw err;
    });
  rigJsonCache.set(url, p);
  return p;
}

const DEG2RAD = Math.PI / 180;
const mA = new THREE.Matrix4();
const mB = new THREE.Matrix4();
const mC = new THREE.Matrix4();
const mRot = new THREE.Matrix4();
const mScene = new THREE.Matrix4();
const mExpl = new THREE.Matrix4();
const tmpOff = new THREE.Vector3();

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function stageOffsetAt(exList: Array<[number, number, number, number]>, level3: number, out: THREE.Vector3): THREE.Vector3 {
  out.set(0, 0, 0);
  const STAGGER = 0.32;
  for (const [stage, vx, vy, vz] of exList) {
    const t = clamp01((clamp01(level3 - (stage - 1)) - 0) / (1 - STAGGER));
    const k = t * t * (3 - 2 * t);
    out.x += vx * k;
    out.y += vy * k;
    out.z += vz * k;
  }
  return out;
}

function rotAboutX(out: THREE.Matrix4, py: number, pz: number, ang: number): THREE.Matrix4 {
  return out
    .makeTranslation(0, py, pz)
    .multiply(mRot.makeRotationX(ang))
    .multiply(mA.makeTranslation(0, -py, -pz));
}

function rotAboutY(out: THREE.Matrix4, px: number, pz: number, ang: number): THREE.Matrix4 {
  return out
    .makeTranslation(px, 0, pz)
    .multiply(mRot.makeRotationY(ang))
    .multiply(mA.makeTranslation(-px, 0, -pz));
}

function rotAboutZ(out: THREE.Matrix4, px: number, py: number, ang: number): THREE.Matrix4 {
  return out
    .makeTranslation(px, py, 0)
    .multiply(mRot.makeRotationZ(ang))
    .multiply(mA.makeTranslation(-px, -py, 0));
}

function rotAboutSpinSpec(out: THREE.Matrix4, spec: SpinAxisSpec, thetaDeg: number): THREE.Matrix4 {
  if (thetaDeg === 0) return out.identity();
  const ang = thetaDeg * spec.ratio * DEG2RAD;
  const [px, py, pz] = spec.pivot;
  if (spec.axis === 'x') return rotAboutX(out, py, pz, ang);
  if (spec.axis === 'y') return rotAboutY(out, px, pz, ang);
  return rotAboutZ(out, px, py, ang);
}

/** Create procedural CanvasTexture for belt teeth / timing chain links that scrolls smoothly on GPU. */
export function createAnimatedBeltTexture(variant: 'ribbed_belt' | 'timing_chain'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (variant === 'timing_chain') {
      ctx.fillStyle = '#626c7a';
      ctx.fillRect(0, 0, 128, 16);
      for (let x = 0; x < 128; x += 32) {
        ctx.fillStyle = '#9ea8b6';
        ctx.fillRect(x + 2, 2, 16, 12);
        ctx.fillStyle = '#363d47';
        ctx.fillRect(x + 20, 4, 8, 8);
      }
    } else {
      ctx.fillStyle = '#1b1d22';
      ctx.fillRect(0, 0, 128, 16);
      for (let x = 0; x < 128; x += 32) {
        ctx.fillStyle = '#353a44';
        ctx.fillRect(x + 2, 0, 12, 16);
        ctx.fillStyle = '#101216';
        ctx.fillRect(x + 14, 0, 6, 16);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(variant === 'timing_chain' ? 28 : 22, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Generate seam-free continuous perimeter UVs around the belt/chain centroid on non-indexed triangle geometry. */
export function applySeamlessLoopBeltUVs(mesh: THREE.Mesh, plane: 'yz' | 'xy'): void {
  const srcGeom = mesh.geometry;
  if (!srcGeom || !srcGeom.attributes.position) return;
  const geom = srcGeom.index ? srcGeom.toNonIndexed() : srcGeom.clone();
  const pos = geom.attributes.position as THREE.BufferAttribute;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < pos.count; i++) {
    const a = plane === 'yz' ? pos.getY(i) : pos.getX(i);
    const b = plane === 'yz' ? pos.getZ(i) : pos.getY(i);
    sumA += a;
    sumB += b;
  }
  const cA = sumA / Math.max(1, pos.count);
  const cB = sumB / Math.max(1, pos.count);
  const uvs = new Float32Array(pos.count * 2);
  const inv2Pi = 1 / (Math.PI * 2);

  for (let i = 0; i < pos.count; i += 3) {
    const uTri: [number, number, number] = [0, 0, 0];
    const vTri: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < 3 && i + k < pos.count; k++) {
      const idx = i + k;
      const a = (plane === 'yz' ? pos.getY(idx) : pos.getX(idx)) - cA;
      const b = (plane === 'yz' ? pos.getZ(idx) : pos.getY(idx)) - cB;
      uTri[k] = Math.atan2(a, b) * inv2Pi + 0.5;
      vTri[k] = (plane === 'yz' ? pos.getX(idx) : pos.getZ(idx)) * 10;
    }
    // Unwrap vertices 1 and 2 relative to vertex 0 so no triangle straddles 0..1 branch cut
    for (let k = 1; k < 3; k++) {
      let du = uTri[k] - uTri[0];
      while (du > 0.5) {
        uTri[k] -= 1;
        du -= 1;
      }
      while (du < -0.5) {
        uTri[k] += 1;
        du += 1;
      }
    }
    for (let k = 0; k < 3 && i + k < pos.count; k++) {
      const idx = i + k;
      uvs[idx * 2] = uTri[k];
      uvs[idx * 2 + 1] = vTri[k];
    }
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  mesh.geometry = geom;
}

function i4PinY(kin: AtlasKinConfig, cyl: number, thetaDeg: number): number {
  const a = (thetaDeg + kin.phase[cyl]) * DEG2RAD;
  const s = kin.cr * Math.sin(a);
  return kin.cr * Math.cos(a) + Math.sqrt(Math.max(1e-7, kin.rod * kin.rod - s * s));
}

function i4ValveLift(kin: AtlasKinConfig, kind: 'in' | 'ex', cyl: number, thetaDeg: number): number {
  const [a, b] = kind === 'in' ? kin.inOpen : kin.exOpen;
  const pos = (((thetaDeg - kin.fireAt[cyl]) % 720) + 720) % 720;
  for (const q of [pos, pos + 720, pos - 720]) {
    if (q >= a && q <= b) {
      const u = (q - a) / (b - a);
      const s = Math.sin(Math.PI * u);
      return kin.lift * s * s;
    }
  }
  return 0;
}

export function computeAtlasKinMatrix(
  kin: AtlasKinConfig,
  partKin: AtlasPartSpec['kin'],
  thetaDeg: number,
  out: THREE.Matrix4
): THREE.Matrix4 {
  if (!partKin || thetaDeg === 0) return out.identity();
  switch (partKin.t) {
    case 'belt':
    case 'chain':
      return out.identity();
    case 'crank':
      return out.makeRotationX(thetaDeg * DEG2RAD);
    case 'cam':
      return rotAboutX(
        out,
        kin.camY,
        partKin.kind === 'in' ? kin.camZ : -kin.camZ,
        (thetaDeg * 0.5) * DEG2RAD
      );
    case 'spin': {
      // Defensive mm-to-m unit guard in case raw JSON values > 2m are passed
      const ay = Math.abs(partKin.axis[0]) > 2 ? partKin.axis[0] * 0.001 : partKin.axis[0];
      const az = Math.abs(partKin.axis[1]) > 2 ? partKin.axis[1] * 0.001 : partKin.axis[1];
      return rotAboutX(out, ay, az, thetaDeg * partKin.ratio * DEG2RAD);
    }
    case 'piston':
      return out.makeTranslation(0, i4PinY(kin, partKin.cyl, thetaDeg) - i4PinY(kin, partKin.cyl, 0), 0);
    case 'rod': {
      const a = (thetaDeg + kin.phase[partKin.cyl]) * DEG2RAD;
      const yp = i4PinY(kin, partKin.cyl, thetaDeg);
      const phi = Math.atan2(kin.cr * Math.sin(a), kin.cr * Math.cos(a) - yp) - Math.PI;
      return out
        .makeTranslation(0, yp, 0)
        .multiply(mRot.makeRotationX(phi))
        .multiply(mA.makeTranslation(0, -i4PinY(kin, partKin.cyl, 0), 0));
    }
    case 'valve': {
      const dl = i4ValveLift(kin, partKin.kind, partKin.cyl, thetaDeg) - i4ValveLift(kin, partKin.kind, partKin.cyl, 0);
      const d = kin.axis[partKin.kind];
      return out.makeTranslation(0, -d[1] * dl, -d[2] * dl);
    }
    case 'spring': {
      const d = kin.axis[partKin.kind];
      const l0 = i4ValveLift(kin, partKin.kind, partKin.cyl, 0);
      const lNow = i4ValveLift(kin, partKin.kind, partKin.cyl, thetaDeg);
      const s = (partKin.free - lNow) / Math.max(1e-4, partKin.free - l0) - 1;
      const dot = d[0] * partKin.seat[0] + d[1] * partKin.seat[1] + d[2] * partKin.seat[2];
      return out.set(
        1 + s * d[0] * d[0], s * d[0] * d[1], s * d[0] * d[2], -s * d[0] * dot,
        s * d[1] * d[0], 1 + s * d[1] * d[1], s * d[1] * d[2], -s * d[1] * dot,
        s * d[2] * d[0], s * d[2] * d[1], 1 + s * d[2] * d[2], -s * d[2] * dot,
        0, 0, 0, 1
      );
    }
    default:
      return out.identity();
  }
}

export type TwoJzRole =
  | { t: 'crank' }
  | { t: 'cam_l' }
  | { t: 'cam_r' }
  | { t: 'idler' }
  | { t: 'belt' }
  | { t: 'piston'; cyl: number }
  | { t: 'rod'; cyl: number }
  | { t: 'valve'; cyl: number; side: 'in' | 'ex' };

export function classify2JzPart(name: string, cx: number, cy: number, cz: number, rig: Inline62JzRig): {
  role: TwoJzRole;
  explodeVec: THREE.Vector3;
  isOuter: boolean;
} {
  let nearestCyl = 0;
  let bestD = Infinity;
  for (let i = 0; i < rig.zCyls.length; i++) {
    const d = Math.abs(cz - rig.zCyls[i]);
    if (d < bestD) {
      bestD = d;
      nearestCyl = i;
    }
  }

  const ln = name.toLowerCase();
  if (ln.includes('courroie')) {
    return { role: { t: 'belt' }, explodeVec: new THREE.Vector3(0, 0.04, 0.14), isOuter: false };
  }
  if (ln.includes('cylinder.042') || (Math.abs(cx + 0.06) < 0.025 && Math.abs(cy - 0.093) < 0.03 && cz > 0.05)) {
    return { role: { t: 'idler' }, explodeVec: new THREE.Vector3(-0.08, 0.02, 0.12), isOuter: false };
  }
  if (cx < -0.04 && cy > 0.3) {
    return { role: { t: 'cam_l' }, explodeVec: new THREE.Vector3(-0.08, 0.22, 0), isOuter: false };
  }
  if (cx > 0.04 && cy > 0.3) {
    return { role: { t: 'cam_r' }, explodeVec: new THREE.Vector3(0.08, 0.22, 0), isOuter: false };
  }
  if (ln.includes('tetesoupape') || (cy >= 0.21 && cy <= 0.32 && Math.abs(cx) < 0.075 && cz <= 0.04)) {
    const side: 'in' | 'ex' = cx >= 0 ? 'in' : 'ex';
    return {
      role: { t: 'valve', cyl: nearestCyl, side },
      explodeVec: new THREE.Vector3(cx >= 0 ? 0.05 : -0.05, 0.14, 0),
      isOuter: false,
    };
  }
  if (ln.includes('rod')) {
    return {
      role: { t: 'rod', cyl: nearestCyl },
      explodeVec: new THREE.Vector3(0, 0.05, 0),
      isOuter: false,
    };
  }
  if (ln.includes('piston') || (cy >= 0.1 && cy <= 0.215 && Math.abs(cx) < 0.045 && cz <= 0.04)) {
    return {
      role: { t: 'piston', cyl: nearestCyl },
      explodeVec: new THREE.Vector3(0, 0.1, 0),
      isOuter: false,
    };
  }
  return { role: { t: 'crank' }, explodeVec: new THREE.Vector3(0, -0.1, 0), isOuter: false };
}

function twoJzWristY(rig: Inline62JzRig, cyl: number, thetaDeg: number): number {
  const a = (rig.phi0Deg[cyl] + thetaDeg) * DEG2RAD;
  const s = rig.cr * Math.sin(a);
  return rig.cr * Math.cos(a) + Math.sqrt(Math.max(1e-7, rig.rod * rig.rod - s * s));
}

function twoJzRodAngle(rig: Inline62JzRig, cyl: number, thetaDeg: number): number {
  const a = (rig.phi0Deg[cyl] + thetaDeg) * DEG2RAD;
  const xPin = rig.cr * Math.sin(a);
  const yPin = rig.cr * Math.cos(a);
  const yWrist = yPin + Math.sqrt(Math.max(1e-7, rig.rod * rig.rod - xPin * xPin));
  return Math.atan2(xPin, yWrist - yPin);
}

function twoJzValveLift(
  fireIdx: number,
  side: 'in' | 'ex',
  thetaDeg: number,
  tdcOffsetDeg = 48.32
): number {
  const fireOffset = tdcOffsetDeg + fireIdx * 120;
  const pos = (((thetaDeg - fireOffset) % 720) + 720) % 720;
  const [a, b] = side === 'in' ? [350, 590] : [130, 370];
  for (const q of [pos, pos + 720, pos - 720]) {
    if (q >= a && q <= b) {
      const s = Math.sin((Math.PI * (q - a)) / (b - a));
      return 0.0085 * s * s;
    }
  }
  return 0;
}

export function compute2JzKinMatrix(
  rig: Inline62JzRig,
  role: TwoJzRole,
  thetaDeg: number,
  out: THREE.Matrix4
): THREE.Matrix4 {
  if (thetaDeg === 0) return out.identity();
  switch (role.t) {
    case 'belt':
      return out.identity();
    case 'crank':
      return out.makeRotationZ(-thetaDeg * DEG2RAD);
    case 'cam_l':
      return rotAboutZ(out, rig.camLeftXY[0], rig.camLeftXY[1], -(thetaDeg * 0.5) * DEG2RAD);
    case 'cam_r':
      return rotAboutZ(out, rig.camRightXY[0], rig.camRightXY[1], -(thetaDeg * 0.5) * DEG2RAD);
    case 'idler':
      return rotAboutZ(out, rig.idlerXY[0], rig.idlerXY[1], -(thetaDeg * 0.72) * DEG2RAD);
    case 'piston': {
      const dy = twoJzWristY(rig, role.cyl, thetaDeg) - twoJzWristY(rig, role.cyl, 0);
      return out.makeTranslation(0, dy, 0);
    }
    case 'rod': {
      const y0 = twoJzWristY(rig, role.cyl, 0);
      const dy = twoJzWristY(rig, role.cyl, thetaDeg) - y0;
      const dAng = twoJzRodAngle(rig, role.cyl, thetaDeg) - twoJzRodAngle(rig, role.cyl, 0);
      return out
        .makeTranslation(0, y0 + dy, 0)
        .multiply(mRot.makeRotationZ(dAng))
        .multiply(mA.makeTranslation(0, -y0, 0));
    }
    case 'valve': {
      const fireSlot = rig.fireOrder.indexOf(role.cyl);
      const tdcOffsetDeg = rig.phi0Deg.length > 0 ? -rig.phi0Deg[0] : 48.32;
      const dl =
        twoJzValveLift(fireSlot < 0 ? 0 : fireSlot, role.side, thetaDeg, tdcOffsetDeg) -
        twoJzValveLift(fireSlot < 0 ? 0 : fireSlot, role.side, 0, tdcOffsetDeg);
      const sx = role.side === 'in' ? 0.25 : -0.25;
      return out.makeTranslation(sx * dl, -0.968 * dl, 0);
    }
  }
}

export type TwoCylRole = 'crank' | 'cam' | 'piston_l' | 'piston_r' | 'rod_l' | 'rod_r' | 'static';

const TWO_CYL_CR = 25.3;
const TWO_CYL_ROD = 166.62;
const TWO_CYL_WRIST_ABS = 164.69;

function twoCylWristX(side: 'l' | 'r', thetaDeg: number): number {
  const a = thetaDeg * DEG2RAD;
  const c = TWO_CYL_CR * Math.cos(a);
  const s = TWO_CYL_CR * Math.sin(a);
  const reach = Math.sqrt(Math.max(1e-4, TWO_CYL_ROD * TWO_CYL_ROD - c * c));
  return side === 'l' ? s - reach : -s + reach;
}

function twoCylRodAng(side: 'l' | 'r', thetaDeg: number): number {
  const a = thetaDeg * DEG2RAD;
  const xPin = side === 'l' ? TWO_CYL_CR * Math.sin(a) : -TWO_CYL_CR * Math.sin(a);
  const yPin = side === 'l' ? -TWO_CYL_CR * Math.cos(a) : TWO_CYL_CR * Math.cos(a);
  const xW = twoCylWristX(side, thetaDeg);
  return Math.atan2(yPin, xPin - xW);
}

export function classifyTwoCylPart(name: string, cx: number): {
  role: TwoCylRole;
  explodeVec: THREE.Vector3;
  isOuter: boolean;
} {
  if (name === 'body_22' || name === 'body_23') {
    return {
      role: 'crank',
      explodeVec: new THREE.Vector3(0, 0, name === 'body_23' ? -75 : 0),
      isOuter: false,
    };
  }
  if (name === 'body_20' || name === 'body_21') {
    return {
      role: 'cam',
      explodeVec: new THREE.Vector3(0, 0, name === 'body_21' ? -75 : 0),
      isOuter: false,
    };
  }
  if (name.startsWith('Piston_') || name === 'body_24') {
    const left = cx < 0;
    return {
      role: left ? 'piston_l' : 'piston_r',
      explodeVec: new THREE.Vector3(left ? -55 : 55, 0, 0),
      isOuter: false,
    };
  }
  if (name.startsWith('rod_')) {
    const left = cx < 0;
    return {
      role: left ? 'rod_l' : 'rod_r',
      explodeVec: new THREE.Vector3(left ? -25 : 25, 0, 0),
      isOuter: false,
    };
  }
  const outerBodies = ['body_1', 'body_2', 'body_3', 'body_4', 'body_5', 'body_6', 'body_8', 'body_12'];
  const isOuter = outerBodies.includes(name);
  const dx = cx < -40 ? -95 : cx > 40 ? 95 : 0;
  return {
    role: 'static',
    explodeVec: new THREE.Vector3(dx, 0, cx >= -40 && cx <= 40 ? 35 : 0),
    isOuter,
  };
}

export function computeTwoCylKinMatrix(role: TwoCylRole, thetaDeg: number, out: THREE.Matrix4): THREE.Matrix4 {
  if (thetaDeg === 0 || role === 'static') return out.identity();
  if (role === 'crank') {
    return out.makeRotationZ(thetaDeg * DEG2RAD);
  }
  if (role === 'cam') {
    return rotAboutZ(out, 0, -100, (thetaDeg * 0.5) * DEG2RAD);
  }
  if (role === 'piston_l' || role === 'piston_r') {
    const side = role === 'piston_l' ? 'l' : 'r';
    const dx = twoCylWristX(side, thetaDeg) - twoCylWristX(side, 0);
    return out.makeTranslation(dx, 0, 0);
  }
  const side = role === 'rod_l' ? 'l' : 'r';
  const w0 = side === 'l' ? -TWO_CYL_WRIST_ABS : TWO_CYL_WRIST_ABS;
  const xNow = twoCylWristX(side, thetaDeg);
  const dAng = twoCylRodAng(side, thetaDeg) - twoCylRodAng(side, 0);
  return out
    .makeTranslation(xNow, 0, 0)
    .multiply(mRot.makeRotationZ(dAng))
    .multiply(mA.makeTranslation(-w0, 0, 0));
}

const VTWIN_HOUSING_PREFIXES = [
  'pcube45',
  'pcube48',
  'pcube13',
  'pcube14',
  'pcube15',
  'pcube16',
  'pcube17',
  'pcube18',
  'pcube19',
  'pcube20',
  'pcube21',
  'pcube22',
  'pcube23',
  'pcube24',
  'pcube25',
  'pcube26',
  'polysurface5',
  'polysurface6',
  'pcylinder41',
  'pcylinder42',
  'bolts_socket',
  'pcylinder19',
  'pcylinder25',
  'pcylinder32',
  'pcylinder61',
  'pcylinder1',
  'pcylinder62',
  'pcylinder63',
  'pcylinder66',
  'pcylinder71',
];

const VTWIN_EXHAUST_PREFIXES = [
  'pcylinder68',
  'pcylinder69',
  'pcylinder72',
  'pcylinder75',
  'pcylinder77',
  'pcylinder78',
  'pcylinder79',
  'pcylinder80',
  'pcylinder81',
  'pcylinder82',
  'pcylinder83',
  'sortie_tuyaux',
];

/** Return true for vtwin-moto enclosing crankcase, finned barrels & head covers. */
export function isVTwinHousingShell(parentName: string): boolean {
  const lpn = parentName.toLowerCase();
  // Strip trailing Maya namespace/digits check by avoiding pcylinder19 matching pcylinder1x falsely:
  // pcylinder1 is matched safely by checking exact end or colon separator
  return VTWIN_HOUSING_PREFIXES.some((p) =>
    p === 'pcylinder1' ? /(?:^|:)pcylinder1(?:$|[^0-9])/.test(lpn) : lpn.includes(p)
  );
}

/** Classify spinning & outer-cover roles for all other named multi-part CAD GLBs. */
export function classifyGenericSpinPart(
  mode: EngineRigMode,
  name: string,
  parentName: string,
  center: THREE.Vector3
): { spinSpec?: SpinAxisSpec; isOuter?: boolean; isHousingShell?: boolean } {
  const ln = name.toLowerCase();
  const lpn = parentName.toLowerCase();

  if (mode === 'inline6_2jz_full') {
    if (ln === 'cam_gear_in') {
      return { spinSpec: { axis: 'z', pivot: [0.0465, 0.255, -0.248], ratio: 0.5 } };
    }
    if (ln === 'cam_gear_ex') {
      return { spinSpec: { axis: 'z', pivot: [-0.082, 0.255, -0.248], ratio: 0.5 } };
    }
    if (ln === 'crank_pulley' || ln === 'crank_pulley_metal') {
      return { spinSpec: { axis: 'z', pivot: [0.008, -0.201, -0.348], ratio: 1.0 } };
    }
    if (ln === 'alt_pulley') {
      return { spinSpec: { axis: 'z', pivot: [0.207, -0.166, -0.309], ratio: 2.38 } };
    }
    if (ln === 'ps_pulley') {
      return { spinSpec: { axis: 'z', pivot: [-0.202, -0.181, -0.393], ratio: 1.5 } };
    }
    if (ln === 'cam_cover_clear') {
      return { isOuter: true, isHousingShell: true };
    }
    if (ln === 'object_3' || ln === 'object_4') {
      return { isHousingShell: true, isOuter: false };
    }
    return { isHousingShell: false, isOuter: false };
  }

  if (mode === 'inline6_turbo') {
    if (ln.includes('cube.005')) {
      return { spinSpec: { axis: 'z', pivot: [0, 0, 119.482], ratio: 1.0 } };
    }
    if (ln.includes('cube.011')) {
      return { spinSpec: { axis: 'y', pivot: [-39.978, 77.078, -111.052], ratio: 1.5 } };
    }
    if (ln.includes('cube.003')) {
      return { isOuter: true };
    }
  } else if (mode === 'boxer_flat6') {
    if (ln === 'object_5') {
      return { spinSpec: { axis: 'z', pivot: [-0.524, 0.878, -11.579], ratio: 1.8 } };
    }
    if (ln === 'object_6') {
      return { spinSpec: { axis: 'z', pivot: [-0.73, 0.219, -6.933], ratio: 1.0 } };
    }
    if (ln === 'object_2' || ln === 'object_3' || ln === 'object_4' || ln === 'object_21' || ln === 'object_22') {
      return { isOuter: true };
    }
  } else if (mode === 'vtwin_moto') {
    if (isVTwinHousingShell(parentName)) {
      return { isHousingShell: true, isOuter: false };
    }
    if (VTWIN_EXHAUST_PREFIXES.some((p) => lpn.includes(p))) {
      return { isHousingShell: false, isOuter: true };
    }
    return { isHousingShell: true, isOuter: false };
  } else if (mode === 'radial_7cyl') {
    if (
      lpn.includes('rotorfixturebase') ||
      lpn.includes('rotorfixturecenter') ||
      lpn.includes('rotorfixturetop')
    ) {
      return { spinSpec: { axis: 'z', pivot: [0, 0, 0], ratio: 1.0 } };
    }
  } else if (mode === 'bldc_hub') {
    if (
      ln === 'object_9' ||
      ln === 'object_10' ||
      ln === 'object_18' ||
      ln === 'object_19' ||
      ln === 'object_21' ||
      ln === 'object_22'
    ) {
      return { spinSpec: { axis: 'x', pivot: [0, 0.0, -0.011], ratio: 1.0 } };
    }
  } else if (mode === 'v12_supercar') {
    if (ln === 'object_29') {
      return { spinSpec: { axis: 'y', pivot: [center.x, center.y, center.z], ratio: 1.2 } };
    }
    if (ln === 'object_35') {
      return { spinSpec: { axis: 'x', pivot: [center.x, center.y, center.z], ratio: 1.0 } };
    }
  }
  return {};
}

const I4_HOUSING_SHELL_PARTS = new Set([
  'block',
  'head',
  'valve_cover',
  'valve_cover_bolts',
  'oil_pan',
  'oil_pan_bolts',
  'drain_plug',
  'timing_cover',
  'timing_cover_bolts',
  'front_seal',
  'head_gasket',
  'head_gasket_rings',
]);

/** Return true for inline4-atlas enclosing housing parts (cutaway/ghosted/hidden without vanishing manifolds). */
export function isInline4HousingShell(name: string): boolean {
  return I4_HOUSING_SHELL_PARTS.has(name);
}

export interface WrappedPart {
  mesh: THREE.Mesh;
  wrapper: THREE.Group;
  wParent: THREE.Matrix4;
  wParentInv: THREE.Matrix4;
  name: string;
  parentName: string;
  centerScene: THREE.Vector3;
  baseColor: THREE.Color;
  baseMetalness: number;
  baseRoughness: number;
  baseOpacity: number;
  baseTransparent: boolean;
  baseSide: THREE.Side;
  isOuterCover: boolean;
  isHousingShell: boolean;
  isBeltOrChain?: boolean;
  beltPlane?: 'yz' | 'xy';
  atlasSpec?: AtlasPartSpec;
  twoJzRole?: TwoJzRole;
  twoCylRole?: TwoCylRole;
  spinSpec?: SpinAxisSpec;
  explodeVec: THREE.Vector3;
}

export function applyRigTransform(
  part: WrappedPart,
  mode: EngineRigMode,
  thetaDeg: number,
  explodeProgress: number,
  i4Rig: Inline4AtlasRig | null,
  twoJzRig: Inline62JzRig | null
): void {
  mScene.identity();

  if (mode === 'inline4_atlas' && i4Rig && part.atlasSpec) {
    computeAtlasKinMatrix(i4Rig.kin, part.atlasSpec.kin, thetaDeg, mB);
    stageOffsetAt(part.atlasSpec.ex, explodeProgress * 3, tmpOff);
    mExpl.makeTranslation(tmpOff.x, tmpOff.y, tmpOff.z);
    mScene.copy(mExpl).multiply(mB);
  } else if (mode === 'inline6_2jz' && twoJzRig && part.twoJzRole) {
    compute2JzKinMatrix(twoJzRig, part.twoJzRole, thetaDeg, mB);
    mExpl.makeTranslation(
      part.explodeVec.x * explodeProgress,
      part.explodeVec.y * explodeProgress,
      part.explodeVec.z * explodeProgress
    );
    mScene.copy(mExpl).multiply(mB);
  } else if (mode === 'two_cyl_khronos' && part.twoCylRole) {
    computeTwoCylKinMatrix(part.twoCylRole, thetaDeg, mB);
    mExpl.makeTranslation(
      part.explodeVec.x * explodeProgress,
      part.explodeVec.y * explodeProgress,
      part.explodeVec.z * explodeProgress
    );
    mScene.copy(mExpl).multiply(mB);
  } else if (part.spinSpec || explodeProgress > 0.001) {
    if (part.spinSpec) {
      rotAboutSpinSpec(mB, part.spinSpec, thetaDeg);
    } else {
      mB.identity();
    }
    mExpl.makeTranslation(
      part.explodeVec.x * explodeProgress,
      part.explodeVec.y * explodeProgress,
      part.explodeVec.z * explodeProgress
    );
    mScene.copy(mExpl).multiply(mB);
  } else {
    if (!part.wrapper.matrix.equals(mC.identity())) {
      part.wrapper.matrix.identity();
      part.wrapper.matrixWorldNeedsUpdate = true;
    }
    return;
  }

  part.wrapper.matrix.copy(part.wParentInv).multiply(mScene).multiply(part.wParent);
  part.wrapper.matrixWorldNeedsUpdate = true;
}
