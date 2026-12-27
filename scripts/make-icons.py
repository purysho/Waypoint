#!/usr/bin/env python3
"""Generate desktop/icon.png (512) and desktop/icon.icns inputs from desktop/icon.svg design.
Uses only stdlib PNG writing (solid shapes drawn pixel-wise) so it runs anywhere."""
import struct, zlib, math, os

S = 512
def png(path, size):
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            u, v = x / size, y / size
            # background rounded-rect-ish (full bleed fine for icons)
            r, g, b = 0x17, 0x30, 0x47
            dx, dy = u - 0.5, v - 0.5
            d = math.hypot(dx, dy)
            in_ring = 0.235 < d < 0.315
            in_dot = d < 0.105
            spoke = (abs(u - 0.5) < 0.035 and 0.36 < abs(v - 0.5) < 0.47) or (abs(v - 0.5) < 0.035 and 0.36 < abs(u - 0.5) < 0.47)
            if in_ring or spoke:
                r, g, b = 0xF7, 0xF5, 0xEF
            if in_dot:
                r, g, b = 0x2B, 0xB3, 0xA3
            row += bytes([r, g, b, 255])
        rows.append(bytes(row))
    raw = b"".join(rows)
    def chunk(t, d):
        c = struct.pack(">I", len(d)) + t + d
        return c + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
    open(path, "wb").write(data)
    print("wrote", path, size, len(data))

out = os.path.join(os.path.dirname(__file__), "..", "desktop")
os.makedirs(out, exist_ok=True)
png(os.path.join(out, "icon.png"), 512)
png(os.path.join(out, "icon-256.png"), 256)
png(os.path.join(out, "icon-128.png"), 128)
png(os.path.join(out, "icon-64.png"), 64)
png(os.path.join(out, "icon-32.png"), 32)
