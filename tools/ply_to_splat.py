"""Zet een Gaussian-splat .ply (bijv. uit RayStudio) om naar een compact .splat-bestand.

Een .splat is ongeveer 8x kleiner dan een .ply, omdat het alleen de basiskleur bewaart
(geen kijkhoek-afhankelijke kleur). Ideaal voor een telefoon en voor GitHub (max 100 MB per bestand).

Gebruik:
    python ply_to_splat.py invoer.ply uitvoer.splat [--radius 40] [--min-opacity 0.05] [--max-count 3000000]

--radius       houd alleen splats binnen zoveel meter van het beginpunt van de scan (knipt verre ruis weg)
--min-opacity  gooi bijna doorzichtige splats weg
--max-count    houd hooguit zoveel splats (de meest zichtbare blijven over)
"""
import argparse
import sys

import numpy as np

SH_C0 = 0.28209479177387814


def read_ply(path):
    with open(path, "rb") as f:
        header = []
        while True:
            line = f.readline().decode("ascii", "replace").strip()
            header.append(line)
            if line == "end_header":
                break
            if not line and len(header) > 200:
                sys.exit("Geen geldige PLY-header gevonden.")
        if "format binary_little_endian 1.0" not in header:
            sys.exit("Alleen binary little-endian PLY wordt ondersteund.")
        count, props, in_vertex = 0, [], False
        types = {"float": "<f4", "float32": "<f4", "double": "<f8", "uchar": "u1", "uint8": "u1",
                 "int": "<i4", "int32": "<i4", "uint": "<u4", "short": "<i2", "ushort": "<u2"}
        for line in header:
            parts = line.split()
            if parts[:2] == ["element", "vertex"]:
                count, in_vertex = int(parts[2]), True
            elif parts and parts[0] == "element":
                in_vertex = False
            elif in_vertex and parts and parts[0] == "property":
                props.append((parts[2], types[parts[1]]))
        data = np.fromfile(f, dtype=np.dtype(props), count=count)
    return data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("input")
    ap.add_argument("output")
    ap.add_argument("--radius", type=float, default=0)
    ap.add_argument("--min-opacity", type=float, default=0.02)
    ap.add_argument("--max-count", type=int, default=0)
    a = ap.parse_args()

    v = read_ply(a.input)
    names = v.dtype.names
    need = ["x", "y", "z", "f_dc_0", "f_dc_1", "f_dc_2", "opacity",
            "scale_0", "scale_1", "scale_2", "rot_0", "rot_1", "rot_2", "rot_3"]
    missing = [n for n in need if n not in names]
    if missing:
        sys.exit(f"Dit lijkt geen Gaussian-splat PLY te zijn (mist: {', '.join(missing)}).")

    pos = np.stack([v["x"], v["y"], v["z"]], 1).astype(np.float32)
    alpha = 1 / (1 + np.exp(-v["opacity"].astype(np.float32)))
    keep = np.isfinite(pos).all(1) & (alpha >= a.min_opacity)
    if a.radius > 0:
        keep &= np.linalg.norm(pos, axis=1) <= a.radius
    v, pos, alpha = v[keep], pos[keep], alpha[keep]

    scale = np.exp(np.stack([v["scale_0"], v["scale_1"], v["scale_2"]], 1)).astype(np.float32)
    # Belangrijkste splats eerst (groot en ondoorzichtig)
    importance = np.cbrt(np.prod(scale, axis=1)) * alpha
    order = np.argsort(-importance)
    if a.max_count and len(order) > a.max_count:
        order = order[: a.max_count]
    v, pos, alpha, scale = v[order], pos[order], alpha[order], scale[order]

    rgb = 0.5 + SH_C0 * np.stack([v["f_dc_0"], v["f_dc_1"], v["f_dc_2"]], 1)
    color = np.clip(np.concatenate([rgb, alpha[:, None]], 1) * 255, 0, 255).astype(np.uint8)

    rot = np.stack([v["rot_0"], v["rot_1"], v["rot_2"], v["rot_3"]], 1).astype(np.float32)
    rot /= np.linalg.norm(rot, axis=1, keepdims=True) + 1e-12
    rot = np.clip(rot * 128 + 128, 0, 255).astype(np.uint8)

    out = np.zeros(len(pos), dtype=[("p", "<f4", 3), ("s", "<f4", 3), ("c", "u1", 4), ("r", "u1", 4)])
    out["p"], out["s"], out["c"], out["r"] = pos, scale, color, rot
    out.tofile(a.output)

    lo, hi = pos.min(0), pos.max(0)
    print(f"{len(out):,} splats geschreven naar {a.output} ({out.nbytes / 1e6:.1f} MB)")
    print(f"Afmetingen (m): x {hi[0]-lo[0]:.1f}  y {hi[1]-lo[1]:.1f}  z {hi[2]-lo[2]:.1f}")


if __name__ == "__main__":
    main()
