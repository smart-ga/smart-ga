/* =========================================
   SMART GA – Realistisches 3D-Smart-Home (three.js, lokal gehostet)
   -----------------------------------------
   Modernes Haus mit Flachdach, Glasfronten, Holzfassade, PV-Anlage,
   Garage mit Wallbox und E-Auto, Pool, Gartenleuchten und Bäumen.

   Automatik (Standard): Tag-Nacht-Zyklus – mittags Raffstores,
   abends Licht raumweise an, Pool und Gartenleuchten.

   Interaktiv (data-mode="hero"): Buttons [data-h3d] schalten
   Tag/Nacht, Licht, Beschattung, Alarm; Maus/Finger dreht das Haus.
========================================= */

import * as THREE from "../vendor/three/three.module.min.js";
import { RoomEnvironment } from "../vendor/three/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "../vendor/three/jsm/geometries/RoundedBoxGeometry.js";
import { OrbitControls } from "../vendor/three/jsm/controls/OrbitControls.js";
import { EffectComposer } from "../vendor/three/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "../vendor/three/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "../vendor/three/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "../vendor/three/jsm/postprocessing/OutputPass.js";
import { GTAOPass } from "../vendor/three/jsm/postprocessing/GTAOPass.js";

const CYCLE = 26;                     // Sekunden für einen Tag im Automatikmodus
const rand = (a, b) => a + Math.random() * (b - a);
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = x => Math.min(1, Math.max(0, x));
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

/* ---------- Texturen (prozedural, keine Bilddateien) ---------- */

function canvasTex(w, h, draw, rx = 1, ry = 1, srgb = true) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.anisotropy = 16;
    return t;
}

// Relief (Bump-Map) aus derselben Zeichnung → Holzfugen, Putz, Pflaster wirken plastisch
function bumpOf(tex) {
    const b = tex.clone();
    b.colorSpace = THREE.NoColorSpace;
    b.needsUpdate = true;
    return b;
}

const noise = (g, w, h, n, a, light = true) => {
    for (let i = 0; i < n; i++) {
        g.fillStyle = light ? `rgba(255,255,255,${Math.random() * a})` : `rgba(0,0,0,${Math.random() * a})`;
        g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
};

const TEX = {
    wood: () => canvasTex(1024, 1024, (g, w, h) => {
        for (let x = 0; x < w; x += 48) {
            g.fillStyle = `hsl(${24 + rand(-3, 3)}, ${rand(38, 50)}%, ${rand(34, 46)}%)`;
            g.fillRect(x, 0, 43, h);
            // Maserung
            for (let y = 0; y < h; y += 2) {
                g.fillStyle = `rgba(70,35,12,${rand(0, .16)})`;
                g.fillRect(x + rand(0, 42), y, rand(1, 2.5), rand(14, 70));
            }
            for (let k = 0; k < 6; k++) {
                g.fillStyle = `rgba(255,220,170,${rand(.03, .08)})`;
                g.fillRect(x + rand(2, 38), 0, rand(1, 3), h);
            }
            // Fuge mit Lichtkante
            g.fillStyle = "rgba(15,8,4,.8)";
            g.fillRect(x + 43, 0, 5, h);
            g.fillStyle = "rgba(255,230,200,.12)";
            g.fillRect(x, 0, 2, h);
        }
    }, 3, 1),

    plaster: () => canvasTex(512, 512, (g, w, h) => {
        g.fillStyle = "#eeebe5"; g.fillRect(0, 0, w, h);
        noise(g, w, h, 22000, .05, false); noise(g, w, h, 12000, .22);
    }, 4, 4),

    concrete: () => canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = "#9c9890"; g.fillRect(0, 0, w, h);
        noise(g, w, h, 6000, .08, false); noise(g, w, h, 4000, .12);
    }, 4, 4),

    gravel: () => canvasTex(512, 512, (g, w, h) => {
        g.fillStyle = "#4b4f55"; g.fillRect(0, 0, w, h);
        noise(g, w, h, 36000, .25, false); noise(g, w, h, 24000, .18);
    }, 5, 5),

    pv: () => canvasTex(512, 320, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, w, h);
        gr.addColorStop(0, "#1d3f73"); gr.addColorStop(.5, "#12284d"); gr.addColorStop(1, "#0b1a34");
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.strokeStyle = "rgba(160,195,240,.45)"; g.lineWidth = 2;
        for (let x = 0; x <= w; x += w / 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
        for (let y = 0; y <= h; y += h / 10) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        g.strokeStyle = "#d7dee6"; g.lineWidth = 10; g.strokeRect(0, 0, w, h);
    }),

    garage: () => canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = "#3a4048"; g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 26) {
            g.fillStyle = "#2a2f35"; g.fillRect(0, y + 23, w, 3);
            g.fillStyle = "rgba(255,255,255,.07)"; g.fillRect(0, y, w, 2);
        }
    }),

    paving: () => canvasTex(1024, 1024, (g, w, h) => {
        g.fillStyle = "#5e5b57"; g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 128) for (let x = (y / 128) % 2 ? -128 : 0; x < w; x += 256) {
            g.fillStyle = `hsl(36, 5%, ${rand(58, 70)}%)`;
            g.fillRect(x + 5, y + 5, 246, 118);
            g.fillStyle = "rgba(255,255,255,.08)"; g.fillRect(x + 5, y + 5, 246, 3);
        }
        noise(g, w, h, 30000, .08, false); noise(g, w, h, 12000, .06);
    }, 2, 3),

    grass: () => canvasTex(1024, 1024, (g, w, h) => {
        g.fillStyle = "#3b5631"; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 60000; i++) {
            g.fillStyle = `hsl(${rand(80, 110)}, ${rand(22, 38)}%, ${rand(18, 34)}%)`;
            g.fillRect(Math.random() * w, Math.random() * h, 1.5, rand(2, 5));
        }
    }, 8, 8),

    interior: () => canvasTex(512, 256, (g, w, h) => {
        // warmes, weiches Raumlicht mit dezenten Silhouetten (wirkt von außen realistisch)
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, "#d9b98c"); gr.addColorStop(.6, "#a77a4c"); gr.addColorStop(1, "#4a3424");
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        [[.25, .18], [.72, .2]].forEach(([x, y]) => {
            const r = g.createRadialGradient(w * x, h * y, 4, w * x, h * y, w * .32);
            r.addColorStop(0, "rgba(255,240,210,.95)"); r.addColorStop(1, "rgba(255,240,210,0)");
            g.fillStyle = r; g.fillRect(0, 0, w, h);
        });
        g.fillStyle = "rgba(40,28,20,.55)";
        g.fillRect(w * .06, h * .62, w * .36, h * .2);              // Sofa
        g.fillRect(w * .66, h * .28, w * .16, h * .6);              // Regal
        g.fillStyle = "rgba(40,28,20,.35)";
        g.fillRect(w * .5, h * .55, w * .03, h * .3);               // Stehlampe
    }),

    fade: () => {
        const c = document.createElement("canvas"); c.width = c.height = 256;
        const g = c.getContext("2d");
        const r = g.createRadialGradient(128, 128, 40, 128, 128, 128);
        r.addColorStop(0, "#fff"); r.addColorStop(.55, "#fff"); r.addColorStop(1, "#000");
        g.fillStyle = r; g.fillRect(0, 0, 256, 256);
        return new THREE.CanvasTexture(c);
    }
};

/* ---------- Bausteine ---------- */

function mesh(geo, mat, x = 0, y = 0, z = 0, parent, shadow = true) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
}
const box = (w, h, d, mat, x, y, z, p, s) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, p, s);
const rbox = (w, h, d, r, mat, x, y, z, p) => mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat, x, y, z, p);

/* ---------- Szene ---------- */

function buildScene() {

    const scene = new THREE.Scene();

    const tWood = TEX.wood(), tPlaster = TEX.plaster(), tPaving = TEX.paving(), tConcrete = TEX.concrete(), tGravel = TEX.gravel();

    const M = {
        plaster: new THREE.MeshStandardMaterial({ map: tPlaster, bumpMap: bumpOf(tPlaster), bumpScale: 0.6, roughness: 0.9 }),
        concrete: new THREE.MeshStandardMaterial({ map: tConcrete, bumpMap: bumpOf(tConcrete), bumpScale: 0.8, roughness: 0.95 }),
        slab:    new THREE.MeshStandardMaterial({ color: 0x272c33, roughness: 0.55, metalness: 0.25 }),
        gravel:  new THREE.MeshStandardMaterial({ map: tGravel, bumpMap: bumpOf(tGravel), bumpScale: 2, roughness: 1 }),
        frame:   new THREE.MeshStandardMaterial({ color: 0x1f2328, roughness: 0.35, metalness: 0.7 }),
        wood:    new THREE.MeshStandardMaterial({ map: tWood, bumpMap: bumpOf(tWood), bumpScale: 2.2, roughness: 0.68 }),
        garage:  new THREE.MeshStandardMaterial({ map: TEX.garage(), roughness: 0.45, metalness: 0.5 }),
        pv:      new THREE.MeshPhysicalMaterial({ map: TEX.pv(), roughness: 0.18, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.08 }),
        paving:  new THREE.MeshStandardMaterial({ map: tPaving, bumpMap: bumpOf(tPaving), bumpScale: 1.6, roughness: 0.85 }),
        grass:   new THREE.MeshStandardMaterial({ map: TEX.grass(), roughness: 1, alphaMap: TEX.fade(), transparent: true, depthWrite: false }),
        deck:    new THREE.MeshStandardMaterial({ map: tWood, bumpMap: bumpOf(tWood), bumpScale: 2, color: 0xc49a72, roughness: 0.7 }),
        blind:   new THREE.MeshStandardMaterial({ color: 0x59616b, roughness: 0.45, metalness: 0.6 }),
        trunk:   new THREE.MeshStandardMaterial({ color: 0x4e3a2b, roughness: 1 }),
        leaves:  [0x41753a, 0x35662f, 0x4d8442, 0x2f5a2a].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82 })),
        hedge:   new THREE.MeshStandardMaterial({ color: 0x2f5b2c, roughness: 0.9 }),
        coping:  new THREE.MeshStandardMaterial({ color: 0xe4e0d8, roughness: 0.7 }),
        water:   new THREE.MeshPhysicalMaterial({ color: 0x1593b8, roughness: 0.03, metalness: 0.1, clearcoat: 1, emissive: 0x18c6ff, emissiveIntensity: 0 }),
        led:     new THREE.MeshStandardMaterial({ color: 0x69c32d, emissive: 0x69c32d, emissiveIntensity: 2 }),
        siren:   new THREE.MeshStandardMaterial({ color: 0x551111, emissive: 0xff2a2a, emissiveIntensity: 0 }),
        bollard: new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 0 }),
        carBody: new THREE.MeshPhysicalMaterial({ color: 0x23364f, metalness: 0.7, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.04 }),
        carGlass: new THREE.MeshPhysicalMaterial({ color: 0x0c1118, metalness: 0.9, roughness: 0.05, clearcoat: 1 }),
        tyre:    new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.9 }),
        rim:     new THREE.MeshStandardMaterial({ color: 0x9aa1aa, metalness: 0.9, roughness: 0.3 }),
        head:    new THREE.MeshStandardMaterial({ color: 0xdfe8ff, emissive: 0xcfe0ff, emissiveIntensity: 0 }),
        tail:    new THREE.MeshStandardMaterial({ color: 0x5a0b0b, emissive: 0xff2020, emissiveIntensity: 0.4 }),
        cable:   new THREE.MeshStandardMaterial({ color: 0x15181c, emissive: 0x69c32d, emissiveIntensity: 0, roughness: 0.6 })
    };

    /* Gelände */
    const ground = mesh(new THREE.CircleGeometry(21, 96), M.grass, 0, 0, 0, scene, false);
    ground.rotation.x = -Math.PI / 2;

    const drive = mesh(new THREE.PlaneGeometry(4.6, 10.5), M.paving, 6.3, 0.012, 7.5, scene, false);
    drive.rotation.x = -Math.PI / 2;
    const path = mesh(new THREE.PlaneGeometry(1.6, 5.2), M.paving, 3.25, 0.011, 5.9, scene, false);
    path.rotation.x = -Math.PI / 2;

    /* Haus */
    const house = new THREE.Group();
    scene.add(house);

    // leicht gerundete Kanten fangen Licht ein → wirkt wie echtes Bauteil statt Computer-Kiste
    rbox(9.4, 0.25, 6.9, 0.03, M.concrete, -0.5, 0.12, 0, house);          // Sockel
    rbox(9, 3, 6.5, 0.04, M.plaster, -0.5, 1.75, 0, house);                // EG
    rbox(9.7, 0.34, 7.2, 0.04, M.slab, -0.5, 3.42, 0, house);              // Deckenplatte
    rbox(6.4, 2.8, 6.2, 0.03, M.wood, -1.8, 5.0, 0.6, house);              // OG Holz
    rbox(7.1, 0.32, 6.9, 0.04, M.slab, -1.8, 6.56, 0.6, house);            // Flachdach
    box(6.7, 0.04, 6.5, M.gravel, -1.8, 6.74, 0.6, house, false);          // Kies
    // Attika-Blech rund um das Dach
    [[7.14, 0.12, 0.1, -1.8, 6.78, 4.03], [7.14, 0.12, 0.1, -1.8, 6.78, -2.83],
     [0.1, 0.12, 6.9, -5.35, 6.78, 0.6], [0.1, 0.12, 6.9, 1.75, 6.78, 0.6]].forEach(([w, h, d, x, y, z]) => box(w, h, d, M.frame, x, y, z, house));
    rbox(4.3, 2.75, 6, 0.04, M.plaster, 6.35, 1.6, -0.25, house);          // Garage
    rbox(4.7, 0.3, 6.4, 0.04, M.slab, 6.35, 3.1, -0.25, house);
    box(3.4, 2.2, 0.08, M.garage, 6.35, 1.35, 2.78, house);                // Tor

    // Wallbox
    box(0.34, 0.55, 0.16, M.frame, 4.45, 1.45, 2.82, house);
    box(0.07, 0.14, 0.02, M.led, 4.45, 1.6, 2.91, house, false);

    // Alarm-Sirene
    box(0.35, 0.35, 0.12, M.siren, 2.9, 3.0, 3.3, house, false);

    /* Fenster mit Innenraum */
    const windows = [];
    const interiorTex = TEX.interior();
    function windowUnit(w, h, x, y, z, rotY = 0, order = 0) {
        const g = new THREE.Group();
        const room = new THREE.MeshStandardMaterial({
            map: interiorTex, emissive: 0xffffff, emissiveMap: interiorTex,
            emissiveIntensity: 0, roughness: 1, color: 0x2e2a26
        });
        mesh(new THREE.PlaneGeometry(w, h), room, 0, 0, 0.012, g, false);  // Raumansicht hinter dem Glas
        const glass = new THREE.MeshPhysicalMaterial({
            color: 0x0b1118, metalness: 0.3, roughness: 0.04,
            transparent: true, opacity: 0.5, clearcoat: 0.6,
            envMapIntensity: 0.9
        });
        mesh(new THREE.PlaneGeometry(w, h), glass, 0, 0, 0.045, g, false);
        box(w + 0.14, 0.09, 0.14, M.frame, 0, h / 2, 0, g);
        box(w + 0.14, 0.09, 0.14, M.frame, 0, -h / 2, 0, g);
        box(0.09, h, 0.14, M.frame, -w / 2, 0, 0, g);
        box(0.09, h, 0.14, M.frame, w / 2, 0, 0, g);
        if (w > 2) box(0.06, h, 0.1, M.frame, 0, 0, 0, g);
        box(w + 0.3, 0.05, 0.26, M.frame, 0, -h / 2 - 0.07, 0.1, g);      // Fensterbank (Alu)
        g.position.set(x, y, z);
        g.rotation.y = rotY;
        house.add(g);
        windows.push({ room, order, level: 0 });
    }

    windowUnit(4.2, 2.35, -2.4, 1.62, 3.26, 0, 0);
    windowUnit(1.4, 2.35, 1.6, 1.62, 3.26, 0, 1);
    box(1.1, 2.35, 0.08, M.frame, 3.25, 1.45, 3.27, house);                 // Haustür
    box(0.05, 0.6, 0.06, M.rim, 3.6, 1.45, 3.33, house, false);
    windowUnit(2.4, 1.6, -5.01, 1.9, -0.5, -Math.PI / 2, 2);
    windowUnit(2.2, 1.6, 1.42, 5.05, 0.2, Math.PI / 2, 5);

    const blinds = [];
    function upperWindow(w, x, order) {
        windowUnit(w, 1.95, x, 4.95, 3.71, 0, order);
        box(w + 0.2, 0.16, 0.2, M.frame, x, 6.02, 3.8, house);               // Raffstore-Kasten
        const b = box(w + 0.08, 1.95, 0.04, M.blind, x, 4.95, 3.86, house);
        blinds.push({ mesh: b, top: 5.94, h: 1.95 });
    }
    upperWindow(2.6, -3.3, 3);
    upperWindow(2.6, -0.4, 4);

    /* PV-Anlage */
    const pv = new THREE.Group();
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const p = box(1.35, 0.05, 0.95, M.pv, c * 1.45 - 2.2, 0.12, r * 1.4 - 1.4, pv);
        p.rotation.x = 0.24;                                   // zur Kamera/Süden geneigt
        box(0.05, 0.3, 0.05, M.frame, c * 1.45 - 2.2, -0.05, r * 1.4 - 1.0, pv);
    }
    pv.position.set(-1.8, 6.78, 0.6);
    house.add(pv);

    /* Terrasse, Pool, Hecken */
    box(7.5, 0.16, 3.2, M.deck, -2.2, 0.08, 5.1, scene);
    box(5.4, 0.2, 3.1, M.coping, -9.3, 0.1, 4.2, scene);
    const water = mesh(new THREE.PlaneGeometry(4.8, 2.5), M.water, -9.3, 0.21, 4.2, scene, false);
    water.rotation.x = -Math.PI / 2;
    const poolLight = new THREE.PointLight(0x2fd5ff, 0, 8, 2);
    poolLight.position.set(-9.3, 0.7, 4.2);
    scene.add(poolLight);

    rbox(0.8, 0.9, 7, 0.3, M.hedge, -12.6, 0.45, 1.5, scene);
    rbox(7.5, 0.9, 0.8, 0.3, M.hedge, -8.8, 0.45, -2.6, scene);

    /* Gartenleuchten */
    [[3.8, 4.2], [3.8, 7.6], [8.9, 4.5], [8.9, 8.2], [8.9, 11.6], [-5.8, 6.9], [1.2, 6.9]].forEach(([x, z]) => {
        mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.6, 12), M.frame, x, 0.3, z, scene);
        mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.1, 12), M.bollard, x, 0.62, z, scene, false);
    });

    /* E-Auto vor der Garage (aus Seitenprofil extrudiert) */
    const car = new THREE.Group();
    const body = new THREE.Shape();
    [[-2.25, 0.3], [2.2, 0.3], [2.32, 0.52], [2.24, 0.78], [0.9, 0.96], [0.2, 1.42],
     [-0.9, 1.46], [-1.92, 1.06], [-2.26, 0.96], [-2.32, 0.6]].forEach(([x, y], i) => i ? body.lineTo(x, y) : body.moveTo(x, y));
    body.closePath();
    const bodyGeo = new THREE.ExtrudeGeometry(body, { depth: 1.76, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 4, curveSegments: 8 });
    bodyGeo.translate(0, 0, -0.88);
    mesh(bodyGeo, M.carBody, 0, 0, 0, car);

    const glassShape = new THREE.Shape();
    [[0.95, 0.94], [0.25, 1.4], [-0.9, 1.44], [-1.96, 1.04], [-1.6, 0.96]].forEach(([x, y], i) => i ? glassShape.lineTo(x, y) : glassShape.moveTo(x, y));
    glassShape.closePath();
    const glassGeo = new THREE.ExtrudeGeometry(glassShape, { depth: 1.98, bevelEnabled: false });
    glassGeo.translate(0, 0, -0.99);
    mesh(glassGeo, M.carGlass, 0, 0, 0, car, false);

    [[1.45, 0.86], [1.45, -0.86], [-1.45, 0.86], [-1.45, -0.86]].forEach(([x, z]) => {
        const t = mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.26, 32), M.tyre, x, 0.37, z, car);
        t.rotation.x = Math.PI / 2;
        const r = mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.28, 24), M.rim, x, 0.37, z, car, false);
        r.rotation.x = Math.PI / 2;
    });
    box(0.05, 0.05, 1.5, M.head, 2.33, 0.68, 0, car, false);              // LED-Lichtband vorn
    box(0.05, 0.06, 1.6, M.tail, -2.36, 0.86, 0, car, false);             // Rücklichtband
    car.rotation.y = -Math.PI / 2;
    car.position.set(6.4, 0, 6.6);
    scene.add(car);

    const cablePath = new THREE.CatmullRomCurve3([
        new THREE.Vector3(4.45, 1.2, 2.9),
        new THREE.Vector3(4.6, 0.15, 3.6),
        new THREE.Vector3(5.2, 0.1, 4.4),
        new THREE.Vector3(5.5, 0.75, 4.7)
    ]);
    mesh(new THREE.TubeGeometry(cablePath, 40, 0.035, 8), M.cable, 0, 0, 0, scene);

    /* Bäume */
    function tree(x, z, s) {
        const t = new THREE.Group();
        mesh(new THREE.CylinderGeometry(0.12 * s, 0.2 * s, 2.2 * s, 10), M.trunk, 0, 1.1 * s, 0, t);
        for (let i = 0; i < 13; i++) {
            const r = rand(0.5, 1.0) * s;
            const c = mesh(new THREE.IcosahedronGeometry(r, 4), M.leaves[i % 4],
                rand(-0.7, 0.7) * s, rand(2.3, 3.3) * s, rand(-0.7, 0.7) * s, t);
            c.scale.y = rand(0.85, 1.05);
        }
        t.position.set(x, 0, z);
        t.rotation.y = rand(0, Math.PI);
        scene.add(t);
    }
    tree(-11.5, -4, 1.25); tree(10.8, -4.2, 1.1); tree(-5.8, -6.8, 0.95); tree(12, 5.8, 0.8); tree(-14, 7, 0.9);

    /* Echte Grashalme (Instancing) mit leichtem Wind */
    const grassUniforms = { uTime: { value: 0 } };
    {
        const many = window.matchMedia("(pointer: fine)").matches ? 28000 : 10000;   // breitere Halme gleichen die geringere Anzahl aus
        const blade = new THREE.PlaneGeometry(0.056, 0.26, 1, 3);
        const pos = blade.attributes.position;
        for (let i = 0; i < pos.count; i++) {                   // nach oben spitz zulaufen
            const y = pos.getY(i) + 0.13;
            pos.setX(i, pos.getX(i) * (1 - y / 0.26));
            pos.setY(i, y);
        }
        blade.computeVertexNormals();
        const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide });
        mat.onBeforeCompile = sh => {
            sh.uniforms.uTime = grassUniforms.uTime;
            sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>", `
                #include <begin_vertex>
                vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
                float k = position.y / 0.26;
                transformed.x += sin(uTime * 1.6 + ip.x * 0.7 + ip.z * 0.5) * 0.05 * k * k;
                transformed.z += cos(uTime * 1.3 + ip.x * 0.4) * 0.03 * k * k;
            `);
            // Halme bekommen von unten nach oben einen Farbverlauf
            sh.vertexShader = sh.vertexShader.replace("void main() {", "varying float vK;\nvoid main() { vK = position.y / 0.26;");
            sh.fragmentShader = "varying float vK;\n" + sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb *= mix(0.45, 1.15, vK);");
        };
        const blocked = (x, z) =>
            (x > -5.6 && x < 8.8 && z > -3.8 && z < 3.8) ||          // Haus + Garage
            (x > 3.9 && x < 8.7 && z > 2 && z < 13) ||               // Einfahrt
            (x > 2.3 && x < 4.2 && z > 3 && z < 8.6) ||              // Weg
            (x > -6.1 && x < 1.7 && z > 3.4 && z < 6.8) ||           // Terrasse
            (x > -12.1 && x < -6.5 && z > 2.6 && z < 5.8) ||         // Pool
            (x > -13.1 && x < -12.1 && z > -2.1 && z < 5.1) ||       // Hecke
            (x > -12.6 && x < -5 && z > -3.1 && z < -2.1);
        const grass = new THREE.InstancedMesh(blade, mat, many);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
        const col = new THREE.Color();
        let n = 0, guard = 0;
        while (n < many && guard++ < many * 4) {
            const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 13.5;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (blocked(x, z)) continue;
            if (r > 8.5 && Math.random() < Math.pow((r - 8.5) / 5, 1.4)) continue; // zum Rand hin ausdünnen
            e.set(rand(-0.25, 0.25), Math.random() * Math.PI, rand(-0.25, 0.25));
            q.setFromEuler(e);
            const h = rand(0.55, 1.25);
            sc.set(rand(0.8, 1.3), h, 1);
            m4.compose(v.set(x, 0, z), q, sc);
            grass.setMatrixAt(n, m4);
            grass.setColorAt(n, col.setHSL(rand(0.22, 0.3), rand(0.35, 0.55), rand(0.2, 0.32)));
            n++;
        }
        grass.count = n;
        grass.name = "grass";
        grass.receiveShadow = true;
        grass.castShadow = false;
        scene.add(grass);
    }

    /* Kontaktschatten (weiche Bodenverdunkelung unter Haus und Auto) */
    const cTex = (() => {
        const c = document.createElement("canvas"); c.width = c.height = 128;
        const g = c.getContext("2d");
        const r = g.createRadialGradient(64, 64, 8, 64, 64, 64);
        r.addColorStop(0, "rgba(0,0,0,.75)"); r.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = r; g.fillRect(0, 0, 128, 128);
        return new THREE.CanvasTexture(c);
    })();
    const cMat = new THREE.MeshBasicMaterial({ map: cTex, transparent: true, depthWrite: false });
    [[1, 0, 17, 12], [6.4, 6.6, 3.2, 6.2]].forEach(([x, z, w, d]) => {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), cMat);
        p.rotation.x = -Math.PI / 2;
        p.position.set(x, 0.02, z);
        p.renderOrder = 1;
        scene.add(p);
    });

    /* Himmel: Verlauf + Sterne + Mond */
    const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false,
        uniforms: { top: { value: new THREE.Color(0x3f78c4) }, bottom: { value: new THREE.Color(0xcfe3f5) } },
        vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: "uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y * 1.6 + 0.05, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.8)), 1.0); }"
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), skyMat));

    const starGeo = new THREE.BufferGeometry();
    const starPos = [];
    for (let i = 0; i < 900; i++) {
        const th = Math.random() * Math.PI * 2, ph = Math.acos(rand(0.08, 1));
        starPos.push(80 * Math.sin(ph) * Math.cos(th), 80 * Math.cos(ph), 80 * Math.sin(ph) * Math.sin(th));
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    const dot = (() => {
        const c = document.createElement("canvas"); c.width = c.height = 32;
        const g = c.getContext("2d");
        const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
        r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.4, "rgba(255,255,255,.6)"); r.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = r; g.fillRect(0, 0, 32, 32);
        return new THREE.CanvasTexture(c);
    })();
    const starMat = new THREE.PointsMaterial({ color: 0xffffff, map: dot, size: 3, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false });
    scene.add(new THREE.Points(starGeo, starMat));

    const moonMat = new THREE.MeshBasicMaterial({ color: 0xfff6dd, transparent: true, opacity: 0 });
    const moon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 24, 16), moonMat);
    moon.position.set(-30, 34, -55);
    scene.add(moon);

    /* Licht */
    const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x3a4a30, 0.8);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 70 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);

    const inside = new THREE.PointLight(0xffc27a, 0, 20, 2);
    inside.position.set(-1, 1.2, 8);
    scene.add(inside);

    const alarmLight = new THREE.PointLight(0xff2a2a, 0, 18, 2);
    alarmLight.position.set(2.9, 3.4, 4.2);
    scene.add(alarmLight);

    return { scene, sun, hemi, windows, blinds, inside, poolLight, alarmLight, M, skyMat, starMat, moonMat, grassUniforms, grass: scene.getObjectByName("grass") };
}

/* ---------- Zustand anwenden ---------- */

const cDay = new THREE.Color(0xfff4e3), cDusk = new THREE.Color(0xff9150), cNight = new THREE.Color(0x6c86d0);
const tmp = new THREE.Color();

const skyDay = [new THREE.Color(0x3d7fd6), new THREE.Color(0xb9d6f0)];
const skyDusk = [new THREE.Color(0x2b3a6b), new THREE.Color(0xf29a62)];
const skyNight = [new THREE.Color(0x03060f), new THREE.Color(0x0d1a33)];

function applyState(s, st, now, renderer, instant = false) {

    const day = st.day;
    const az = st.sunAngle;

    s.sun.position.set(Math.cos(az) * 22, lerp(3, 15, day), Math.sin(az) * 10 + 7);   // flacher → lange, sichtbare Schatten
    s.sun.intensity = lerp(0.12, 2.7, day);
    tmp.copy(cNight).lerp(cDusk, smooth(0, 0.45, day)).lerp(cDay, smooth(0.45, 1, day));
    s.sun.color.copy(tmp);
    s.hemi.intensity = lerp(0.22, 0.85, day);
    s.hemi.color.set(day > 0.5 ? 0xcfe6ff : 0x7f95cf);
    renderer.toneMappingExposure = lerp(0.95, 1.05, day);
    if (s.bloom) { s.bloom.strength = lerp(0.7, 0.18, day); s.bloom.threshold = lerp(0.82, 0.97, day); }

    const dusk = smooth(0.15, 0.5, day) * (1 - smooth(0.55, 0.9, day));
    s.skyMat.uniforms.top.value.copy(skyNight[0]).lerp(skyDay[0], smooth(0.3, 0.9, day)).lerp(skyDusk[0], dusk * 0.6);
    s.skyMat.uniforms.bottom.value.copy(skyNight[1]).lerp(skyDay[1], smooth(0.3, 0.9, day)).lerp(skyDusk[1], dusk);
    s.starMat.opacity = 1 - smooth(0.05, 0.4, day);
    s.moonMat.opacity = 1 - smooth(0.1, 0.45, day);

    s.windows.forEach(w => {
        const target = clamp01(st.light * 1.4 - w.order * 0.08);
        w.level = instant ? target : lerp(w.level, target, 0.08);
        w.room.emissiveIntensity = w.level * 2.1;
    });
    s.inside.intensity = st.light * 9;

    s.blinds.forEach(b => {
        const k = Math.max(0.03, st.shade);
        b.mesh.scale.y = k;
        b.mesh.position.y = b.top - (b.h * k) / 2;
    });

    s.M.water.emissiveIntensity = st.outdoor * 1.5;
    s.poolLight.intensity = 0;
    s.M.bollard.emissiveIntensity = st.outdoor * 3;
    s.M.head.emissiveIntensity = st.outdoor * 1.5;

    const pulse = 0.5 + 0.5 * Math.sin(now / 350);
    s.M.cable.emissiveIntensity = 0.3 + pulse * 0.9;
    s.M.led.emissiveIntensity = 1 + pulse * 2;

    const flash = st.alarm > 0.01 ? (Math.sin(now / 110) > 0 ? 1 : 0.15) * st.alarm : 0;
    s.M.siren.emissiveIntensity = flash * 6;
    s.alarmLight.intensity = flash * 45;
}

/* ---------- Mount ---------- */

const mounted = new WeakSet();

export function mount(container) {

    if (!container || mounted.has(container)) return;
    mounted.add(container);

    try {
        setup(container);
    } catch (e) {
        console.warn("SMART GA 3D: WebGL nicht verfügbar, zeige Video.", e);
        container.querySelector(".h3d-canvas")?.remove();
        window.h3dFallback?.(container);
    }
}

function setup(container) {

    const stage = container.dataset.mode === "stage";              // Szene als Hintergrund einer Box
    const interactive = container.dataset.mode === "hero" || stage;
    const capture = /h3d-capture/.test(location.search);
    const desktop = window.matchMedia("(pointer: fine)").matches && window.innerWidth > 1000;

    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" });

    // Auf PC-Monitoren (Pixelverhältnis 1) intern höher rendern → scharf wie auf dem Handy
    // Große Bühne (ganze Box): Auflösung etwas begrenzen, damit es auch auf schwächeren PCs flüssig bleibt
    // Höchste Qualität: intern mit doppelter Auflösung rendern. Ist der Rechner zu langsam,
    // wird automatisch eine Stufe zurückgeschaltet (siehe "adaptiv" unten).
    let dpr = capture ? 2 : Math.min(1.25, window.devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.className = "h3d-canvas";
    container.prepend(canvas);

    const s = buildScene();
    if (capture) s.sun.shadow.mapSize.set(4096, 4096);
    else if (!desktop) s.sun.shadow.mapSize.set(1024, 1024);
    renderer.shadowMap.autoUpdate = capture;   // Schatten nur jedes 3. Bild neu berechnen (Sonne bewegt sich langsam)
    const pmrem = new THREE.PMREMGenerator(renderer);
    s.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    s.scene.environmentIntensity = 0.45;

    const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 200);
    const target = new THREE.Vector3(-0.6, 2.4, 1.4);

    /* Nachbearbeitung: Kantenglättung (MSAA) + Leuchten (Bloom) */
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: capture ? 8 : 4 });
    const composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(s.scene, camera));

    // Umgebungsverdeckung (GTAO): weiche Kontaktschatten in Ecken, unter Dach, Fenstern, Auto
    let ao = null;
    if (capture) {   // Umgebungsschatten nur noch für das Video (spart viel Rechenleistung)
        ao = new GTAOPass(s.scene, camera, 1, 1);
        ao.output = GTAOPass.OUTPUT.Default;
        ao.blendIntensity = 1;
        ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.5, thickness: 1.5, scale: 1.3, samples: capture ? 16 : 12, distanceFallOff: 1 });
        ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
        composer.addPass(ao);
    }
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.6, 0.9);
    s.bloom = bloom;
    composer.addPass(bloom);
    composer.addPass(new OutputPass());

    /* Drehen mit Maus/Finger */
    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(target);
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minPolarAngle = 0.75;
    controls.maxPolarAngle = 1.32;
    controls.rotateSpeed = 0.6;
    let lastUser = -1e9;
    controls.addEventListener("start", () => { lastUser = performance.now(); container.classList.add("dragging"); });
    controls.addEventListener("end", () => { lastUser = performance.now(); container.classList.remove("dragging"); });
    if (!interactive) {
        canvas.style.touchAction = "pan-y";
        controls.enabled = window.matchMedia("(pointer: fine)").matches;
    }

    function resize() {
        const w = container.clientWidth, h = container.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        composer.setSize(w, h);
        if (ao) ao.setSize(w * dpr * (capture ? 1 : 0.5), h * dpr * (capture ? 1 : 0.5));
        bloom.setSize(w * dpr * 0.5, h * dpr * 0.5);
        camera.aspect = w / h;
        // Bühne: Haus seitlich neben den Text schieben (rechts, bei Arabisch links)
        if (stage && w > 900) {
            const rtl = document.documentElement.dir === "rtl";
            camera.setViewOffset(w, h, (rtl ? 0.22 : -0.22) * w, 0, w, h);
        } else {
            camera.clearViewOffset();
        }
        camera.updateProjectionMatrix();
    }
    resize();
    new ResizeObserver(resize).observe(container);

    let visible = true;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.02 }).observe(container);

    /* Automatik oder manuell */
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const state = { day: 1, sunAngle: 0.8, light: 0, shade: 0, outdoor: 0, alarm: 0 };
    const manual = { active: false, day: 1, light: 0, shade: 0, alarm: 0 };
    const buttons = (container.closest(".h3d-wrap") || container).querySelectorAll("[data-h3d]");

    function syncButtons() {
        buttons.forEach(b => {
            const k = b.dataset.h3d;
            const on =
                (k === "auto" && !manual.active) ||
                (manual.active && k === "night" && manual.day < 0.5) ||
                (manual.active && k === "light" && manual.light > 0.5) ||
                (manual.active && k === "shade" && manual.shade > 0.5) ||
                (manual.active && k === "alarm" && manual.alarm > 0.5);
            b.classList.toggle("on", on);
            b.setAttribute("aria-pressed", on);
        });
    }

    buttons.forEach(b => b.addEventListener("click", () => {
        const k = b.dataset.h3d;
        if (k === "auto") { manual.active = false; syncButtons(); return; }
        if (!manual.active) {
            manual.active = true;
            manual.day = state.day > 0.5 ? 1 : 0;
            manual.light = state.light > 0.5 ? 1 : 0;
            manual.shade = state.shade > 0.5 ? 1 : 0;
            manual.alarm = 0;
        }
        if (k === "night") { manual.day = manual.day > 0.5 ? 0 : 1; if (manual.day < 0.5) manual.light = 1; }
        if (k === "light") manual.light = manual.light > 0.5 ? 0 : 1;
        if (k === "shade") manual.shade = manual.shade > 0.5 ? 0 : 1;
        if (k === "alarm") manual.alarm = manual.alarm > 0.5 ? 0 : 1;
        syncButtons();
    }));
    syncButtons();

    const start = performance.now();
    let last = start;
    let swingTime = 0;
    const want = new THREE.Vector3();

    function frame(now) {
        if (!container.isConnected) {
            controls.dispose(); composer.dispose(); renderer.dispose();
            return;
        }
        requestAnimationFrame(frame);
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (!visible) return;

        let tDay, tLight, tShade, tOutdoor, tAlarm, tSun;
        if (manual.active) {
            tDay = manual.day;
            tLight = manual.light;
            tShade = manual.shade;
            tOutdoor = manual.day < 0.5 ? 1 : 0;
            tAlarm = manual.alarm;
            tSun = manual.day > 0.5 ? 0.9 : 2.6;
        } else {
            const sec = ((now - start) / 1000) * (reduce ? 0.6 : 1);
            const t = (sec / CYCLE + 0.1) % 1;
            const elev = Math.sin(t * Math.PI * 2 - Math.PI * 0.25);
            tDay = smooth(-0.15, 0.35, elev);
            tLight = smooth(0.35, 0.75, 1 - tDay);
            tShade = smooth(0.55, 0.85, elev);
            tOutdoor = smooth(0.45, 0.85, 1 - tDay);
            tAlarm = 0;
            tSun = t * Math.PI * 2;
        }
        const k = manual.active ? 0.05 : 0.25;
        state.day = lerp(state.day, tDay, k);
        state.light = lerp(state.light, tLight, k);
        state.shade = lerp(state.shade, tShade, manual.active ? 0.04 : 0.25);
        state.outdoor = lerp(state.outdoor, tOutdoor, k);
        state.alarm = lerp(state.alarm, tAlarm, 0.2);
        state.sunAngle = manual.active ? lerp(state.sunAngle, tSun, 0.03) : tSun;

        applyState(s, state, now, renderer);

        if (now - lastUser > 6000) {
            swingTime += dt;
            const ang = 0.5 + Math.sin(swingTime * 0.12) * (reduce ? 0.2 : 0.5);
            const r = camera.aspect < 1 ? 44 : stage ? (camera.aspect > 1.6 ? 27 : 33) : (interactive ? 30 : 32);
            want.set(target.x + Math.sin(ang) * r, 12.5, target.z + Math.cos(ang) * r);
            camera.position.lerp(want, 0.03);
        }
        controls.update();

        s.grassUniforms.uTime.value = now / 1000;
        if (++frameNo % 3 === 0 || manual.active) renderer.shadowMap.needsUpdate = true;
        composer.render();

        // adaptiv: läuft es zu langsam, eine Qualitätsstufe zurück (erst Auflösung, dann AO)
        if (perf.n++ >= 0) perf.sum += dt;
        if (perf.n === 91) {
            const avg = perf.sum / 90;
            perf.n = 0; perf.sum = 0;
            // unter ~45 Bilder/s: eine Stufe leichter (Auflösung → Umgebungsschatten → Gras/Auflösung)
            if (avg > 0.022 && perf.level < 3) {
                perf.level++;
                if (perf.level === 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); }
                if (perf.level === 2 && ao) { ao.enabled = false; }
                if (perf.level === 3) { dpr = 1; renderer.setPixelRatio(1); if (s.grass) s.grass.count = Math.floor(s.grass.count / 2); }
                resize();
            }
        }
    }
    const perf = { n: -30, sum: 0, level: 0 };
    let frameNo = 0;

    camera.position.set(target.x + Math.sin(0.5) * 32, 12.5, target.z + Math.cos(0.5) * 32);
    container.classList.add("webgl-ready");

    // Aufnahme-Modus (nur zum Erzeugen des Ersatz-Videos): Bild für Zeitpunkt sec
    if (capture) {
        window.__h3d = {
            s, ao, renderer,
            renderAt(sec) {
                const t = (sec / CYCLE + 0.1) % 1;
                const elev = Math.sin(t * Math.PI * 2 - Math.PI * 0.25);
                state.day = smooth(-0.15, 0.35, elev);
                state.light = smooth(0.35, 0.75, 1 - state.day);
                state.shade = smooth(0.55, 0.85, elev);
                state.outdoor = smooth(0.45, 0.85, 1 - state.day);
                state.alarm = 0;
                state.sunAngle = t * Math.PI * 2;
                applyState(s, state, sec * 1000, renderer, true);
                s.grassUniforms.uTime.value = sec;
                const ang = 0.5 + Math.sin(sec / CYCLE * Math.PI * 2) * 0.5;
                const r = interactive ? 30 : 32;
                camera.position.set(target.x + Math.sin(ang) * r, 12.5, target.z + Math.cos(ang) * r);
                camera.lookAt(target);
                composer.render();
                return renderer.domElement.toDataURL("image/jpeg", 0.92);
            }
        };
        return;
    }

    requestAnimationFrame(frame);
}

export function mountAll() {
    // erst starten, wenn der 3D-Bereich in die Nähe des Bildschirms kommt (bis dahin zeigt das Vorschaubild dasselbe)
    const io = new IntersectionObserver(entries => entries.forEach(e => {
        if (e.isIntersecting) { io.unobserve(e.target); mount(e.target); }
    }), { rootMargin: "400px 0px" });
    document.querySelectorAll(".h3d").forEach(el => {
        if (/h3d-capture/.test(location.search)) mount(el); else io.observe(el);
    });
}
