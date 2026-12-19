import * as THREE from 'three';

export interface MaterialPalette {
  travertine: THREE.MeshStandardMaterial;
  marble: THREE.MeshStandardMaterial;
  stuccoWarm: THREE.MeshStandardMaterial;
  stuccoCream: THREE.MeshStandardMaterial;
  terracotta: THREE.MeshStandardMaterial;
  terracottaDark: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  timberDark: THREE.MeshStandardMaterial;
  stoneDark: THREE.MeshStandardMaterial;
  roadStone: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  bronze: THREE.MeshStandardMaterial;
  crimson: THREE.MeshStandardMaterial;
  clothCream: THREE.MeshStandardMaterial;
  waterPool: THREE.MeshStandardMaterial;
  wheatGold: THREE.MeshStandardMaterial;
  foliageOlive: THREE.MeshStandardMaterial;
  foliageCypress: THREE.MeshStandardMaterial;
  vinePurple: THREE.MeshStandardMaterial;
  ironMetal: THREE.MeshStandardMaterial;
  clayEarth: THREE.MeshStandardMaterial;
  sandArena: THREE.MeshStandardMaterial;
  fireGlow: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  grassTex: THREE.CanvasTexture;
  fertileTex: THREE.CanvasTexture;
  sandTex: THREE.CanvasTexture;
  roadTex: THREE.CanvasTexture;
  terrainGrainTex: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, s: number) => void,
  isColor: boolean,
  maxAniso: number,
  repeat = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.min(8, maxAniso);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

export function createMaterialPalette(renderer: THREE.WebGLRenderer): MaterialPalette {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures: THREE.Texture[] = [];

  // 1. Terracotta tiled roof texture
  const roofTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#a84a32';
      ctx.fillRect(0, 0, s, s);
      const rows = 8;
      const cols = 12;
      const rh = s / rows;
      const cw = s / cols;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const shade = ((r * 7 + c * 13) % 5) * 6 - 12;
          ctx.fillStyle = `rgb(${178 + shade}, ${78 + Math.round(shade * 0.5)}, ${52 + Math.round(shade * 0.4)})`;
          ctx.fillRect(c * cw + 1, r * rh + 1, cw - 2, rh - 2);
          ctx.fillStyle = 'rgba(255,220,190,0.16)';
          ctx.fillRect(c * cw + 1, r * rh + 1, cw * 0.35, rh - 2);
          ctx.fillStyle = 'rgba(35,12,8,0.28)';
          ctx.fillRect(c * cw, (r + 1) * rh - 3, cw, 3);
        }
      }
    },
    true,
    maxAniso,
    2,
  );
  textures.push(roofTex);

  // 2. Roman stone travertine bump + color texture
  const stoneTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#ddd2be';
      ctx.fillRect(0, 0, s, s);
      const rows = 6;
      const rh = s / rows;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * 32;
        for (let x = -32; x < s + 32; x += 64) {
          const v = ((r * 11 + x) % 15) - 7;
          ctx.fillStyle = `rgb(${224 + v}, ${212 + v}, ${191 + v})`;
          ctx.fillRect(x + offset + 1, r * rh + 1, 62, rh - 2);
        }
        ctx.fillStyle = 'rgba(85,72,54,0.24)';
        ctx.fillRect(0, r * rh, s, 2);
      }
    },
    true,
    maxAniso,
    1,
  );
  textures.push(stoneTex);

  // 3. Roman basalt flagstone road texture
  const roadTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#5e564c';
      ctx.fillRect(0, 0, s, s);
      const step = 32;
      for (let y = 0; y < s; y += step) {
        const shift = ((y / step) % 2) * 16;
        for (let x = -16; x < s + 16; x += step) {
          const v = ((x * 5 + y * 9) % 22) - 11;
          ctx.fillStyle = `rgb(${132 + v}, ${124 + v}, ${112 + v})`;
          ctx.beginPath();
          ctx.roundRect(x + shift + 2, y + 2, step - 4, step - 4, 4);
          ctx.fill();
        }
      }
      // Subtle stone curb highlight along edges
      ctx.fillStyle = 'rgba(218, 206, 186, 0.42)';
      ctx.fillRect(0, 0, s, 8);
      ctx.fillRect(0, s - 8, s, 8);
    },
    true,
    maxAniso,
    1,
  );
  textures.push(roadTex);

  // 4. Mediterranean meadow grass texture
  const grassTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#5f733d';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 720; i++) {
        const x = (i * 53) % s;
        const y = (i * 97) % s;
        const r = 4 + (i % 10);
        ctx.fillStyle =
          i % 3 === 0
            ? 'rgba(116,134,68,0.28)'
            : i % 3 === 1
              ? 'rgba(62,80,38,0.26)'
              : 'rgba(148,130,82,0.18)';
        ctx.fillRect(x, y, r, r);
      }
    },
    true,
    maxAniso,
    6,
  );
  textures.push(grassTex);

  // 5. Fertile soil texture
  const fertileTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#4c632b';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 500; i++) {
        const x = (i * 41) % s;
        const y = (i * 73) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(98,124,48,0.3)' : 'rgba(56,74,28,0.28)';
        ctx.fillRect(x, y, 8, 6);
      }
    },
    true,
    maxAniso,
    4,
  );
  textures.push(fertileTex);

  // 6. Coastal sand texture
  const sandTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#c9ae7d';
      ctx.fillRect(0, 0, s, s);
      for (let i = 0; i < 520; i++) {
        const x = (i * 37) % s;
        const y = (i * 89) % s;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(225,204,164,0.26)' : 'rgba(162,134,90,0.24)';
        ctx.fillRect(x, y, 6, 4);
      }
    },
    true,
    maxAniso,
    4,
  );
  textures.push(sandTex);

  // 7. Contact shadow radial gradient
  const shadowTex = makeCanvasTexture(
    128,
    (ctx, s) => {
      const grad = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
      grad.addColorStop(0, 'rgba(18, 12, 6, 0.56)');
      grad.addColorStop(0.65, 'rgba(18, 12, 6, 0.24)');
      grad.addColorStop(1, 'rgba(18, 12, 6, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, s, s);
    },
    true,
    maxAniso,
    1,
  );
  textures.push(shadowTex);

  // 8. Seamless high-frequency painterly turf & soil detail texture (multiplied in dual-scale terrain shader)
  const terrainGrainTex = makeCanvasTexture(
    256,
    (ctx, s) => {
      ctx.fillStyle = '#e6e6de';
      ctx.fillRect(0, 0, s, s);
      // Seamless wrapped organic earth/turf dapple (drawn across periodic edges)
      const drawWrapCircle = (x: number, y: number, rad: number, color: string) => {
        ctx.fillStyle = color;
        for (let ox = -s; ox <= s; ox += s) {
          for (let oy = -s; oy <= s; oy += s) {
            const cx = x + ox;
            const cy = y + oy;
            if (cx + rad < 0 || cx - rad > s || cy + rad < 0 || cy - rad > s) continue;
            ctx.beginPath();
            ctx.arc(cx, cy, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      };
      for (let i = 0; i < 360; i++) {
        const x = (i * 73 + (i % 7) * 19) % s;
        const y = (i * 119 + (i % 11) * 13) % s;
        const rad = 2.5 + (i % 6);
        const col =
          i % 3 === 0
            ? 'rgba(255,252,236,0.22)'
            : i % 3 === 1
              ? 'rgba(110,122,92,0.22)'
              : 'rgba(162,150,118,0.18)';
        drawWrapCircle(x, y, rad, col);
      }
      // Crisp painterly short grass blades & tiny sunlit flecks
      for (let i = 0; i < 620; i++) {
        const x = (i * 47 + (i % 13) * 7) % s;
        const y = (i * 83 + (i % 17) * 5) % s;
        const w = i % 4 === 0 ? 2 : 1.5;
        const h = 3 + (i % 4);
        ctx.fillStyle =
          i % 5 === 0
            ? 'rgba(255,252,226,0.34)'
            : i % 2 === 0
              ? 'rgba(84,98,68,0.26)'
              : 'rgba(142,134,104,0.22)';
        ctx.fillRect(x, y, w, h);
      }
    },
    false,
    maxAniso,
    1,
  );
  textures.push(terrainGrainTex);

  const materials: THREE.Material[] = [];
  const reg = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const palette: MaterialPalette = {
    travertine: reg(new THREE.MeshStandardMaterial({ color: 0xe6dac4, map: stoneTex, roughness: 0.82, metalness: 0.04 })),
    marble: reg(new THREE.MeshStandardMaterial({ color: 0xebe3d5, roughness: 0.36, metalness: 0.08 })),
    stuccoWarm: reg(new THREE.MeshStandardMaterial({ color: 0xd1b083, roughness: 0.88, metalness: 0.02 })),
    stuccoCream: reg(new THREE.MeshStandardMaterial({ color: 0xded0b6, roughness: 0.85, metalness: 0.02 })),
    terracotta: reg(new THREE.MeshStandardMaterial({ color: 0xe6ddd5, map: roofTex, roughness: 0.65, metalness: 0.05 })),
    terracottaDark: reg(new THREE.MeshStandardMaterial({ color: 0x82321e, roughness: 0.7, metalness: 0.05 })),
    timber: reg(new THREE.MeshStandardMaterial({ color: 0x6e492a, roughness: 0.86, metalness: 0.04 })),
    timberDark: reg(new THREE.MeshStandardMaterial({ color: 0x422b18, roughness: 0.9, metalness: 0.05 })),
    stoneDark: reg(new THREE.MeshStandardMaterial({ color: 0x5d574f, roughness: 0.88, metalness: 0.06 })),
    roadStone: reg(
      new THREE.MeshStandardMaterial({
        color: 0xe2dbd0,
        map: roadTex,
        roughness: 0.86,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    ),
    gold: reg(new THREE.MeshStandardMaterial({ color: 0xd4a43f, roughness: 0.25, metalness: 0.86 })),
    bronze: reg(new THREE.MeshStandardMaterial({ color: 0x8f642d, roughness: 0.36, metalness: 0.78 })),
    crimson: reg(new THREE.MeshStandardMaterial({ color: 0x941e1f, roughness: 0.74, metalness: 0.05 })),
    clothCream: reg(new THREE.MeshStandardMaterial({ color: 0xeae0cc, roughness: 0.86, metalness: 0.02 })),
    waterPool: reg(new THREE.MeshStandardMaterial({ color: 0x227899, roughness: 0.14, metalness: 0.24 })),
    wheatGold: reg(new THREE.MeshStandardMaterial({ color: 0xcfa338, roughness: 0.8, metalness: 0.03 })),
    foliageOlive: reg(new THREE.MeshStandardMaterial({ color: 0x526b36, roughness: 0.86, metalness: 0.02 })),
    foliageCypress: reg(new THREE.MeshStandardMaterial({ color: 0x2c4a26, roughness: 0.88, metalness: 0.02 })),
    vinePurple: reg(new THREE.MeshStandardMaterial({ color: 0x5e2850, roughness: 0.74, metalness: 0.05 })),
    ironMetal: reg(new THREE.MeshStandardMaterial({ color: 0x525a63, roughness: 0.36, metalness: 0.82 })),
    clayEarth: reg(new THREE.MeshStandardMaterial({ color: 0x995333, roughness: 0.9, metalness: 0.02 })),
    sandArena: reg(new THREE.MeshStandardMaterial({ color: 0xcbb182, roughness: 0.92, metalness: 0.0 })),
    fireGlow: reg(
      new THREE.MeshStandardMaterial({
        color: 0xff6e24,
        emissive: 0xff5212,
        emissiveIntensity: 1.4,
        roughness: 0.4,
      }),
    ),
    contactShadow: reg(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.82,
      }),
    ),
    grassTex,
    fertileTex,
    sandTex,
    roadTex,
    terrainGrainTex,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };

  return palette;
}
