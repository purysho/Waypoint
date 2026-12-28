#!/usr/bin/env python3
"""Generate desktop icons: PNG sizes + icon.icns (macOS) + icon.ico (Windows) from the waypoint mark.
Uses only the Python standard library so it runs anywhere (CI, dev machines)."""
import struct, zlib, math, os

def draw(size):
    """Return list of rows of (r,g,b,a) for the waypoint mark at `size` px."""
    rows = []
    for y in range(size):
        row = []
        for x in range(size):
            u, v = x / size, y / size
            r, g, b = 0x17, 0x30, 0x47
            d = math.hypot(u - 0.5, v - 0.5)
            if 0.235 < d < 0.315 or (abs(u - 0.5) < 0.035 and 0.36 < abs(v - 0.5) < 0.47) or (abs(v - 0.5) < 0.035 and 0.36 < abs(u - 0.5) < 0.47):
                r, g, b = 0xF7, 0xF5, 0xEF
            if d < 0.105:
                r, g, b = 0x2B, 0xB3, 0xA3
            row.append((r, g, b, 255))
        rows.append(row)
    return rows

def png_bytes(rows):
    size = len(rows)
    raw = b"".join(b"\x00" + b"".join(bytes(px) for px in row) for row in rows)
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw))
            + chunk(b"IEND", b""))

def make_icns(path, cache):
    # type -> pixel size. PNG-compressed entries are valid in modern icns.
    entries = [(b"ic04", 16), (b"ic05", 32), (b"ic06", 64), (b"ic07", 128),
               (b"ic08", 256), (b"ic09", 512), (b"ic10", 1024)]
    body = b""
    for typ, size in entries:
        if size not in cache:
            cache[size] = png_bytes(draw(size))
        data = cache[size]
        body += typ + struct.pack(">I", len(data) + 8) + data
    open(path, "wb").write(b"icns" + struct.pack(">I", len(body) + 8) + body)
    print("wrote", path)

def make_ico(path, cache):
    sizes = [16, 24, 32, 48, 64, 128, 256]
    images = []
    for size in sizes:
        if size not in cache:
            cache[size] = png_bytes(draw(size))
        images.append((size, cache[size]))
    header = struct.pack("<HHH", 0, 1, len(images))
    offset = len(header) + 16 * len(images)
    entries = b""
    for size, data in images:
        entries += struct.pack("<BBBBHHII", size if size < 256 else 0, size if size < 256 else 0,
                                0, 0, 1, 32, len(data), offset)
        offset += len(data)
    open(path, "wb").write(header + entries + b"".join(d for _, d in images))
    print("wrote", path)

out = os.path.join(os.path.dirname(__file__), "..", "desktop")
os.makedirs(out, exist_ok=True)
cache = {}
for size in (512, 256, 128, 64, 32):
    data = png_bytes(draw(size)); cache[size] = data
    p = os.path.join(out, f"icon-{size}.png" if size != 512 else "icon.png")
    open(p, "wb").write(data); print("wrote", p)
make_icns(os.path.join(out, "icon.icns"), cache)
make_ico(os.path.join(out, "icon.ico"), cache)
