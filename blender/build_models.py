"""
Builds Gatecrasher's low-poly models in Blender and exports them to public/models/.

    npm run models
    # or: /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
    #       --python blender/build_models.py -- [--only pip,bat] [--sheet out.png]

Every model is built from code (bmesh primitives placed with transforms, plus a
seeded rock/fur displacement), so the files are reproducible and easy to tweak.

Conventions (see src/client/render/models.ts):
- Blender is Z-up with the model's front facing +Y. The glTF exporter turns that
  into Y-up facing -Z, the direction the game's units walk.
- Units, champions and pickups: one mesh, light grey, no textures and no normals
  (the game merges the shape, recomputes flat normals, scales it to one unit tall
  and tints it per instance by team colour). Exported indexed so they stay tiny.
- tower and cannon are whole scenes with their own Neon Arcade materials
  (emission through the Principled BSDF). The tower's front faces -Y (toward the
  player); the cannon's barrel points +Y (up the lane).
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(ROOT, 'public', 'models')

UNIT_MODELS = ['pip', 'ninja', 'bat', 'knight', 'bear', 'brute', 'gus', 'zaplynx', 'frostmane', 'echo', 'coin', 'brick']
SCENE_MODELS = ['tower', 'cannon']
BUDGET = {
    'pip': 300, 'ninja': 300, 'bat': 300, 'knight': 300, 'bear': 300, 'brute': 300,
    'gus': 1500, 'zaplynx': 1500, 'frostmane': 1500, 'echo': 1500,
    'coin': 100, 'brick': 100, 'tower': 4000, 'cannon': 1500,
}


# ---------------------------------------------------------------- helpers


def mat(loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """Location, rotation in degrees (XYZ Euler), scale."""
    r = Euler([math.radians(a) for a in rot], 'XYZ')
    s = scale if isinstance(scale, (tuple, list)) else (scale, scale, scale)
    return Matrix.LocRotScale(Vector(loc), r, Vector(s))


class Builder:
    """Collects primitives into one bmesh; each part can carry a material slot index."""

    def __init__(self):
        self.bm = bmesh.new()

    def _tag(self, verts, mi):
        faces = set()
        for v in verts:
            faces.update(v.link_faces)
        for f in faces:
            f.material_index = mi
        return verts

    def cube(self, loc=(0, 0, 0), size=(1, 1, 1), rot=(0, 0, 0), mi=0):
        r = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat(loc, rot, size))
        return self._tag(r['verts'], mi)

    def cone(self, loc=(0, 0, 0), r1=0.5, r2=0.0, depth=1.0, seg=6, rot=(0, 0, 0), scale=(1, 1, 1), mi=0):
        """A cone/cylinder along local +Z, centred at loc."""
        r = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=depth,
                                  matrix=mat(loc, rot, scale))
        return self._tag(r['verts'], mi)

    def ico(self, loc=(0, 0, 0), size=(1, 1, 1), sub=1, rot=(0, 0, 0), mi=0, jitter=0.0, seed=1):
        # bmesh counts the bare icosahedron as 1; here sub=0 is the 20-face icosahedron.
        r = bmesh.ops.create_icosphere(self.bm, subdivisions=sub + 1, radius=1.0, matrix=Matrix.Identity(4))
        verts = r['verts']
        if jitter > 0:
            rng = random.Random(seed)
            for v in verts:
                v.co *= 1.0 + rng.uniform(-jitter, jitter)
        m = mat(loc, rot, size)
        for v in verts:
            v.co = m @ v.co
        return self._tag(verts, mi)

    def uvsphere(self, loc=(0, 0, 0), size=(1, 1, 1), u=8, v=5, rot=(0, 0, 0), mi=0):
        r = bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1.0, matrix=mat(loc, rot, size))
        return self._tag(r['verts'], mi)

    def slab(self, outline, thickness, m, mi=0):
        """Extrudes a 2D outline (x, y) by thickness along local Z, then places it with matrix m."""
        bm = self.bm
        bottom = [bm.verts.new((x, y, -thickness / 2)) for x, y in outline]
        top = [bm.verts.new((x, y, thickness / 2)) for x, y in outline]
        bm.faces.new(list(reversed(bottom)))
        bm.faces.new(top)
        n = len(outline)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new([bottom[i], bottom[j], top[j], top[i]])
        verts = bottom + top
        for v in verts:
            v.co = m @ v.co
        return self._tag(verts, mi)

    def mirror_x(self, fn, *args, **kw):
        """Calls fn for the +X side, then again mirrored to -X (loc.x and rot about Y/Z negated)."""
        fn(*args, **kw)
        kw2 = dict(kw)
        if 'loc' in kw2:
            x, y, z = kw2['loc']
            kw2['loc'] = (-x, y, z)
        if 'rot' in kw2:
            rx, ry, rz = kw2['rot']
            kw2['rot'] = (rx, -ry, -rz)
        fn(*args, **kw2)

    def finish(self, name, materials=None, flat=True):
        bm = self.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bmesh.ops.triangulate(bm, faces=bm.faces, quad_method='BEAUTY', ngon_method='BEAUTY')
        for f in bm.faces:
            f.smooth = not flat
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        obj = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(obj)
        for m in materials or [grey()]:
            me.materials.append(m)
        return obj


_mats = {}


def material(name, base, emit=None, strength=0.0, metal=0.0, rough=0.5):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*srgb(base), 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    if emit is not None:
        key = 'Emission Color' if 'Emission Color' in p.inputs else 'Emission'
        p.inputs[key].default_value = (*srgb(emit), 1)
        p.inputs['Emission Strength'].default_value = strength
    _mats[name] = m
    return m


def srgb(hex_):
    """Hex colour to linear RGB (Blender stores linear values)."""
    out = []
    for i in (0, 2, 4):
        c = int(hex_[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def grey():
    return material('Unit', 'e6e6ec', rough=0.6)


# ---------------------------------------------------------------- mobs (<= 300 triangles)


def build_pip():
    b = Builder()
    b.ico(loc=(0, 0, 0.42), size=(0.40, 0.36, 0.40), sub=1)                                   # round body
    b.mirror_x(b.cone, loc=(0.2, -0.02, 0.82), r1=0.12, r2=0.03, depth=0.3, seg=5, rot=(0, 30, 0), scale=(1, 0.55, 1))  # perky flat ears
    b.mirror_x(b.cube, loc=(0.16, 0.06, 0.04), size=(0.15, 0.2, 0.08))                       # feet
    b.mirror_x(b.cube, loc=(0.42, 0.04, 0.4), size=(0.09, 0.09, 0.18), rot=(0, -20, 0))       # stubby arms
    b.cone(loc=(0, 0.39, 0.5), r1=0.06, depth=0.14, seg=4, rot=(-90, 0, 0))                  # nose
    b.ico(loc=(0, -0.4, 0.3), size=0.08, sub=0)                                                 # pom tail
    return b.finish('pip')


def build_ninja():
    b = Builder()
    b.cone(loc=(0, 0, 0.25), r1=0.30, r2=0.20, depth=0.5, seg=6)                             # robe
    b.cone(loc=(0, 0, 0.6), r1=0.2, r2=0.27, depth=0.24, seg=6)                              # shoulders
    b.ico(loc=(0, 0.02, 0.88), size=0.24, sub=1)                                              # head
    b.cone(loc=(0, 0.02, 0.92), r1=0.255, r2=0.255, depth=0.08, seg=8)                       # headband
    b.cube(loc=(0, -0.25, 0.92), size=(0.1, 0.06, 0.08))                                     # knot
    b.mirror_x(b.cube, loc=(0.1, -0.46, 0.86), size=(0.07, 0.4, 0.03), rot=(-12, 0, 18))      # long headband tails
    b.mirror_x(b.cube, loc=(0.31, 0.06, 0.55), size=(0.1, 0.1, 0.28), rot=(0, -12, 0))        # arms
    b.cube(loc=(0.36, 0.48, 0.52), size=(0.05, 0.72, 0.025), rot=(8, 0, -8))                 # katana blade
    b.cube(loc=(0.32, 0.12, 0.5), size=(0.16, 0.04, 0.06), rot=(0, 0, -8))                   # guard
    b.cube(loc=(0.31, 0.02, 0.49), size=(0.05, 0.16, 0.05), rot=(8, 0, -8))                  # hilt
    return b.finish('ninja')


def build_bat():
    b = Builder()
    b.ico(loc=(0, 0, 0.42), size=(0.17, 0.15, 0.24), sub=0)                                   # body
    b.ico(loc=(0, 0.1, 0.7), size=(0.15, 0.14, 0.14), sub=0)                                  # head
    b.mirror_x(b.cone, loc=(0.08, 0.08, 0.87), r1=0.06, depth=0.22, seg=4, rot=(0, 20, 0))    # ears
    b.mirror_x(b.cone, loc=(0.06, 0, 0.16), r1=0.03, depth=0.12, seg=3, rot=(180, 0, 0))      # feet
    wing = [(0.0, 0.12), (0.35, 0.22), (0.75, 0.12), (0.95, -0.05), (0.72, -0.1), (0.6, -0.26),
            (0.42, -0.12), (0.28, -0.28), (0.12, -0.1), (0.0, -0.12)]
    wing = [(x * 0.68, y) for x, y in wing]
    b.slab(wing, 0.035, mat((0.1, 0, 0.5), (0, -32, 0)))
    b.slab([(-x, y) for x, y in reversed(wing)], 0.035, mat((-0.1, 0, 0.5), (0, 32, 0)))
    return b.finish('bat')


def build_knight():
    b = Builder()
    b.mirror_x(b.cube, loc=(0.1, 0, 0.13), size=(0.12, 0.14, 0.26))                          # legs
    b.cone(loc=(0, 0, 0.44), r1=0.22, r2=0.28, depth=0.36, seg=8)                            # torso
    b.mirror_x(b.ico, loc=(0.3, 0, 0.6), size=(0.14, 0.14, 0.1), sub=0)                       # pauldrons
    b.cone(loc=(0, 0, 0.78), r1=0.19, r2=0.19, depth=0.24, seg=8)                            # helmet
    b.cone(loc=(0, 0, 0.97), r1=0.19, r2=0.05, depth=0.14, seg=8)                            # helmet dome
    b.cube(loc=(0, -0.02, 1.07), size=(0.05, 0.36, 0.12))                                    # crest
    heater = [(-0.2, 0.24), (0.2, 0.24), (0.2, 0.02), (0.0, -0.3), (-0.2, 0.02)]
    b.slab(heater, 0.05, mat((-0.38, 0.14, 0.46), (90, 0, -70)))                             # shield on the left arm
    b.cube(loc=(-0.42, 0.16, 0.48), size=(0.06, 0.1, 0.1), rot=(0, 0, -70))                  # shield boss
    b.cube(loc=(0.36, 0.2, 0.66), size=(0.045, 0.045, 0.56), rot=(32, 0, 0))                 # sword
    b.cube(loc=(0.36, 0.06, 0.44), size=(0.18, 0.05, 0.05), rot=(32, 0, 0))                  # crossguard
    return b.finish('knight')


def build_bear():
    b = Builder()
    b.ico(loc=(0, -0.02, 0.4), size=(0.4, 0.46, 0.36), sub=1)                                 # body
    b.ico(loc=(0, 0.38, 0.64), size=(0.26, 0.23, 0.22), sub=1)                                # head
    b.mirror_x(b.ico, loc=(0.18, 0.32, 0.86), size=(0.1, 0.06, 0.1), sub=0)                   # round ears
    b.cube(loc=(0, 0.62, 0.57), size=(0.17, 0.12, 0.13))                                     # snout
    b.cube(loc=(0, 0.69, 0.61), size=(0.08, 0.05, 0.05))                                     # nose
    for sx in (1, -1):
        for sy in (1, -1):
            b.cube(loc=(0.22 * sx, 0.22 * sy, 0.1), size=(0.14, 0.15, 0.2))                    # legs
    for i, (y, z) in enumerate([(-0.18, 0.74), (-0.36, 0.64), (0.0, 0.78)]):
        b.cone(loc=(0.04 * (i - 1), y, z), r1=0.05, depth=0.16, seg=3, rot=(-20, 0, 0))       # bramble thorns
    return b.finish('bear')


def build_brute():
    b = Builder()
    b.mirror_x(b.cube, loc=(0.16, 0, 0.12), size=(0.15, 0.17, 0.24))                         # legs
    b.cube(loc=(0, 0, 0.52), size=(0.62, 0.42, 0.42))                                        # torso
    b.ico(loc=(0, 0.08, 0.42), size=(0.26, 0.2, 0.2), sub=0)                                  # belly
    b.mirror_x(b.ico, loc=(0.38, 0, 0.7), size=(0.18, 0.18, 0.16), sub=0)                     # shoulders
    b.cube(loc=(0, 0.1, 0.82), size=(0.22, 0.22, 0.2))                                       # small head
    b.mirror_x(b.cone, loc=(0.17, 0.1, 0.9), r1=0.06, r2=0.035, depth=0.2, seg=5, rot=(0, 65, 0))   # horn base
    b.mirror_x(b.cone, loc=(0.29, 0.1, 1.02), r1=0.035, depth=0.18, seg=5, rot=(0, 12, 0))          # horn tip
    b.mirror_x(b.cube, loc=(0.44, 0.02, 0.46), size=(0.16, 0.16, 0.34), rot=(0, -8, 0))       # arms
    b.mirror_x(b.ico, loc=(0.47, 0.06, 0.22), size=0.14, sub=0)                               # fists
    return b.finish('brute')


# ---------------------------------------------------------------- champions (<= 1500 triangles)


def build_gus():
    b = Builder()
    b.ico(loc=(0, 0, 0.46), size=(0.48, 0.46, 0.44), sub=2, jitter=0.09, seed=3)             # boulder body
    b.ico(loc=(0, 0.3, 0.88), size=(0.2, 0.18, 0.16), sub=1, jitter=0.1, seed=5)             # head stone
    b.cube(loc=(0, 0.46, 0.93), size=(0.32, 0.08, 0.06), rot=(10, 0, 0))                     # brow
    b.ico(loc=(0.47, 0.02, 0.58), size=0.14, sub=0, jitter=0.1, seed=7)                       # upper arms
    b.ico(loc=(-0.47, 0.02, 0.58), size=0.14, sub=0, jitter=0.1, seed=8)
    b.ico(loc=(0.55, 0.14, 0.28), size=(0.2, 0.22, 0.19), sub=1, jitter=0.12, seed=9)        # big fists
    b.ico(loc=(-0.55, 0.14, 0.28), size=(0.2, 0.22, 0.19), sub=1, jitter=0.12, seed=10)
    for i, (x, y, z, rx, ry) in enumerate([(0.12, -0.3, 0.8, -30, 10), (-0.14, -0.26, 0.84, -25, -15),
                                            (0.0, -0.42, 0.62, -50, 0), (0.25, -0.18, 0.86, -15, 30)]):
        b.cone(loc=(x, y, z), r1=0.07, depth=0.3, seg=4, rot=(rx, ry, 0))                    # crystal spikes on the back
    for i, (x, y, z) in enumerate([(0.3, 0.3, 0.5), (-0.32, 0.26, 0.7), (0.1, -0.36, 0.3)]):
        b.ico(loc=(x, y, z), size=0.09, sub=0, jitter=0.15, seed=20 + i)                      # loose rocks
    return b.finish('gus')


def build_zaplynx():
    b = Builder()
    # Chunky proportions: from the game's high rear camera a slim cat reads as a sliver.
    b.ico(loc=(0, -0.02, 0.44), size=(0.28, 0.36, 0.2), sub=1)                                # body
    b.ico(loc=(0, 0.24, 0.5), size=(0.23, 0.16, 0.22), sub=1)                                 # chest
    b.ico(loc=(0, 0.4, 0.68), size=(0.24, 0.18, 0.18), sub=1)                                 # head
    b.cube(loc=(0, 0.55, 0.62), size=(0.14, 0.12, 0.09))                                     # muzzle
    b.mirror_x(b.cone, loc=(0.23, 0.38, 0.62), r1=0.07, depth=0.18, seg=4, rot=(0, 110, 0))   # cheek ruff
    b.mirror_x(b.cone, loc=(0.15, 0.36, 0.88), r1=0.08, depth=0.28, seg=4, rot=(0, 26, 0))    # tall ears
    b.mirror_x(b.cone, loc=(0.21, 0.36, 1.08), r1=0.025, depth=0.18, seg=3, rot=(0, 26, 0))   # ear tufts
    for sx in (1, -1):
        for sy, z in ((0.2, 0.17), (-0.22, 0.17)):
            b.cone(loc=(0.15 * sx, sy, z), r1=0.06, r2=0.085, depth=0.34, seg=5)              # legs
    for i in range(4):
        b.cone(loc=(0, 0.16 - i * 0.14, 0.6), r1=0.04, depth=0.14, seg=3, rot=(-30, 0, 0))   # crackling back fur
    # Lightning-bolt tail: a zigzag slab standing in the body's plane, rising up and back.
    bolt = [(0.0, 0.0), (0.12, 0.02), (0.08, 0.18), (0.2, 0.2), (0.1, 0.42), (0.28, 0.44), (0.05, 0.78),
            (0.1, 0.5), (-0.06, 0.48), (0.02, 0.28), (-0.1, 0.26), (-0.04, 0.04)]
    plane = Matrix(((0, 0, -1, 0), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))  # local x -> back, y -> up, z -> side
    b.slab([(x * 1.35, y * 1.35) for x, y in bolt], 0.1, Matrix.Translation((0, -0.3, 0.46)) @ Matrix.Rotation(math.radians(30), 4, 'X') @ plane)
    return b.finish('zaplynx')


def build_frostmane():
    b = Builder()
    b.ico(loc=(0, 0, 0.5), size=(0.4, 0.33, 0.43), sub=2, jitter=0.07, seed=11)              # shaggy body
    b.ico(loc=(0, 0.18, 0.93), size=(0.2, 0.19, 0.17), sub=1, jitter=0.08, seed=12)          # head
    b.cube(loc=(0, 0.36, 0.9), size=(0.18, 0.08, 0.1))                                       # muzzle
    b.cube(loc=(0, 0.34, 1.0), size=(0.28, 0.06, 0.05))                                      # brow
    b.mirror_x(b.cone, loc=(0.43, 0.08, 0.46), r1=0.14, r2=0.1, depth=0.46, seg=6, rot=(0, -12, 0))  # long arms
    b.ico(loc=(0.48, 0.12, 0.18), size=0.15, sub=1, jitter=0.1, seed=13)                      # fists
    b.ico(loc=(-0.48, 0.12, 0.18), size=0.15, sub=1, jitter=0.1, seed=14)
    b.mirror_x(b.cube, loc=(0.16, 0, 0.06), size=(0.18, 0.22, 0.12))                         # feet
    for sx in (1, -1):                                                                        # icicle shoulders
        for (x, y, z, rx, ry, d) in ((0.3, 0.0, 0.86, 0, 25, 0.34), (0.38, -0.08, 0.8, -15, 50, 0.28),
                                     (0.24, -0.12, 0.9, -20, 10, 0.3), (0.4, 0.08, 0.78, 10, 60, 0.24)):
            b.cone(loc=(x * sx, y, z), r1=0.055, depth=d, seg=4, rot=(rx, ry * sx, 0))
    for i, (y, z) in enumerate(((-0.3, 0.7), (-0.33, 0.5), (-0.24, 0.88))):
        b.cone(loc=(0, y, z), r1=0.05, depth=0.24, seg=4, rot=(-75, 0, 0))                   # icicles down the back
    for i in range(6):
        a = math.radians(i * 60 + 30)
        b.cone(loc=(math.cos(a) * 0.36, math.sin(a) * 0.3, 0.2), r1=0.06, depth=0.16, seg=3, rot=(180, 0, 0))  # shag tufts
    return b.finish('frostmane')


def build_echo():
    b = Builder()
    b.mirror_x(b.cone, loc=(0.1, 0, 0.16), r1=0.09, r2=0.05, depth=0.32, seg=4)               # crystal legs
    b.ico(loc=(0, 0, 0.5), size=(0.26, 0.2, 0.3), sub=0)                                      # faceted torso
    b.ico(loc=(0, 0.14, 0.52), size=(0.09, 0.05, 0.12), sub=0)                                # chest crystal
    b.ico(loc=(0, 0.02, 0.88), size=(0.17, 0.17, 0.2), sub=0)                                 # helmet
    b.cone(loc=(0, 0, 1.12), r1=0.07, depth=0.3, seg=4)                                      # crest spike
    b.mirror_x(b.cone, loc=(0.1, -0.02, 1.04), r1=0.05, depth=0.22, seg=4, rot=(0, 25, 0))    # side spikes
    b.mirror_x(b.cone, loc=(0.32, 0, 0.72), r1=0.07, depth=0.26, seg=4, rot=(0, 55, 0))       # shoulder shards
    b.mirror_x(b.cone, loc=(0.27, 0, 0.62), r1=0.06, depth=0.2, seg=4, rot=(0, 100, 0))
    b.cone(loc=(-0.3, 0.3, 0.5), r1=0.36, r2=0.36, depth=0.06, seg=6, rot=(-90, 0, -20))      # big hex mirror shield
    b.cone(loc=(-0.28, 0.35, 0.5), r1=0.25, r2=0.17, depth=0.06, seg=6, rot=(-90, 0, -20))    # raised inner facet
    b.cone(loc=(0, -0.18, 0.62), r1=0.3, r2=0.12, depth=0.5, seg=4, rot=(20, 0, 45), scale=(1, 0.35, 1))  # crystal cape
    b.cone(loc=(0.36, 0.3, 0.72), r1=0.06, depth=0.5, seg=4, rot=(-25, 0, 0))                # crystal blade
    b.cone(loc=(0.36, 0.14, 0.5), r1=0.06, depth=0.14, seg=4, rot=(155, 0, 0))               # blade grip
    return b.finish('echo')


# ---------------------------------------------------------------- pickups (<= 100 triangles)


def build_coin():
    b = Builder()
    b.cone(loc=(0, 0, 0.5), r1=0.5, r2=0.5, depth=0.1, seg=12, rot=(90, 0, 0))                # upright disc
    b.cone(loc=(0, 0.07, 0.5), r1=0.22, depth=0.06, seg=4, rot=(-90, 0, 45))                  # embossed diamond, front
    b.cone(loc=(0, -0.07, 0.5), r1=0.22, depth=0.06, seg=4, rot=(90, 0, 45))                  # and back
    return b.finish('coin')


def build_brick():
    b = Builder()
    b.cube(loc=(0, 0, 0.2), size=(0.9, 0.44, 0.4))
    b.mirror_x(b.cone, loc=(0.22, 0, 0.45), r1=0.1, r2=0.1, depth=0.1, seg=8)                 # studs
    return b.finish('brick')


# ---------------------------------------------------------------- scenes


def build_tower():
    body = material('TowerBody', '1d1030', emit='3a0a40', strength=0.4, metal=0.5, rough=0.4)
    trim = material('TowerTrim', '2a1844', metal=0.4, rough=0.5)
    neon = material('TowerNeon', 'ff2bd6', emit='ff2bd6', strength=2.6, rough=0.3)
    B, T, N = 0, 1, 2
    b = Builder()
    # Plinth and its neon edge.
    b.cube(loc=(0, 0, 0.15), size=(3.8, 2.0, 0.3), mi=B)
    b.cube(loc=(0, -1.0, 0.31), size=(3.8, 0.06, 0.05), mi=N)
    b.mirror_x(b.cube, loc=(1.9, 0, 0.31), size=(0.06, 2.0, 0.05), mi=N)
    # Tier 1 with its gate.
    b.cube(loc=(0, 0, 0.8), size=(3.3, 1.7, 1.0), mi=B)
    b.cube(loc=(0, -0.86, 1.3), size=(3.3, 0.06, 0.05), mi=N)
    b.mirror_x(b.cube, loc=(1.65, -0.86, 0.8), size=(0.06, 0.06, 1.0), mi=N)
    b.cube(loc=(0, -0.87, 0.66), size=(1.1, 0.06, 0.72), mi=N)                               # glowing gate mouth
    b.cone(loc=(0, -0.87, 1.02), r1=0.55, r2=0.55, depth=0.06, seg=12, rot=(90, 0, 0), mi=N) # arch
    for x in (-0.36, -0.12, 0.12, 0.36):
        b.cube(loc=(x, -0.92, 0.84), size=(0.06, 0.06, 1.0), mi=T)                           # portcullis bars
    b.cube(loc=(0, -0.92, 0.56), size=(1.1, 0.06, 0.06), mi=T)
    b.cube(loc=(0, -0.92, 0.98), size=(1.1, 0.06, 0.06), mi=T)
    for x in [-1.45 + i * 0.58 for i in range(6)]:                                           # merlons
        b.cube(loc=(x, -0.72, 1.42), size=(0.3, 0.26, 0.24), mi=B)
        b.cube(loc=(x, 0.72, 1.42), size=(0.3, 0.26, 0.24), mi=B)
    b.mirror_x(b.cube, loc=(1.86, 0, 0.62), size=(0.45, 1.2, 0.5), rot=(0, 30, 0), mi=T)      # buttresses
    # Tier 2.
    b.cube(loc=(0, 0.05, 1.85), size=(2.4, 1.3, 1.1), mi=B)
    b.cube(loc=(0, -0.61, 2.38), size=(2.4, 0.06, 0.05), mi=N)
    for x in (-0.7, 0.0, 0.7):
        b.cube(loc=(x, -0.62, 1.85), size=(0.16, 0.05, 0.5), mi=N)                            # window slits
    b.mirror_x(b.cube, loc=(1.2, -0.61, 1.85), size=(0.06, 0.06, 1.1), mi=N)
    # Tier 3: a square frustum with a neon collar.
    b.cone(loc=(0, 0.05, 2.85), r1=1.0, r2=0.66, depth=0.9, seg=4, rot=(0, 0, 45), mi=B)
    b.cone(loc=(0, 0.05, 2.42), r1=1.04, r2=1.04, depth=0.06, seg=4, rot=(0, 0, 45), mi=N)
    b.cone(loc=(0, 0.05, 3.32), r1=0.7, r2=0.7, depth=0.06, seg=4, rot=(0, 0, 45), mi=N)
    # Crown: four prongs leaning in around where the game floats the glowing core.
    for sx in (1, -1):
        for sy in (1, -1):
            b.cone(loc=(0.42 * sx, 0.05 + 0.42 * sy, 3.6), r1=0.12, depth=0.6, seg=4, rot=(-14 * sy, 14 * sx, 0), mi=B)
            b.cone(loc=(0.49 * sx, 0.05 + 0.49 * sy, 3.94), r1=0.05, depth=0.12, seg=4, rot=(-14 * sy, 14 * sx, 0), mi=N)
    # Side pylons with glowing caps and strips.
    b.mirror_x(b.cone, loc=(1.95, 0.2, 1.4), r1=0.26, r2=0.2, depth=2.8, seg=8, mi=B)
    b.mirror_x(b.ico, loc=(1.95, 0.2, 2.95), size=0.22, sub=1, mi=N)
    b.mirror_x(b.cube, loc=(1.95, -0.04, 1.4), size=(0.06, 0.05, 2.4), mi=N)
    b.mirror_x(b.cone, loc=(1.95, 0.2, 2.75), r1=0.3, r2=0.3, depth=0.1, seg=8, mi=T)
    return b.finish('tower', [body, trim, neon])


def build_cannon():
    body = material('CannonBody', '1d2a52', emit='0a3a6a', strength=0.5, metal=0.6, rough=0.35)
    dark = material('CannonDark', '0e1430', metal=0.3, rough=0.6)
    cyan = material('CannonCyan', '00e5ff', emit='00e5ff', strength=2.6, rough=0.3)
    blue = material('CannonBlue', '38b6ff', emit='38b6ff', strength=2.2, rough=0.3)
    B, D, C, L = 0, 1, 2, 3
    b = Builder()
    b.cube(loc=(0, 0, 0.08), size=(1.3, 0.7, 0.16), mi=D)                                    # rail carriage
    b.mirror_x(b.cube, loc=(0.6, 0, 0.1), size=(0.12, 0.8, 0.2), mi=B)                        # skids
    b.cone(loc=(0, 0, 0.18), r1=0.64, r2=0.64, depth=0.05, seg=16, mi=C)                     # neon ring
    b.cone(loc=(0, 0, 0.34), r1=0.6, r2=0.5, depth=0.3, seg=12, mi=B)                        # turret base
    b.uvsphere(loc=(0, -0.04, 0.48), size=(0.44, 0.44, 0.3), u=12, v=6, mi=B)                # dome
    b.cone(loc=(0, 0.45, 0.62), r1=0.2, r2=0.17, depth=0.9, seg=12, rot=(-90, 0, 0), mi=B)   # barrel
    b.cone(loc=(0, 0.3, 0.62), r1=0.22, r2=0.22, depth=0.05, seg=12, rot=(-90, 0, 0), mi=C)  # bands
    b.cone(loc=(0, 0.62, 0.62), r1=0.2, r2=0.2, depth=0.05, seg=12, rot=(-90, 0, 0), mi=C)
    b.cone(loc=(0, 0.92, 0.62), r1=0.25, r2=0.25, depth=0.12, seg=12, rot=(-90, 0, 0), mi=L) # muzzle
    b.cone(loc=(0, 0.985, 0.62), r1=0.15, r2=0.15, depth=0.02, seg=12, rot=(-90, 0, 0), mi=D)
    b.mirror_x(b.cube, loc=(0.42, 0.02, 0.48), size=(0.06, 0.5, 0.3), rot=(0, 0, 0), mi=B)    # side fins
    b.mirror_x(b.cube, loc=(0.455, 0.02, 0.55), size=(0.02, 0.44, 0.04), mi=C)               # fin strips
    b.cube(loc=(0, -0.44, 0.46), size=(0.4, 0.24, 0.26), mi=B)                               # power cell
    b.cube(loc=(0, -0.565, 0.46), size=(0.26, 0.02, 0.14), mi=L)
    return b.finish('cannon', [body, dark, cyan, blue])


BUILDERS = {name: globals()['build_' + name] for name in UNIT_MODELS + SCENE_MODELS}

# ---------------------------------------------------------------- export


def export(obj, name):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    scene = name in SCENE_MODELS
    path = os.path.join(OUT, name + '.glb')
    props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
    kw = {
        'filepath': path,
        'export_format': 'GLB',
        'use_selection': True,
        'export_apply': True,
        'export_yup': True,
        'export_texcoords': False,
        'export_normals': scene,
        'export_tangents': False,
        'export_materials': 'EXPORT' if scene else 'NONE',
        'export_vertex_color': 'NONE',
        'export_animations': False,
        'export_skins': False,
        'export_morph': False,
        'export_cameras': False,
        'export_lights': False,
        'export_extras': False,
        'export_draco_mesh_compression_enable': False,
    }
    bpy.ops.export_scene.gltf(**{k: v for k, v in kw.items() if k in props})
    return path


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


SHEET_COLORS = {
    'pip': '38b6ff', 'ninja': '38b6ff', 'bat': '38b6ff', 'knight': '38b6ff', 'bear': '38b6ff', 'brute': 'ff3b6b',
    'gus': '9fd6ff', 'zaplynx': 'ffe600', 'frostmane': 'b8f4ff', 'echo': 'c28bff', 'coin': 'ffc93a', 'brick': '2f9bff',
}


def contact_sheet(objs, out_dir):
    """Renders each model on its own, framed, in two views: a front three-quarter view and the
    game's view (high, from behind the cannon; blue units walk away from it). Writes
    <out_dir>/<name>-front.png and <name>-game.png; scripts/models-sheet.sh tiles them."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new('Sheet')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (*srgb('0b0820'), 1)
    scene.world = world
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = Euler((math.radians(45), math.radians(-15), math.radians(-35)))
    scene.collection.objects.link(sun)
    rim = bpy.data.objects.new('Rim', bpy.data.lights.new('Rim', 'SUN'))
    rim.data.energy = 1.5
    rim.data.color = srgb('ff7ae6')
    rim.rotation_euler = Euler((math.radians(-55), 0, math.radians(160)))
    scene.collection.objects.link(rim)
    cam = bpy.data.objects.new('Cam', bpy.data.cameras.new('Cam'))
    cam.data.lens = 70
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x = 360
    scene.render.resolution_y = 360
    scene.render.engine = 'BLENDER_EEVEE'
    scene.view_settings.view_transform = 'Standard'
    label_mat = material('Label', 'ffffff', emit='ffffff', strength=1.0)
    os.makedirs(out_dir, exist_ok=True)
    for o in objs.values():
        o.hide_render = True
    for name, o in objs.items():
        if name in SHEET_COLORS:
            o.data.materials.clear()
            o.data.materials.append(material('Sheet_' + name, SHEET_COLORS[name], emit=SHEET_COLORS[name], strength=0.2, rough=0.5))
        o.hide_render = False
        dims = o.dimensions
        h = dims.z
        radius = max(dims.x, dims.y, dims.z) * 0.7
        centre = Vector((0, 0, h * 0.5))
        # The tower faces -Y (toward the player); everything else faces +Y.
        flip = 180 if name == 'tower' else 0
        for view, (elev, azim, tag) in {'front': (18, 35 + flip, name), 'game': (62, 180, name + ' (game view)')}.items():
            e, a = math.radians(elev), math.radians(azim)
            # Azimuth 0 looks at the model's front (+Y), 180 from behind.
            d = Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)))
            dist = radius / math.tan(math.radians(14))
            cam.location = centre + d * dist
            cam.rotation_euler = (centre - cam.location).to_track_quat('-Z', 'Y').to_euler()
            t = bpy.data.curves.new('label', 'FONT')
            t.body = tag
            t.size = radius * 0.16
            t.align_x = 'CENTER'
            label = bpy.data.objects.new('label', t)
            t.materials.append(label_mat)
            scene.collection.objects.link(label)
            # Put the label in front of the camera, near the bottom of the frame.
            fwd = (centre - cam.location).normalized()
            cam_rot = cam.rotation_euler.to_matrix()
            up = cam_rot @ Vector((0, 1, 0))
            label.location = centre - up * radius * 1.0 + fwd * radius * 0.6
            label.rotation_euler = cam.rotation_euler
            scene.render.filepath = os.path.join(out_dir, f'{name}-{view}.png')
            bpy.ops.render.render(write_still=True)
            bpy.data.objects.remove(label)
        o.hide_render = True
    print('rendered contact sheet frames into', out_dir)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    only = None
    sheet = None
    for i, a in enumerate(argv):
        if a == '--only' and i + 1 < len(argv):
            only = set(argv[i + 1].split(','))
        if a == '--sheet' and i + 1 < len(argv):
            sheet = argv[i + 1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(OUT, exist_ok=True)
    objs = {}
    report = []
    over = []
    for name in UNIT_MODELS + SCENE_MODELS:
        if only and name not in only:
            continue
        obj = BUILDERS[name]()
        objs[name] = obj
        path = export(obj, name)
        tris = triangles(obj)
        size = os.path.getsize(path)
        report.append((name, tris, BUDGET[name], size))
        if tris > BUDGET[name]:
            over.append(name)
    names = [n for n in UNIT_MODELS + SCENE_MODELS if os.path.exists(os.path.join(OUT, n + '.glb'))]
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump({'models': names}, f, indent=2)
        f.write('\n')
    total = sum(os.path.getsize(os.path.join(OUT, n + '.glb')) for n in names)
    print('\nmodel        tris / budget   bytes')
    for name, tris, budget, size in report:
        print(f'{name:<12} {tris:>5} / {budget:<6} {size:>7}')
    print(f'total public/models: {total} bytes ({total / 1024:.1f} KB) in {len(names)} files')
    if over:
        print('OVER BUDGET:', ', '.join(over))
        sys.exit(1)
    if sheet:
        contact_sheet(objs, sheet)


main()
