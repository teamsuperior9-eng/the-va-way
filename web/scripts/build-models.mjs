// Builds the site's 3D models as small, optimized GLB files in public/models/.
//   node scripts/build-models.mjs
// door.glb: the hero's arched front door. The site opens it by turning the node named "Door".
// Curved parts are shaped with three.js geometry (extrusions, cylinders) and written as plain glTF meshes.

import { mkdirSync } from "node:fs";
import { Document, NodeIO } from "@gltf-transform/core";
import { dedup, prune, quantize, weld } from "@gltf-transform/functions";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import * as THREE from "three";

function material(doc, name, hex, { rough = 0.85, metal = 0, emissive, alpha } = {}) {
  const c = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
  const m = doc.createMaterial(name).setBaseColorFactor([...c(hex), alpha ?? 1]).setRoughnessFactor(rough).setMetallicFactor(metal);
  if (emissive) m.setEmissiveFactor(c(emissive));
  if (alpha !== undefined && alpha < 1) m.setAlphaMode("BLEND");
  return m;
}

async function write(doc, file) {
  await doc.transform(dedup(), prune({ keepLeaves: true }), quantize());
  mkdirSync("public/models", { recursive: true });
  await new NodeIO().registerExtensions(ALL_EXTENSIONS).write(`public/models/${file}`, doc);
  console.log("wrote", file);
}

// ---------- shared helpers for curved parts ----------
// A three.js BufferGeometry as a glTF primitive.
function geoPrim(doc, buffer, geo, mat) {
  const g = geo; // three.js geometries already carry normals
  const pos = g.getAttribute("position").array;
  const nor = g.getAttribute("normal").array;
  const p = doc
    .createPrimitive()
    .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(new Float32Array(pos)).setBuffer(buffer))
    .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(new Float32Array(nor)).setBuffer(buffer))
    .setMaterial(mat);
  if (g.index) {
    const n = pos.length / 3;
    const Arr = n > 65535 ? Uint32Array : Uint16Array;
    p.setIndices(doc.createAccessor().setType("SCALAR").setArray(new Arr(g.index.array)).setBuffer(buffer));
  }
  return p;
}

// An arch: a rectangle with a half circle on top (the Fortwell doorway).
function archPath(path, w, rectH, y0 = 0) {
  const r = w / 2;
  path.moveTo(-r, y0);
  path.lineTo(r, y0);
  path.lineTo(r, y0 + rectH);
  path.absarc(0, y0 + rectH, r, 0, Math.PI, false);
  path.lineTo(-r, y0);
  return path;
}

function extrude(shape, depth, bevel, curveSegments = 16) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ---------- door.glb ----------
// The hero's front door: an arched, painted door with raised panels, a glowing fanlight and brass hardware.
// The leaf is 4 wide and 5 tall (the arch window's 4:5 shape) and its origin is the hinge (bottom left),
// so the site opens it by turning the "Door" node about y.
async function door() {
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene("Doorway");
  const M = {
    paint: material(doc, "DoorPaint", 0x163a2a, { rough: 0.5 }),
    trim: material(doc, "PanelTrim", 0x1d4634, { rough: 0.45 }),
    glass: material(doc, "Fanlight", 0xe2a23a, { rough: 0.15, emissive: 0x9a5c12 }),
    brass: material(doc, "Brass", 0xc8932f, { rough: 0.35, metal: 0.75 }),
  };
  const node = (name, geo, mat, parent) => {
    const n = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(geoPrim(doc, buffer, geo, mat)));
    parent.addChild(n);
    return n;
  };
  const leaf = doc.createNode("Door");
  scene.addChild(leaf);

  const slab = archPath(new THREE.Shape(), 4, 3);
  const slabGeo = extrude(slab, 0.16, 0.02, 32);
  slabGeo.translate(2, 0, 0);
  node("Leaf", slabGeo, M.paint, leaf);

  // raised panels on the front face
  const panel = (name, x0, y0, w, h) => {
    const sh = new THREE.Shape();
    sh.moveTo(x0, y0);
    sh.lineTo(x0 + w, y0);
    sh.lineTo(x0 + w, y0 + h);
    sh.lineTo(x0, y0 + h);
    sh.lineTo(x0, y0);
    const g = extrude(sh, 0.04, 0.03, 4);
    g.translate(0, 0, 0.11);
    node(name, g, M.trim, leaf);
  };
  panel("Panel_LL", 0.45, 0.62, 1.35, 1.2);
  panel("Panel_LR", 2.2, 0.62, 1.35, 1.2);
  panel("Panel_UL", 0.45, 2.1, 1.35, 1.0);
  panel("Panel_UR", 2.2, 2.1, 1.35, 1.0);

  // the fanlight: a half-round window lit from inside, with radiating bars
  const fan = new THREE.Shape();
  fan.moveTo(0.75, 3.35);
  fan.lineTo(3.25, 3.35);
  fan.absarc(2, 3.35, 1.25, 0, Math.PI, false);
  const fanGeo = extrude(fan, 0.02, 0, 32);
  fanGeo.translate(0, 0, 0.1);
  node("Fanlight", fanGeo, M.glass, leaf);
  for (let i = 1; i < 4; i++) {
    const a = (Math.PI * i) / 4;
    const bar = new THREE.BoxGeometry(1.25, 0.05, 0.05);
    bar.translate(0.625, 0, 0);
    bar.rotateZ(a);
    bar.translate(2, 3.35, 0.13);
    node(`FanBar_${i}`, bar, M.paint, leaf);
  }
  const sill = new THREE.BoxGeometry(2.7, 0.09, 0.08);
  sill.translate(2, 3.33, 0.13);
  node("FanSill", sill, M.paint, leaf);

  // brass: knob with its rose, a kick plate and a mail slot
  const rose = new THREE.CylinderGeometry(0.16, 0.16, 0.04, 32);
  rose.rotateX(Math.PI / 2);
  rose.translate(3.55, 2.0, 0.11);
  node("KnobRose", rose, M.brass, leaf);
  const knob = new THREE.SphereGeometry(0.15, 32, 16);
  knob.translate(3.55, 2.0, 0.27);
  node("Knob", knob, M.brass, leaf);
  const kick = new THREE.BoxGeometry(3.5, 0.34, 0.03);
  kick.translate(2, 0.25, 0.1);
  node("KickPlate", kick, M.brass, leaf);
  const slot = new THREE.BoxGeometry(1.0, 0.16, 0.04);
  slot.translate(2, 1.95, 0.12);
  node("MailSlot", slot, M.brass, leaf);

  await doc.transform(weld());
  await write(doc, "door.glb");
}

await door();
