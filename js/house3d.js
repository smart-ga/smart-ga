/* =========================================
   SMART GA – Realistisches 3D-Smart-Home (three.js, lokal gehostet)
   -----------------------------------------
   Modernes Haus mit Flachdach, Glasfronten, Holzfassade, PV-Anlage,
   Garage mit Wallbox, Pool und Bäumen. Ein Tag-Nacht-Zyklus zeigt
   die Automatik: mittags fahren die Raffstores herunter, abends
   schaltet sich das Licht ein und der Pool leuchtet.
========================================= */

import * as THREE from "../vendor/three/three.module.min.js";
import { RoomEnvironment } from "../vendor/three/RoomEnvironment.js";

const CYCLE = 24; // Sekunden für einen ganzen Tag

/* ---------- Hilfen ---------- */

function canvasTexture(w, h, draw, repeatX = 1, repeatY = 1) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    return tex;
}

const woodTex = () => canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#8a5a35"; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) {
        const l = 40 + Math.random() * 25;
        g.fillStyle = `hsl(26, 45%, ${l}%)`;
        g.fillRect(x, 0, 14, h);
        g.fillStyle = "rgba(0,0,0,.35)";
        g.fillRect(x + 14, 0, 2, h);
        for (let i = 0; i < 6; i++) {
            g.fillStyle = "rgba(60,30,10,.12)";
            g.fillRect(x + Math.random() * 12, Math.random() * h, 1, 30 + Math.random() * 60);
        }
    }
}, 3, 1);

const pvTex = () => canvasTexture(256, 160, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#1b3f78"); grad.addColorStop(1, "#0d2344");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(170,205,255,.55)"; g.lineWidth = 2;
    for (let x = 0; x <= w; x += w / 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y <= h; y += h / 10) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.strokeStyle = "#c9d3de"; g.lineWidth = 6; g.strokeRect(0, 0, w, h);
});

const garageTex = () => canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = "#3a4048"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
        g.fillStyle = "#2b3036"; g.fillRect(0, y + 14, w, 2);
        g.fillStyle = "rgba(255,255,255,.05)"; g.fillRect(0, y, w, 2);
    }
});

const pavingTex = () => canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#b8b3aa"; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 128) {
        g.fillStyle = `hsl(36, 6%, ${64 + Math.random() * 8}%)`;
        g.fillRect(x + 2, y + 2, 124, 60);
    }
}, 2, 2);

const grassTex = () => canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = "#3d5a33"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) {
        g.fillStyle = `hsl(${88 + Math.random() * 20}, 28%, ${22 + Math.random() * 14}%)`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
}, 6, 6);

function box(w, h, d, mat, x = 0, y = 0, z = 0, parent) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    if (parent) parent.add(m);
    return m;
}

/* ---------- Szene ---------- */

function buildScene() {

    const scene = new THREE.Scene();
    const house = new THREE.Group();
    scene.add(house);

    const M = {
        plaster: new THREE.MeshStandardMaterial({ color: 0xeeece7, roughness: 0.9 }),
        slab:    new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.6, metalness: 0.2 }),
        frame:   new THREE.MeshStandardMaterial({ color: 0x23272d, roughness: 0.4, metalness: 0.6 }),
        wood:    new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.8 }),
        garage:  new THREE.MeshStandardMaterial({ map: garageTex(), roughness: 0.5, metalness: 0.4 }),
        pv:      new THREE.MeshStandardMaterial({ map: pvTex(), roughness: 0.25, metalness: 0.6 }),
        paving:  new THREE.MeshStandardMaterial({ map: pavingTex(), roughness: 0.95 }),
        grass:   new THREE.MeshStandardMaterial({ map: grassTex(), roughness: 1 }),
        deck:    new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.85, color: 0xb08a68 }),
        blind:   new THREE.MeshStandardMaterial({ color: 0x5b636d, roughness: 0.5, metalness: 0.5 }),
        trunk:   new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 }),
        leaf:    new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.9, flatShading: true }),
        leaf2:   new THREE.MeshStandardMaterial({ color: 0x2f6531, roughness: 0.9, flatShading: true }),
        coping:  new THREE.MeshStandardMaterial({ color: 0xdedad2, roughness: 0.8 }),
        water:   new THREE.MeshStandardMaterial({ color: 0x1aa6c9, roughness: 0.05, metalness: 0.1, emissive: 0x0aa9d6, emissiveIntensity: 0 }),
        led:     new THREE.MeshStandardMaterial({ color: 0x69c32d, emissive: 0x69c32d, emissiveIntensity: 2 })
    };

    /* Grundstück: Rand weich ausblenden */
    const fade = document.createElement("canvas");
    fade.width = fade.height = 256;
    const fg = fade.getContext("2d");
    const rg = fg.createRadialGradient(128, 128, 60, 128, 128, 128);
    rg.addColorStop(0, "#fff"); rg.addColorStop(0.5, "#fff"); rg.addColorStop(1, "#000");
    fg.fillStyle = rg; fg.fillRect(0, 0, 256, 256);
    M.grass.alphaMap = new THREE.CanvasTexture(fade);
    M.grass.transparent = true;
    M.grass.depthWrite = false;

    const ground = new THREE.Mesh(new THREE.CircleGeometry(19, 64), M.grass);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const drive = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 9), M.paving);
    drive.rotation.x = -Math.PI / 2;
    drive.position.set(6.3, 0.01, 6.5);
    drive.receiveShadow = true;
    scene.add(drive);

    /* Erdgeschoss: weißer Kubus */
    box(9, 3, 6.5, M.plaster, -0.5, 1.5, 0, house);
    box(9.6, 0.35, 7.1, M.slab, -0.5, 3.17, 0, house);           // Deckenplatte

    /* Obergeschoss: auskragender Holzkubus */
    const upper = box(6.4, 2.8, 6.2, M.wood, -1.8, 4.75, 0.6, house);
    box(7.0, 0.3, 6.8, M.slab, -1.8, 6.3, 0.6, house);            // Flachdach

    /* Garage mit Wallbox */
    box(4.2, 2.7, 6, M.plaster, 6.3, 1.35, -0.25, house);
    box(4.6, 0.3, 6.4, M.slab, 6.3, 2.85, -0.25, house);
    box(3.4, 2.2, 0.08, M.garage, 6.3, 1.15, 2.78, house);
    box(0.32, 0.5, 0.15, M.frame, 4.45, 1.25, 2.8, house);        // Wallbox
    box(0.06, 0.12, 0.02, M.led, 4.45, 1.38, 2.88, house);

    /* Fenster (leuchten abends; Schwelle versetzt → „Automatik") */
    const windows = [];
    function windowPane(w, h, x, y, z, rotY = 0, threshold = 0.5) {
        const g = new THREE.Group();
        const glass = new THREE.MeshStandardMaterial({
            color: 0x1d2a38, roughness: 0.05, metalness: 0.9,
            emissive: 0xffc98a, emissiveIntensity: 0
        });
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass);
        pane.position.z = 0.02;
        g.add(pane);
        // Rahmen
        box(w + 0.12, 0.08, 0.1, M.frame, 0, h / 2, 0, g);
        box(w + 0.12, 0.08, 0.1, M.frame, 0, -h / 2, 0, g);
        box(0.08, h, 0.1, M.frame, -w / 2, 0, 0, g);
        box(0.08, h, 0.1, M.frame, w / 2, 0, 0, g);
        if (w > 2) box(0.05, h, 0.08, M.frame, 0, 0, 0, g);
        g.position.set(x, y, z);
        g.rotation.y = rotY;
        house.add(g);
        windows.push({ mat: glass, threshold });
        return g;
    }

    // Erdgeschoss Front: große Glasfront + Eingang
    windowPane(4.2, 2.3, -2.4, 1.35, 3.26, 0, 0.42);
    windowPane(1.4, 2.3, 1.6, 1.35, 3.26, 0, 0.55);
    box(1.1, 2.3, 0.06, M.frame, 3.25, 1.2, 3.27, house);           // Haustür
    // Seite links
    windowPane(2.4, 1.6, -5.01, 1.6, -0.5, -Math.PI / 2, 0.6);

    // Obergeschoss Front + Raffstores
    const blinds = [];
    function upperWindow(w, x, threshold) {
        windowPane(w, 1.9, x, 4.7, 3.71, 0, threshold);
        const b = box(w + 0.1, 1.95, 0.05, M.blind, x, 4.7, 3.82, house);
        b.scale.y = 0.02;
        b.position.y = 5.65;
        blinds.push({ mesh: b, top: 5.67, h: 1.95 });
    }
    upperWindow(2.6, -3.3, 0.48);
    upperWindow(2.6, -0.4, 0.62);
    windowPane(2.2, 1.6, 1.42, 4.8, 0.2, Math.PI / 2, 0.7);         // OG rechts

    /* PV-Anlage auf dem Flachdach */
    const pvGroup = new THREE.Group();
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
        const p = box(1.35, 0.05, 0.95, M.pv, c * 1.45 - 2.2, 0, r * 1.3 - 1.4, pvGroup);
        p.rotation.x = -0.22;
        box(0.06, 0.35, 0.06, M.frame, c * 1.45 - 2.2, -0.15, r * 1.3 - 1.0, pvGroup);
    }
    pvGroup.position.set(-1.8, 6.65, 0.5);
    house.add(pvGroup);

    /* Terrasse + Pool */
    const deck = box(7.5, 0.15, 3.2, M.deck, -2.2, 0.08, 5.1);
    scene.add(deck);
    const coping = box(5.2, 0.18, 2.9, M.coping, -9.2, 0.09, 4.2);
    scene.add(coping);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.3), M.water);
    water.rotation.x = -Math.PI / 2;
    water.position.set(-9.2, 0.19, 4.2);
    scene.add(water);
    const poolLight = new THREE.PointLight(0x2fd5ff, 0, 7, 2);
    poolLight.position.set(-9.2, 0.6, 4.2);
    scene.add(poolLight);

    /* Bäume */
    function tree(x, z, s = 1) {
        const t = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 2 * s, 8), M.trunk);
        trunk.position.y = s;
        trunk.castShadow = true;
        t.add(trunk);
        [[0, 2.6, 0, 1.3], [0.5, 2.2, 0.3, 0.9], [-0.45, 2.3, -0.2, 0.95]].forEach(([dx, dy, dz, r], i) => {
            const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), i ? M.leaf2 : M.leaf);
            crown.position.set(dx * s, dy * s, dz * s);
            crown.castShadow = true;
            t.add(crown);
        });
        t.position.set(x, 0, z);
        scene.add(t);
    }
    tree(-11, -3, 1.3); tree(10.5, -4, 1.1); tree(-6.5, -6, 1.0); tree(11, 5.5, 0.8);

    /* Licht */
    const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x3a4a30, 0.8);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 60;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun, sun.target);

    // Warmes Innenlicht, das abends nach außen strahlt
    const inside = new THREE.PointLight(0xffc27a, 0, 14, 2);
    inside.position.set(-1, 2, 4.5);
    scene.add(inside);

    return { scene, sun, hemi, windows, blinds, water: M.water, poolLight, inside, led: M.led };
}

/* ---------- Tageszeit ---------- */

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const cDay = new THREE.Color(0xfff6e8), cDusk = new THREE.Color(0xff9a5a), cNight = new THREE.Color(0x6f87c9);
const tmpColor = new THREE.Color();

function applyTime(s, t) {
    // t: 0..1 (0 = Morgen, 0.35 = Mittag, 0.62 = Abend, 0.8 = Nacht)
    const elev = Math.sin(t * Math.PI * 2 - Math.PI * 0.25);              // Sonnenhöhe -1..1
    const day = smooth(-0.15, 0.35, elev);                                  // 0 Nacht .. 1 Tag
    const az = t * Math.PI * 2;

    s.sun.position.set(Math.cos(az) * 18, Math.max(2, 4 + elev * 16), Math.sin(az) * 10 + 10);
    s.sun.intensity = lerp(0.15, 2.6, day);
    tmpColor.copy(cNight).lerp(cDusk, smooth(-0.2, 0.15, elev)).lerp(cDay, smooth(0.15, 0.55, elev));
    s.sun.color.copy(tmpColor);

    s.hemi.intensity = lerp(0.25, 0.9, day);
    s.hemi.color.set(day > 0.5 ? 0xcfe6ff : 0x8fa4d8);

    const night = 1 - day;

    // Fenster schalten nacheinander ein (Präsenz-/Dämmerungsautomatik)
    s.windows.forEach(w => {
        const on = smooth(w.threshold - 0.08, w.threshold + 0.08, night);
        w.mat.emissiveIntensity = on * 1.6;
        w.mat.color.setHex(on > 0.5 ? 0x3a2f22 : 0x1d2a38);
    });

    s.inside.intensity = night * 18;
    s.water.emissiveIntensity = smooth(0.4, 0.8, night) * 1.4;
    s.poolLight.intensity = smooth(0.4, 0.8, night) * 12;

    // Raffstores: um die Mittagszeit herunter (Sonnenschutz)
    const shade = smooth(0.55, 0.85, elev);
    s.blinds.forEach(b => {
        const k = Math.max(0.02, shade);
        b.mesh.scale.y = k;
        b.mesh.position.y = b.top - (b.h * k) / 2;
    });

    s.led.emissiveIntensity = 1.2 + Math.sin(performance.now() / 300) * 0.8;
}

/* ---------- Mount ---------- */

const mounted = new WeakSet();

export function mount(container) {

    if (!container || mounted.has(container)) return;
    mounted.add(container);

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch (e) {
        return; // kein WebGL → CSS-Haus bleibt sichtbar
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.className = "h3d-canvas";
    container.prepend(canvas);

    const s = buildScene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    s.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    s.scene.environmentIntensity = 0.35;

    const camera = new THREE.PerspectiveCamera(32, 1, 0.5, 150);
    const target = new THREE.Vector3(-0.8, 2.4, 1.2);

    function resize() {
        const w = container.clientWidth, h = container.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
    }
    resize();
    new ResizeObserver(resize).observe(container);

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let visible = true;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.05 }).observe(container);

    const start = performance.now();

    function frame(now) {
        if (!container.isConnected) { renderer.dispose(); return; }
        requestAnimationFrame(frame);
        if (!visible) return;

        // Tag-Nacht-Zyklus läuft immer; bei „Bewegung reduzieren" etwas langsamer
        const sec = ((now - start) / 1000) * (reduce ? 0.6 : 1);
        const t = (sec / CYCLE + 0.12) % 1;
        applyTime(s, t);

        const ang = 0.55 + Math.sin(sec * 0.12) * (reduce ? 0.2 : 0.55);  // Kamera schwenkt sanft
        const r = camera.aspect < 1 ? 42 : 31;
        camera.position.set(target.x + Math.sin(ang) * r, 13, target.z + Math.cos(ang) * r);
        camera.lookAt(target);

        renderer.render(s.scene, camera);
    }

    container.classList.add("webgl-ready");
    requestAnimationFrame(frame);
}

export function mountAll() {
    document.querySelectorAll(".h3d").forEach(mount);
}
