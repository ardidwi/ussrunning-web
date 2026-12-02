import { seed } from "./particle-motion";

/** Source artwork supplies targets only; the visible hero is entirely particles. */
export type ParticleTargets = { logo: Float32Array; monas: Float32Array; ready: boolean; registered: Uint8Array };
const images = new Map<string, Promise<HTMLImageElement | null>>();

/**
 * Geometry of the ® inside /public/uss-logo.png (502×184), as fractions of the asset width/height.
 * The ring touches the final S, so it is cut out by radius rather than by connected component.
 * Update these constants if the logo asset is ever replaced.
 */
export const LOGO_REGISTERED_MARK = { cx: 451 / 502, cy: 50 / 184, r: 40.5 / 502 } as const;
/** Logo world extent; the mask canvas keeps this aspect so mask pixels stay square. */
export const LOGO_WORLD = { width: 6.4, height: 2.4 } as const;
/** Reference radius in CSS px, retained for callers of logoErosion. */
export const FORMED_PARTICLE_RADIUS = 1;
export const REGISTERED_RADIUS_RATIO = .72;
export function formedParticleRadius(scale: number) {
  return Math.max(.85, Math.min(1.6, scale * .012));
}

function source(url: string) {
  if (!images.has(url)) images.set(url, new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  }));
  return images.get(url)!;
}

/** Sample filled pixels and oversample the contour; no source image is ever displayed. Used for Monas. */
export function sampleMask(data: Uint8ClampedArray, width: number, height: number, count: number, scaleX: number, scaleY: number, step: number) {
  const fill: number[] = [], edge: number[] = [];
  const occupied = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const offset = (y * width + x) * 4;
    return data[offset + 3] > 45 && (data[offset] + data[offset + 1] + data[offset + 2]) > 210;
  };
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    if (!occupied(x, y)) continue;
    const position = y * width + x;
    fill.push(position);
    if (!occupied(x-step,y) || !occupied(x+step,y) || !occupied(x,y-step) || !occupied(x,y+step)) edge.push(position);
  }
  const points = new Float32Array(count * 3);
  if (!fill.length) return null;
  for (let i = 0; i < count; i++) {
    const pool = i % 10 < 4 && edge.length ? edge : fill;
    const pixel = pool[Math.floor(seed(i + 2200) * pool.length)];
    points[i*3] = ((pixel % width) / width - .5) * scaleX;
    points[i*3+1] = (.5 - Math.floor(pixel / width) / height) * scaleY;
    points[i*3+2] = (seed(i + 2300) - .5) * .2;
  }
  return points;
}

/** Solid (not anti-aliased fringe) bright pixels. Optional circular exclusion in mask pixels. */
export function solidMask(data: Uint8ClampedArray, width: number, height: number, exclude?: { x: number; y: number; r: number } | null) {
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = (y * width + x) * 4;
    if (data[offset + 3] < 128 || data[offset] + data[offset + 1] + data[offset + 2] < 384) continue;
    if (exclude && Math.hypot(x + .5 - exclude.x, y + .5 - exclude.y) <= exclude.r) continue;
    mask[y * width + x] = 1;
  }
  return mask;
}

/** Chamfer (3-4) distance, in pixels, from each filled pixel to the nearest empty pixel or the canvas edge. */
export function insideDistance(mask: Uint8Array, width: number, height: number) {
  const big = 1e9, d = new Float32Array(width * height);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? big : 0;
  const at = (x: number, y: number) => x < 0 || y < 0 || x >= width || y >= height ? 0 : d[y * width + x];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x;
    if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x-1,y)+3, at(x,y-1)+3, at(x-1,y-1)+4, at(x+1,y-1)+4);
  }
  for (let y = height - 1; y >= 0; y--) for (let x = width - 1; x >= 0; x--) {
    const i = y * width + x;
    if (!d[i]) continue;
    d[i] = Math.min(d[i], at(x+1,y)+3, at(x,y+1)+3, at(x+1,y+1)+4, at(x-1,y+1)+4);
  }
  for (let i = 0; i < d.length; i++) d[i] /= 3;
  return d;
}

/** Spatial hash of accepted points (mask pixel coordinates) for minimum-distance queries. */
class PointGrid {
  private cells = new Map<number, number[]>();
  constructor(private cell: number) {}
  add(x: number, y: number) {
    const key = Math.floor(x / this.cell) + Math.floor(y / this.cell) * 65536;
    const bucket = this.cells.get(key);
    if (bucket) bucket.push(x, y); else this.cells.set(key, [x, y]);
  }
  near(x: number, y: number, radius: number) {
    const gx = Math.floor(x / this.cell), gy = Math.floor(y / this.cell), reach = Math.ceil(radius / this.cell), r2 = radius * radius;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const bucket = this.cells.get(gx + dx + (gy + dy) * 65536);
      if (!bucket) continue;
      for (let k = 0; k < bucket.length; k += 2) {
        const ex = bucket[k] - x, ey = bucket[k + 1] - y;
        if (ex * ex + ey * ey < r2) return true;
      }
    }
    return false;
  }
}

/** Search a spacing (larger = fewer points) whose placement yields at least n points; trim the surplus. */
function searchSpacing(place: (spacing: number) => number[], guess: number, n: number, rank: Float32Array) {
  let lo = Math.max(.5, guess * .4), hi = Math.max(1, guess * 1.6), best: number[] | null = null;
  for (let k = 0; k < 11; k++) {
    const mid = (lo + hi) / 2, picked = place(mid);
    if (picked.length >= n) { best = picked; lo = mid; } else hi = mid;
  }
  best ??= place(lo);
  if (best.length < n) best = place(.5);
  if (best.length <= n) return best;
  // Drop the surplus closest to the contour (smallest rank) so no interior holes appear.
  return best.map(pixel => [pixel, rank[pixel]] as const).sort((a, b) => b[1] - a[1]).slice(0, n).map(([pixel]) => pixel);
}

/** Blue-noise points along a thin band: greedy dart throwing over a seeded order with a minimum spacing. */
function poissonBand(pool: Uint8Array, rank: Float32Array, width: number, n: number, salt: number) {
  const candidates: number[] = [];
  for (let i = 0; i < pool.length; i++) if (pool[i]) candidates.push(i);
  if (!candidates.length || n <= 0) return [];
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(seed(i + salt) * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const place = (spacing: number) => {
    const grid = new PointGrid(spacing), picked: number[] = [];
    for (const pixel of candidates) {
      const x = pixel % width + .5, y = Math.floor(pixel / width) + .5;
      if (grid.near(x, y, spacing)) continue;
      grid.add(x, y); picked.push(pixel);
    }
    return picked;
  };
  return searchSpacing(place, candidates.length / n, n, rank);
}

/** Jittered hexagonal lattice restricted to `pool`, kept clear of `blockers`; up to n well-spaced pixels. */
function stratify(pool: Uint8Array, rank: Float32Array, width: number, height: number, n: number, salt: number, blockers: number[]) {
  let area = 0;
  for (let i = 0; i < pool.length; i++) area += pool[i];
  if (!area || n <= 0) return [];
  const place = (c: number) => {
    const picked: number[] = [], rowStep = c * Math.sqrt(3) / 2, clear = new PointGrid(c);
    for (const pixel of blockers) clear.add(pixel % width + .5, Math.floor(pixel / width) + .5);
    let site = 0;
    for (let row = 0, y = rowStep / 2; y < height; row++, y += rowStep) {
      for (let x = (row % 2 ? c : c / 2); x < width; x += c, site++) {
        const jx = x + (seed(site * 2 + salt) - .5) * .4 * c, jy = y + (seed(site * 2 + salt + 1) - .5) * .4 * c;
        let px = Math.floor(jx), py = Math.floor(jy);
        if (px < 0 || py < 0 || px >= width || py >= height || !pool[py * width + px]) {
          px = Math.floor(x); py = Math.floor(y);
          if (px >= width || py >= height || !pool[py * width + px]) continue;
        }
        if (clear.near(px + .5, py + .5, c * .6)) continue;
        picked.push(py * width + px);
      }
    }
    return picked;
  };
  // Hex cell area is c²·√3/2.
  return searchSpacing(place, Math.sqrt(2 * area / (Math.sqrt(3) * n)), n, rank);
}

export type StratifiedOptions = {
  /** Minimum distance, in mask pixels, between any target and the nearest empty pixel. */
  erode: number;
  /** Share of particles reserved for the (eroded) contour band. */
  edgeShare: number;
  /** Optional circle (mask pixels) removed before sampling, e.g. the ®. */
  exclude?: { x: number; y: number; r: number } | null;
  /** Partition candidate centres without eroding a fictitious seam in the source shape. */
  region?: { x: number; y: number; r: number; inside: boolean };
};

/** Geometric distance from a pixel centre to the nearest empty pixel's boundary. */
const clearance = (distance: number) => distance - .5;

/**
 * Even, deterministic coverage of a mask: blue-noise contour points plus a jittered hex lattice inside the
 * eroded shape, so counters and letter gaps stay empty and there are no random clumps or holes.
 * Targets are flat (z = 0). Output order is a seeded shuffle so particle identity stays spatially varied.
 */
export function sampleStratifiedMask(data: Uint8ClampedArray, width: number, height: number, count: number, scaleX: number, scaleY: number, options: StratifiedOptions) {
  const mask = solidMask(data, width, height, options.exclude);
  const distance = insideDistance(mask, width, height);
  const region = options.region;
  const inRegion = (i: number) => !region ||
    (Math.hypot(i % width + .5 - region.x, Math.floor(i / width) + .5 - region.y) <= region.r) === region.inside;
  let erode = Math.max(1, options.erode), eligible = 0;
  // Very thin shapes keep a form rather than vanishing: relax erosion until there is room.
  for (;;) {
    eligible = 0;
    for (let i = 0; i < distance.length; i++) if (distance[i] && clearance(distance[i]) >= erode && inRegion(i)) eligible++;
    if (eligible >= count * 1.5 || erode <= 1) break;
    erode = Math.max(1, erode * .75);
  }
  if (!eligible) return null;
  const band = 1.5, edgePool = new Uint8Array(width * height), fillPool = new Uint8Array(width * height);
  for (let i = 0; i < distance.length; i++) {
    if (!distance[i] || clearance(distance[i]) < erode || !inRegion(i)) continue;
    if (clearance(distance[i]) < erode + band) edgePool[i] = 1; else fillPool[i] = 1;
  }
  const edgeCount = Math.round(count * Math.max(0, Math.min(1, options.edgeShare)));
  const edge = poissonBand(edgePool, distance, width, edgeCount, 4100);
  const fill = stratify(fillPool, distance, width, height, count - edge.length, 5300, edge);
  const pixels = edge.concat(fill);
  if (!pixels.length) return null;
  // Rare shortfall (tiny masks): reuse sites deterministically rather than leaving zeros at the origin.
  for (let i = 0; pixels.length < count; i++) pixels.push(pixels[i]);
  for (let i = pixels.length - 1; i > 0; i--) {
    const j = Math.floor(seed(i + 6700) * (i + 1));
    [pixels[i], pixels[j]] = [pixels[j], pixels[i]];
  }
  const points = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const pixel = pixels[i];
    points[i*3] = (((pixel % width) + .5) / width - .5) * scaleX;
    points[i*3+1] = (.5 - (Math.floor(pixel / width) + .5) / height) * scaleY;
    points[i*3+2] = 0;
  }
  return points;
}

/** Mask resolution for the logo: high enough that erosion stays sub-particle on wide screens. */
export function logoMaskSize(mobile: boolean) {
  return mobile ? { width: 512, height: 192 } : { width: 1024, height: 384 };
}

/** Erosion in mask pixels: ~1.5 formed particle radii, converted from screen px through the projection scale. */
export function logoErosion(maskWidth: number, projectionScale: number, radius = FORMED_PARTICLE_RADIUS) {
  const maskPxPerScreenPx = maskWidth / (LOGO_WORLD.width * Math.max(1, projectionScale));
  return 1.5 * radius * maskPxPerScreenPx;
}

/** Reserve small dots for the ®; shuffle the combined population for continuous choreography. */
export function sampleLogoParticles(data: Uint8ClampedArray, width: number, height: number, count: number, scale: number, ring: { x: number; y: number; r: number } | null) {
  const erode = logoErosion(width, scale, formedParticleRadius(scale));
  const registered = new Uint8Array(count);
  const markCount = ring ? Math.round(count * .12) : 0;
  const mark = ring && markCount ? sampleStratifiedMask(data, width, height, markCount, LOGO_WORLD.width, LOGO_WORLD.height, {
    erode: erode * REGISTERED_RADIUS_RATIO, edgeShare: .15, region: { ...ring, inside: true },
  }) : null;
  const bodyCount = mark ? count - markCount : count;
  const body = sampleStratifiedMask(data, width, height, bodyCount, LOGO_WORLD.width, LOGO_WORLD.height, {
    erode, edgeShare: .15, region: mark && ring ? { ...ring, inside: false } : undefined,
  });
  if (!body) return { logo: null, registered };
  if (!mark) return { logo: body, registered };
  const logo = new Float32Array(count * 3);
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(seed(i + 8100) * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 0; i < count; i++) {
    const source = order[i], isMark = source >= bodyCount;
    const offset = (isMark ? source - bodyCount : source) * 3;
    logo.set((isMark ? mark : body).subarray(offset, offset + 3), i * 3);
    registered[i] = Number(isMark);
  }
  return { logo, registered };
}

export async function generateTargets(count: number, mobile: boolean, projectionScale = mobile ? 40 : 100): Promise<ParticleTargets> {
  const [logoImage, monasImage] = await Promise.all([source("/uss-logo.png"), source("/monas-hero.svg")]);
  function raster(image: HTMLImageElement | null, width: number, height: number, fallbackText?: string) {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    let placement = { left: 0, top: 0, w: width, h: height };
    if (image) {
      const ratio = Math.min(width / image.width, height / image.height) * .94;
      const w = image.width * ratio, h = image.height * ratio;
      placement = { left: (width-w)/2, top: (height-h)/2, w, h };
      ctx.drawImage(image, placement.left, placement.top, w, h);
    } else if (fallbackText) {
      ctx.fillStyle = "white"; ctx.font = `900 ${height * .8}px Arial Black, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(fallbackText, width/2, height/2);
    }
    return { data: ctx.getImageData(0,0,width,height).data, placement };
  }
  const size = logoMaskSize(mobile);
  const logoRaster = raster(logoImage, size.width, size.height, "USS");
  let logo: Float32Array | null = null;
  let registered = new Uint8Array(count);
  if (logoRaster) {
    const { placement } = logoRaster;
    const ring = logoImage ? {
      x: placement.left + LOGO_REGISTERED_MARK.cx * placement.w,
      y: placement.top + LOGO_REGISTERED_MARK.cy * placement.h,
      r: LOGO_REGISTERED_MARK.r * placement.w,
    } : null;
    const sampled = sampleLogoParticles(logoRaster.data, size.width, size.height, count, projectionScale, ring);
    logo = sampled.logo;
    registered = sampled.registered;
  }
  const monasRaster = raster(monasImage, mobile ? 210 : 360, mobile ? 315 : 540);
  const monas = monasRaster ? sampleMask(monasRaster.data, mobile ? 210 : 360, mobile ? 315 : 540, count, 3.33, 5, mobile ? 3 : 2) : null;
  return {
    logo: logo || new Float32Array(count*3),
    monas: monas || new Float32Array(count*3),
    ready: Boolean(logoImage && monasImage && logo && monas),
    registered,
  };
}
