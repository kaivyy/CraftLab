#!/usr/bin/env python3
"""Convert the FlightGear F-22A Raptor AC3D model (GPL-2.0, FGMEMBERS/F-22)
into a multi-part binary glTF used by the CRAFTLAB Design Studio.

Output axes follow CRAFTLAB: X longitudinal (nose -X, tail +X), Y up,
Z lateral (port -Z, starboard +Z). Each assembly group becomes its own node
with geometry centered on its pivot so it can be animated in place.
"""
import json
import math
import os
import re
import struct
import sys
import urllib.request

SRC_URL = "https://raw.githubusercontent.com/FGMEMBERS/F-22/master/Models/F-22.ac"
RAW_PATH = "/tmp/f22-raw/F-22.ac"
OUT_PATH = os.path.join(os.path.dirname(__file__), "..", "public", "models", "f22-raptor.glb")
TARGET_LENGTH_M = 1.96
CREASE_DEG = 35.0

MATERIALS = {
    "airframe": {"color": (0x5A, 0x64, 0x70), "metal": 0.45, "rough": 0.55},
    "trim": {"color": (0x3A, 0x42, 0x4D), "metal": 0.35, "rough": 0.6},
    "titanium": {"color": (0x88, 0x92, 0x9E), "metal": 0.85, "rough": 0.35},
    "glass": {"color": (0xC4, 0x9B, 0x3B), "metal": 0.6, "rough": 0.1, "alpha": 0.55},
    "rubber": {"color": (0x1E, 0x22, 0x28), "metal": 0.1, "rough": 0.85},
    "cockpit": {"color": (0x22, 0x26, 0x2C), "metal": 0.2, "rough": 0.7},
}

# Order matters: first matching rule wins.
RULES = [
    ("turbine_front_left", "titanium", [r"^Left_Front_Turbina"]),
    ("turbine_front_right", "titanium", [r"^Right_Front_Turbina"]),
    ("turbine_rear_left", "titanium", [r"^Left_Back_Turbina"]),
    ("turbine_rear_right", "titanium", [r"^Right_Back_Turbina"]),
    ("nozzle_left", "titanium", [r"^left-(up|down)-vector$", r"^Left_Nozzle_Inner"]),
    ("nozzle_right", "titanium", [r"^right-(up|down)-vector$", r"^Right_Nozzle_Inner"]),
    ("canopy", "glass", [r"^canopy$"]),
    ("cockpit", "cockpit", [r"^cabin$", r"^Pilot_", r"^Right_Display"]),
    ("wing_left", "airframe", [r"^Left_Wing"]),
    ("wing_right", "airframe", [r"^Right_Wing"]),
    ("slat_left", "trim", [r"^left-slat"]),
    ("slat_right", "trim", [r"^right-slat"]),
    ("flap_left", "trim", [r"^left-flap"]),
    ("flap_right", "trim", [r"^right-flap"]),
    ("aileron_left", "trim", [r"^left-aileron"]),
    ("aileron_right", "trim", [r"^right-aileron"]),
    ("hstab_left", "airframe", [r"^left-elevator"]),
    ("hstab_right", "airframe", [r"^right-elevator"]),
    ("vstab_left", "airframe", [r"^Left_Keel"]),
    ("vstab_right", "airframe", [r"^Right_Keel"]),
    ("rudder_left", "trim", [r"^left-rudder$"]),
    ("rudder_right", "trim", [r"^right-rudder$"]),
    ("intake_left", "trim", [r"^Left_Intake$"]),
    ("intake_right", "trim", [r"^Right_Intake$"]),
    ("gear_nose", "rubber", [r"^Nose_(Gear|Wheel)(?!_Bay)", r"^nosewheel$", r"nose.?gear.?door", r"^Left_Nose_Gear_Door", r"^Right_Nose_Gear_Door"]),
    ("gear_left", "rubber", [r"^Left_Main_Gear(?!_Bay)", r"^Left_MGear", r"^left-main-"]),
    ("gear_right", "rubber", [r"^Right_Main_Gear(?!_Bay)", r"^Right_MGear", r"^right-main-"]),
]


def classify(name):
    for group, mat, pats in RULES:
        if any(re.search(p, name) for p in pats):
            return group, mat
    return "fuselage", "airframe"


def parse_ac(text):
    lines = text.replace("\r\n", "\n").split("\n")
    objects = []
    i = 0
    cur = None
    while i < len(lines):
        s = lines[i].strip()
        if s.startswith("OBJECT "):
            cur = {"name": "", "verts": [], "faces": []}
            objects.append(cur)
        elif cur is not None and s.startswith("name "):
            cur["name"] = s.split('"')[1] if '"' in s else s.split()[1]
        elif cur is not None and s.startswith("numvert "):
            n = int(s.split()[1])
            for j in range(1, n + 1):
                p = lines[i + j].split()
                cur["verts"].append((float(p[0]), float(p[1]), float(p[2])))
            i += n
        elif cur is not None and s.startswith("numsurf "):
            nsurf = int(s.split()[1])
            i += 1
            for _ in range(nsurf):
                flags = 0
                refs = []
                while i < len(lines):
                    t = lines[i].strip()
                    if t.startswith("SURF "):
                        flags = int(t.split()[1], 16)
                    elif t.startswith("refs "):
                        nr = int(t.split()[1])
                        for k in range(1, nr + 1):
                            refs.append(int(lines[i + k].split()[0]))
                        i += nr + 1
                        break
                    i += 1
                if (flags & 0x0F) == 0 and len(refs) >= 3:
                    cur["faces"].append(refs)
            continue
        i += 1
    return objects


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def norm(v):
    l = math.sqrt(v[0] ** 2 + v[1] ** 2 + v[2] ** 2)
    return (v[0] / l, v[1] / l, v[2] / l) if l > 1e-12 else (0.0, 1.0, 0.0)


def build_group_mesh(tris):
    """tris: list of (p0,p1,p2) world positions. Returns positions, normals, indices
    with crease-aware vertex sharing."""
    cos_crease = math.cos(math.radians(CREASE_DEG))
    face_n = [norm(cross(sub(t[1], t[0]), sub(t[2], t[0]))) for t in tris]
    # map quantized position -> list of (face idx, corner)
    buckets = {}
    for fi, t in enumerate(tris):
        for c in range(3):
            p = t[c]
            key = (round(p[0], 5), round(p[1], 5), round(p[2], 5))
            buckets.setdefault(key, []).append(fi)
    positions, normals, indices = [], [], []
    vert_cache = {}
    for fi, t in enumerate(tris):
        for c in range(3):
            p = t[c]
            key = (round(p[0], 5), round(p[1], 5), round(p[2], 5))
            fn = face_n[fi]
            acc = [0.0, 0.0, 0.0]
            members = []
            for fj in buckets[key]:
                n2 = face_n[fj]
                if fn[0] * n2[0] + fn[1] * n2[1] + fn[2] * n2[2] >= cos_crease:
                    acc[0] += n2[0]; acc[1] += n2[1]; acc[2] += n2[2]
                    members.append(fj)
            vn = norm(acc)
            ck = (key, min(members))
            if ck not in vert_cache:
                vert_cache[ck] = len(positions)
                positions.append(p)
                normals.append(vn)
            indices.append(vert_cache[ck])
    return positions, normals, indices


def main():
    if not os.path.exists(RAW_PATH):
        os.makedirs(os.path.dirname(RAW_PATH), exist_ok=True)
        urllib.request.urlretrieve(SRC_URL, RAW_PATH)
    with open(RAW_PATH, "r", errors="ignore") as f:
        objects = parse_ac(f.read())

    allx = [v[0] for o in objects for v in o["verts"]]
    minx, maxx = min(allx), max(allx)
    scale = TARGET_LENGTH_M / (maxx - minx)
    cx = (minx + maxx) / 2
    fus = [v for o in objects if o["name"].startswith("Fuselage") for v in o["verts"]]
    cy = (min(v[1] for v in fus) + max(v[1] for v in fus)) / 2 if fus else 0.0

    def tx(v):
        return ((v[0] - cx) * scale, (v[1] - cy) * scale, -v[2] * scale)

    groups = {}
    for o in objects:
        if not o["faces"]:
            continue
        g, mat = classify(o["name"])
        entry = groups.setdefault(g, {"mat": mat, "tris": [], "sources": []})
        entry["sources"].append(o["name"])
        verts = [tx(v) for v in o["verts"]]
        for f in o["faces"]:
            for k in range(1, len(f) - 1):
                a, b, c = verts[f[0]], verts[f[k]], verts[f[k + 1]]
                # Z mirrored: reverse winding to keep outward normals
                entry["tris"].append((a, c, b))

    mat_names = list(MATERIALS.keys())
    gltf_mats = []
    for m in mat_names:
        d = MATERIALS[m]
        r, g, b = (c / 255.0 for c in d["color"])
        mm = {
            "name": m,
            "pbrMetallicRoughness": {
                "baseColorFactor": [r, g, b, d.get("alpha", 1.0)],
                "metallicFactor": d["metal"],
                "roughnessFactor": d["rough"],
            },
            "doubleSided": True,
        }
        if "alpha" in d:
            mm["alphaMode"] = "BLEND"
        gltf_mats.append(mm)

    bin_data = bytearray()
    buffer_views, accessors, meshes, nodes = [], [], [], []

    def add_view(data, target):
        while len(bin_data) % 4:
            bin_data.append(0)
        off = len(bin_data)
        bin_data.extend(data)
        buffer_views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(buffer_views) - 1

    order = [r[0] for r in RULES] + ["fuselage"]
    report = []
    for gname in sorted(groups, key=lambda n: order.index(n)):
        e = groups[gname]
        pos, nrm, idx = build_group_mesh(e["tris"])
        mn = [min(p[i] for p in pos) for i in range(3)]
        mx = [max(p[i] for p in pos) for i in range(3)]
        pivot = [(mn[i] + mx[i]) / 2 for i in range(3)]
        local = [(p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]) for p in pos]
        lmn = [min(p[i] for p in local) for i in range(3)]
        lmx = [max(p[i] for p in local) for i in range(3)]
        pv = add_view(b"".join(struct.pack("<3f", *p) for p in local), 34962)
        nv = add_view(b"".join(struct.pack("<3f", *n) for n in nrm), 34962)
        iv = add_view(struct.pack("<%dI" % len(idx), *idx), 34963)
        accessors.append({"bufferView": pv, "componentType": 5126, "count": len(local), "type": "VEC3", "min": lmn, "max": lmx})
        accessors.append({"bufferView": nv, "componentType": 5126, "count": len(nrm), "type": "VEC3"})
        accessors.append({"bufferView": iv, "componentType": 5125, "count": len(idx), "type": "SCALAR"})
        a0 = len(accessors) - 3
        meshes.append({"name": gname, "primitives": [{"attributes": {"POSITION": a0, "NORMAL": a0 + 1}, "indices": a0 + 2, "material": mat_names.index(e["mat"])}]})
        nodes.append({"name": gname, "mesh": len(meshes) - 1, "translation": pivot})
        report.append((gname, len(local), len(idx) // 3, [round(v, 3) for v in mn], [round(v, 3) for v in mx]))

    gltf = {
        "asset": {
            "version": "2.0",
            "generator": "CRAFTLAB build_f22_glb.py",
            "copyright": "FlightGear F-22A Raptor (FGMEMBERS/F-22), GPL-2.0",
            "extras": {"targetLengthM": TARGET_LENGTH_M, "scale": scale, "sourceLengthM": maxx - minx},
        },
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": gltf_mats,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_data)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    while len(js) % 4:
        js += b" "
    while len(bin_data) % 4:
        bin_data.append(0)
    total = 12 + 8 + len(js) + 8 + len(bin_data)
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(bin_data), 0x004E4942))
        f.write(bin_data)

    for r in report:
        print("%-20s verts=%6d tris=%6d min=%s max=%s" % r)
    print("groups:", len(report), "bytes:", total, "scale:", round(scale, 5))


if __name__ == "__main__":
    sys.exit(main())
