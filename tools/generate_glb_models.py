#!/usr/bin/env python3
"""Generate real .glb (binary glTF) model files for Kart Chaos.

The in-browser game renders the same procedural models with WebGL for speed.
These GLB exports let a buyer open/inspect/reuse the models in Blender,
Unity, Godot or Three.js. Vertex colours are baked in; no textures needed.
"""
import json
import math
import struct
from pathlib import Path

TAU = math.tau


def hex_rgb(h):
    n = int(h[1:], 16)
    return ((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255)


class Mesh:
    def __init__(self):
        self.pos, self.nor, self.col, self.idx = [], [], [], []

    def tri(self, a, b, c, color):
        ux, uy, uz = b[0]-a[0], b[1]-a[1], b[2]-a[2]
        vx, vy, vz = c[0]-a[0], c[1]-a[1], c[2]-a[2]
        nx, ny, nz = uy*vz-uz*vy, uz*vx-ux*vz, ux*vy-uy*vx
        l = math.hypot(nx, ny, nz) or 1
        base = len(self.pos) // 3
        for p in (a, b, c):
            self.pos += list(p)
            self.nor += [nx/l, ny/l, nz/l]
            self.col += list(hex_rgb(color))
        self.idx += [base, base+1, base+2]

    def quad(self, a, b, c, d, color):
        self.tri(a, b, c, color); self.tri(a, c, d, color)


def xform(p, center, yaw=0, pitch=0, bank=0, scale=(1, 1, 1)):
    x, y, z = p[0]*scale[0], p[1]*scale[1], p[2]*scale[2]
    if pitch:
        c, s = math.cos(pitch), math.sin(pitch)
        y, z = y*c - z*s, y*s + z*c
    if bank:
        c, s = math.cos(bank), math.sin(bank)
        x, y = x*c - y*s, x*s + y*c
    c, s = math.cos(yaw), math.sin(yaw)
    return (center[0] + x*c + z*s, center[1] + y, center[2] - x*s + z*c)


def box(m, center, size, color, **kw):
    sx, sy, sz = size[0]/2, size[1]/2, size[2]/2
    c = [xform(p, center, **kw) for p in
         [(-sx,-sy,-sz),(sx,-sy,-sz),(sx,sy,-sz),(-sx,sy,-sz),
          (-sx,-sy,sz),(sx,-sy,sz),(sx,sy,sz),(-sx,sy,sz)]]
    m.quad(c[4],c[5],c[6],c[7],color); m.quad(c[1],c[0],c[3],c[2],color)
    m.quad(c[0],c[4],c[7],c[3],color); m.quad(c[5],c[1],c[2],c[6],color)
    m.quad(c[7],c[6],c[2],c[3],color); m.quad(c[0],c[1],c[5],c[4],color)


def octa(m, center, size, color, **kw):
    t = xform((0, size[1], 0), center, **kw)
    b = xform((0, -size[1], 0), center, **kw)
    e = [xform(p, center, **kw) for p in
         [(size[0],0,0),(0,0,size[2]),(-size[0],0,0),(0,0,-size[2])]]
    for i in range(4):
        m.tri(t, e[i], e[(i+1) % 4], color)
        m.tri(b, e[(i+1) % 4], e[i], color)


def cone(m, center, radius, height, color, seg=10, **kw):
    apex = xform((0, height/2, 0), center, **kw)
    base = xform((0, -height/2, 0), center, **kw)
    ring = [xform((math.cos(i/seg*TAU)*radius, -height/2,
                   math.sin(i/seg*TAU)*radius), center, **kw) for i in range(seg)]
    for i in range(seg):
        m.tri(apex, ring[i], ring[(i+1) % seg], color)
        m.tri(base, ring[(i+1) % seg], ring[i], color)


def cylinder(m, center, radius, height, color, seg=12, **kw):
    top, bot = [], []
    for i in range(seg):
        a = i/seg*TAU
        top.append(xform((math.cos(a)*radius, height/2, math.sin(a)*radius), center, **kw))
        bot.append(xform((math.cos(a)*radius, -height/2, math.sin(a)*radius), center, **kw))
    tc = xform((0, height/2, 0), center, **kw)
    bc = xform((0, -height/2, 0), center, **kw)
    for i in range(seg):
        j = (i+1) % seg
        m.quad(bot[i], bot[j], top[j], top[i], color)
        m.tri(tc, top[j], top[i], color)
        m.tri(bc, bot[i], bot[j], color)


def poly(m, points, faces, color, center=(0, 0, 0), **kw):
    pts = [xform(p, center, **kw) for p in points]
    for f in faces:
        if len(f) == 3:
            m.tri(pts[f[0]], pts[f[1]], pts[f[2]], color)
        else:
            m.quad(pts[f[0]], pts[f[1]], pts[f[2]], pts[f[3]], color)


def kart():
    m = Mesh()
    box(m,(0,0.55,0),(1.8,0.62,2.9),"#ff5d8f")
    box(m,(0,0.73,-1.25),(1.55,0.42,0.7),"#ff5d8f")
    box(m,(0,1.17,1.32),(1.9,0.14,0.55),"#111827")
    box(m,(0,0.89,-0.2),(0.55,0.1,2.5),"#ffffff")
    for sx in (-1,1):
        for sz in (-1,1):
            cylinder(m,(sx*0.98,0.44,sz*1.02),0.44,0.42,"#111827",seg=14,bank=math.pi/2)
            cylinder(m,(sx*0.98,0.44,sz*1.02),0.24,0.46,"#ff8fab",seg=12,bank=math.pi/2)
        octa(m,(sx*0.58,0.67,-1.52),(0.22,0.22,0.14),"#fff7cc")
    octa(m,(0,1.6,0.35),(0.52,0.52,0.52),"#ffe0bd")
    box(m,(0,1.17,0.35),(0.85,0.55,0.6),"#ff8fab")
    for side in (-1,1):
        cone(m,(side*0.34,2.07,0.35),0.2,0.45,"#ff8fab",seg=6)
    return m

def teacup_kart():
    m = Mesh()
    cylinder(m,(0,0.8,0),1.05,0.85,"#ffffff",seg=16)
    cylinder(m,(0,1.22,0),0.92,0.12,"#8a5a2b",seg=16)
    box(m,(1.15,0.9,0),(0.35,0.55,0.18),"#ffffff")
    for sx in (-1,1):
        for sz in (-1,1):
            cylinder(m,(sx*0.85,0.4,sz*0.85),0.4,0.4,"#111827",seg=12,bank=math.pi/2)
    octa(m,(0,1.75,0),(0.5,0.5,0.5),"#ffe0bd")
    return m

def item_box():
    m = Mesh()
    box(m,(0,0,0),(1.35,1.35,1.35),"#ff8fab",yaw=0.6,bank=0.35)
    box(m,(0,0,0),(1.5,0.34,1.5),"#ffffff",yaw=0.6)
    octa(m,(0,0,0),(0.42,0.42,0.42),"#fee440")
    return m

def banana():
    m = Mesh()
    cone(m,(0,0.4,0),0.42,1.25,"#fee440",seg=10,pitch=1.15)
    cone(m,(0.35,0.55,0.2),0.3,1.0,"#f9c74f",seg=10,pitch=1.4)
    return m

def missile():
    m = Mesh()
    cone(m,(0,0,0),0.42,1.9,"#ffffff",seg=12,pitch=-math.pi/2)
    octa(m,(0,0,-1.0),(0.34,0.34,0.34),"#ff5d47")
    for i in range(4):
        box(m,(math.cos(i*math.pi/2)*0.55,math.sin(i*math.pi/2)*0.55,0.75),(0.14,0.55,0.55),"#ff8fab")
    return m

def coin():
    m = Mesh()
    cylinder(m,(0,0,0),0.52,0.14,"#ffc93c",seg=20,pitch=math.pi/2)
    octa(m,(0,0,0),(0.2,0.2,0.2),"#fff7cc")
    return m

def ramp():
    m = Mesh()
    box(m,(0,0.75,0),(6.4,0.4,7.5),"#f72585",pitch=-0.34)
    box(m,(0,0.95,-0.4),(5.2,0.24,6.4),"#ffffff",pitch=-0.34)
    for side in (-1,1):
        box(m,(side*3.1,0.5,0),(0.45,1.5,7),"#ffc93c",pitch=-0.34)
    return m

def mushroom():
    m = Mesh()
    cylinder(m,(0,0.75,0),0.72,1.5,"#ffffff",seg=14)
    cone(m,(0,2.05,0),1.85,1.35,"#ff5d47",seg=16)
    for i in range(5):
        octa(m,(math.cos(i*1.7)*0.95,2.25,math.sin(i*1.7)*0.95),(0.26,0.16,0.26),"#ffffff")
    return m

MODELS = {
    "kart": kart, "teacup_kart": teacup_kart, "item_box": item_box,
    "banana": banana, "missile": missile, "coin": coin,
    "ramp": ramp, "mushroom": mushroom,
}

def write_glb(mesh, name, out_path):
    pos = struct.pack("<%df" % len(mesh.pos), *mesh.pos)
    nor = struct.pack("<%df" % len(mesh.nor), *mesh.nor)
    col = struct.pack("<%df" % len(mesh.col), *mesh.col)
    idx = struct.pack("<%dI" % len(mesh.idx), *mesh.idx)
    blobs, views, offset = [], [], 0
    for blob in (pos, nor, col, idx):
        pad = (4 - len(blob) % 4) % 4
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(blob)})
        blobs.append(blob + b"\x00" * pad)
        offset += len(blob) + pad
    binary = b"".join(blobs)
    xs, ys, zs = mesh.pos[0::3], mesh.pos[1::3], mesh.pos[2::3]
    gltf = {
        "asset": {"version": "2.0", "generator": "Kart Chaos procedural model generator"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": name}],
        "meshes": [{"name": name, "primitives": [{
            "attributes": {"POSITION": 0, "NORMAL": 1, "COLOR_0": 2},
            "indices": 3, "material": 0, "mode": 4}]}],
        "materials": [{"name": "vertex-colours", "pbrMetallicRoughness": {
            "baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.15, "roughnessFactor": 0.55}}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(xs), "type": "VEC3",
             "min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]},
            {"bufferView": 1, "componentType": 5126, "count": len(xs), "type": "VEC3"},
            {"bufferView": 2, "componentType": 5126, "count": len(xs), "type": "VEC3"},
            {"bufferView": 3, "componentType": 5125, "count": len(mesh.idx), "type": "SCALAR"},
        ],
        "bufferViews": views,
        "buffers": [{"byteLength": len(binary)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack("<II", len(binary), 0x004E4942)); f.write(binary)
    return len(mesh.idx) // 3


if __name__ == "__main__":
    out_dir = Path(__file__).resolve().parent.parent / "models"
    out_dir.mkdir(exist_ok=True)
    manifest = {}
    for name, builder in MODELS.items():
        tris = write_glb(builder(), name, out_dir / f"{name}.glb")
        manifest[name] = {"file": f"{name}.glb", "triangles": tris}
        print(f"{name}.glb — {tris} triangles")
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"Wrote {len(manifest)} GLB models to {out_dir}")
