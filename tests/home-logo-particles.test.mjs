import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { loader } from "./frontend-loader.mjs";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const load = loader();
const {
  sampleStratifiedMask, sampleLogoParticles, solidMask, insideDistance, logoMaskSize, logoErosion, LOGO_REGISTERED_MARK, LOGO_WORLD,
} = load("components/home/particle-targets.ts");
const { isRedParticle, logoHoldAmount, particlePose, particleBudget, particleProjection } = load("components/home/particle-motion.ts");

/**
 * Known negative space of /public/uss-logo.png (502×184 asset pixels): the U channel, the four S notches,
 * the gap between U and S, and the space inside the ® ring. Each is verified to be empty in the asset.
 */
const GAPS = {
  "U channel": [84, 60, 96, 124],
  "first S upper notch": [225, 82, 240, 90],
  "first S lower notch": [202, 134, 214, 144],
  "second S upper notch": [350, 82, 370, 90],
  "second S lower notch": [337, 134, 349, 144],
  "U/S gap": [173, 40, 180, 52],
  "inside ®": [444, 24, 458, 30],
};

/** Same placement as generateTargets: asset fitted at 94% and centred in the mask canvas. */
async function rasterLogo(mobile) {
  const { width, height } = logoMaskSize(mobile);
  const meta = await sharp("public/uss-logo.png").metadata();
  const ratio = Math.min(width / meta.width, height / meta.height) * .94;
  const w = Math.round(meta.width * ratio), h = Math.round(meta.height * ratio);
  const left = Math.round((width - w) / 2), top = Math.round((height - h) / 2);
  const logo = await sharp("public/uss-logo.png").resize(w, h, { fit: "fill" }).png().toBuffer();
  const data = await sharp({ create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: logo, left, top }]).raw().toBuffer();
  const sourceToMask = (x, y) => [left + x / meta.width * w, top + y / meta.height * h];
  const ring = { x: left + LOGO_REGISTERED_MARK.cx * w, y: top + LOGO_REGISTERED_MARK.cy * h, r: LOGO_REGISTERED_MARK.r * w };
  return { data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), width, height, sourceToMask, ring, asset: meta };
}

function toMask(points, i, width, height) {
  return [(points[i*3] / LOGO_WORLD.width + .5) * width, (.5 - points[i*3+1] / LOGO_WORLD.height) * height];
}

for (const [label, mobile, count, scale] of [["desktop 1440", false, 3800, 108], ["mobile 320", true, 1300, 34.4]]) {
  test(`${label}: seeded logo targets are deterministic, flat and leave every known gap empty`, async () => {
    const raster = await rasterLogo(mobile);
    const { data, width, height, ring } = raster;
    const erode = logoErosion(width, scale);
    const options = { erode, edgeShare: .15, exclude: ring };
    const points = sampleStratifiedMask(data, width, height, count, LOGO_WORLD.width, LOGO_WORLD.height, options);
    assert.ok(points && points.length === count * 3);
    assert.deepEqual(sampleStratifiedMask(data, width, height, count, LOGO_WORLD.width, LOGO_WORLD.height, options), points, "seeded and repeatable");

    const source = await sharp("public/uss-logo.png").raw().toBuffer();
    for (const [name, [x0, y0, x1, y1]] of Object.entries(GAPS)) {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++)
        assert.ok(source[(y * raster.asset.width + x) * 4 + 3] <= 20, `${name} is negative space in the asset`);
      const [mx0, my0] = raster.sourceToMask(x0, y0), [mx1, my1] = raster.sourceToMask(x1 + 1, y1 + 1);
      for (let i = 0; i < count; i++) {
        const [x, y] = toMask(points, i, width, height);
        assert.ok(!(x >= mx0 && x <= mx1 && y >= my0 && y <= my1), `${name} must stay empty (target ${i} at ${x.toFixed(1)},${y.toFixed(1)})`);
      }
    }

    const distance = insideDistance(solidMask(data, width, height, ring), width, height);
    for (let i = 0; i < count; i++) {
      const [x, y] = toMask(points, i, width, height);
      assert.equal(points[i*3+2], 0, "logo targets are flat");
      assert.ok(distance[Math.floor(y) * width + Math.floor(x)] - .5 >= erode, `target ${i} is eroded at least ${erode.toFixed(2)}px inside`);
      assert.ok(Math.hypot(x - ring.x, y - ring.y) > ring.r, "the ® is never approximated by particles");
    }
  });

  test(`${label}: stratified coverage has no clumps or holes`, async () => {
    const { data, width, height, ring } = await rasterLogo(mobile);
    const erode = logoErosion(width, scale);
    const points = sampleStratifiedMask(data, width, height, count, LOGO_WORLD.width, LOGO_WORLD.height, { erode, edgeShare: .15, exclude: ring });
    const cell = 16, grid = new Map();
    const xy = Array.from({ length: count }, (_, i) => toMask(points, i, width, height));
    xy.forEach(([x, y], i) => {
      const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
      grid.set(key, [...(grid.get(key) || []), i]);
    });
    const nearest = (x, y, skip = -1) => {
      let best = Infinity;
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++)
        for (const j of grid.get(`${gx + dx},${gy + dy}`) || []) if (j !== skip) best = Math.min(best, Math.hypot(xy[j][0] - x, xy[j][1] - y));
      return best;
    };
    const spacing = xy.map(([x, y], i) => nearest(x, y, i)).sort((a, b) => a - b);
    const median = spacing[count >> 1];
    // Random sampling with replacement puts many particles on the same pixel; stratified placement cannot.
    assert.ok(spacing[Math.floor(count * .01)] > median * .35, `no clumps: p1 ${spacing[Math.floor(count * .01)]} vs median ${median}`);
    const distance = insideDistance(solidMask(data, width, height, ring), width, height);
    let worst = 0;
    for (let y = 0; y < height; y += 3) for (let x = 0; x < width; x += 3)
      if (distance[y * width + x] >= erode + 2) worst = Math.max(worst, nearest(x + .5, y + .5));
    assert.ok(worst < median * 1.6, `no holes: largest interior gap ${worst.toFixed(2)} vs median spacing ${median.toFixed(2)}`);
  });
}

test("thin gaps between shapes never receive targets, even when the shapes are close", () => {
  const width = 120, height = 60, data = new Uint8ClampedArray(width * height * 4);
  // Two bars separated by a 4px gap (x 58..61).
  for (let y = 10; y < 50; y++) for (let x = 10; x < 110; x++) if (x < 58 || x > 61) data.set([255, 255, 255, 255], (y * width + x) * 4);
  const points = sampleStratifiedMask(data, width, height, 400, 6, 3, { erode: 2, edgeShare: .15 });
  for (let i = 0; i < 400; i++) {
    const x = (points[i*3] / 6 + .5) * width;
    assert.ok(x < 56 || x > 64, `target ${i} at x=${x} spills into the gap`);
  }
});

test("blank masks fail safely", () => {
  assert.equal(sampleStratifiedMask(new Uint8ClampedArray(16 * 16 * 4), 16, 16, 50, 4, 4, { erode: 1, edgeShare: .15 }), null);
});

test("logo hold is fully still only while formed, and ramps in and out smoothly", () => {
  assert.equal(logoHoldAmount(particlePose(.25, 1, false)), 1);
  assert.equal(logoHoldAmount(particlePose(0, 1, false)), 1, "idle entrance completes into the hold");
  assert.equal(logoHoldAmount(particlePose(.1, .3, false)), 0, "no hold while assembling");
  assert.equal(logoHoldAmount(particlePose(.45, 1, false)), 0, "no hold while streaming");
  assert.equal(logoHoldAmount(particlePose(.76, 1, false)), 0, "Monas keeps its own life");
  assert.equal(logoHoldAmount(particlePose(.2, 1, true)), 1, "reduced motion holds the logo");
  const departing = logoHoldAmount(particlePose(.36, 1, false));
  assert.ok(departing > 0 && departing < 1, "dispersal releases the hold gradually");
});

test("erosion is ~1.5 formed particle radii in screen space", () => {
  const { width } = logoMaskSize(false);
  const maskPxPerScreenPx = width / (LOGO_WORLD.width * 108);
  assert.ok(Math.abs(logoErosion(width, 108) / maskPxPerScreenPx - 1.5) < 1e-9);
});

for (const [mobile, count, scale] of [[true, 1300, 34.4], [false, 3800, 108]]) {
  test(`complete logo including ® is deterministic and inside its silhouette (${count})`, async () => {
    const { data, width, height, ring, sourceToMask } = await rasterLogo(mobile);
    const sampled = sampleLogoParticles(data, width, height, count, scale, ring);
    assert.ok(sampled.logo && sampled.logo.length === count * 3);
    assert.deepEqual(sampleLogoParticles(data, width, height, count, scale, ring), sampled);
    assert.equal(sampled.registered.reduce((a,b) => a+b,0), Math.round(count * .12));
    const mask = solidMask(data,width,height);
    const distinct = new Set();
    for (let i=0;i<count;i++) {
      const [x,y] = toMask(sampled.logo,i,width,height);
      assert.equal(mask[Math.floor(y)*width+Math.floor(x)],1);
      distinct.add(Math.floor(y)*width+Math.floor(x));
      assert.equal(sampled.logo[i*3+2],0);
      assert.equal(Math.hypot(x-ring.x,y-ring.y)<=ring.r,Boolean(sampled.registered[i]));
      for (const [name,[x0,y0,x1,y1]] of Object.entries(GAPS)) {
        const [a,b]=sourceToMask(x0,y0), [c,d]=sourceToMask(x1+1,y1+1);
        assert.ok(!(x>=a&&x<=c&&y>=b&&y<=d),name);
      }
    }
    assert.equal(distinct.size,count,"No duplicated logo targets");
  });
}

test("moving red accent density increases without adding particles", () => {
  const count=3800;
  const reds=Array.from({length:count},(_,i)=>isRedParticle(i,"stream",0,0)).filter(Boolean).length;
  assert.ok(reds/count>.07 && reds/count<.09);
  const wave=Array.from({length:count},(_,i)=>isRedParticle(i,"monas",.18,0)).filter(Boolean).length;
  assert.ok(wave>reds*3,"Monas energy band is denser");
  assert.equal(isRedParticle(3,"monas",.2,0),false);
});

// Every shipped viewport class: the sampler's shortfall fallback must never reuse a site (no stacked/duplicate targets).
for (const [vw, vh] of [[320, 568], [375, 812], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080], [2560, 1440]]) {
  test(`logo targets are unique and gap-free at ${vw}x${vh}`, async () => {
    const mobile = vw <= 860, count = particleBudget(vw), { scale } = particleProjection(vw, vh, mobile);
    const { data, width, height, ring, sourceToMask } = await rasterLogo(mobile);
    const sampled = sampleLogoParticles(data, width, height, count, scale, ring);
    assert.ok(sampled.logo, "sampled");
    const sites = new Set();
    for (let i = 0; i < count; i++) {
      const [x, y] = toMask(sampled.logo, i, width, height);
      sites.add(Math.floor(y) * width + Math.floor(x));
      for (const [name, [x0, y0, x1, y1]] of Object.entries(GAPS)) {
        const [a, b] = sourceToMask(x0, y0), [c, d] = sourceToMask(x1 + 1, y1 + 1);
        assert.ok(!(x >= a && x <= c && y >= b && y <= d), `${name} @${vw}`);
      }
    }
    assert.equal(sites.size, count, `no duplicated targets at ${vw}px (count ${count}, scale ${scale.toFixed(1)})`);
    assert.ok(sampled.registered.reduce((a, b) => a + b, 0) > 0, "® is real particles");
  });
}
