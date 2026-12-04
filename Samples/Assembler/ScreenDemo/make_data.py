# ScreenDemo の絵とキャラクタ、テストで比べる画面を作る（python make_data.py）。
# bg.lcd（背景）、ball.spr（玉、8 × 8 ドット、2 コマ、マスクあり）、test/*.lcd（テストの期待する画面）。
# 玉の動きと描き方は screendemo.asm と同じ決まりで計算する。
import os

W, H = 144, 48
here = os.path.dirname(os.path.abspath(__file__))

def lcd(dots):
    """点（1 = 点灯）の並びを .lcd（6 行 × 144 バイト、ビット 0 が上）にする。"""
    out = bytearray(W * H // 8)
    for y in range(H):
        for x in range(W):
            if dots[y * W + x]:
                out[(y // 8) * W + x] |= 1 << (y % 8)
    return bytes(out)

def background():
    dots = [0] * (W * H)
    for x in range(W):
        dots[8 * W + x] = 1            # 見出しと場の境の線
        dots[47 * W + x] = 1           # いちばん下の線
    seed = 7                           # 星（決まった並びの点）
    for _ in range(24):
        seed = (seed * 109 + 89) % 251
        x = seed % W
        seed = (seed * 109 + 89) % 251
        y = 11 + seed % 34
        dots[y * W + x] = 1
    return dots

MASK = ["..####..", ".######.", "########", "########", "########", "########", ".######.", "..####.."]
FRAMES = [
    ["..####..", ".#....#.", "#..#...#", "#.#....#", "#......#", "#......#", ".#....#.", "..####.."],   # 白い玉
    ["..####..", ".######.", "###.####", "##.#####", "########", "########", ".######.", "..####.."],   # 黒い玉
]

def sprite():
    out = bytearray([8, 1, len(FRAMES), 1])
    for frame in FRAMES:
        for x in range(8):
            m = sum(1 << y for y in range(8) if MASK[y][x] == "#")
            d = sum(1 << y for y in range(8) if frame[y][x] == "#")
            out += bytes([m, d])
    return bytes(out)

BALLS = [(10, 10, 1, 1), (40, 20, 2, -1), (90, 30, -1, 1), (120, 12, -2, 1)]

def frames(n):
    """init のあと n コマ動かした画面（見出しの行 0 は背景のまま）。"""
    balls = [list(b) for b in BALLS]
    count = 0
    for _ in range(n):
        count += 1
        for b in balls:
            x = (b[0] + b[2]) & 255
            if x >= 137:
                b[2] = -b[2]
                x = (b[0] + b[2]) & 255
            b[0] = x
            y = (b[1] + b[3]) & 255
            if y < 8 or y >= 41:
                b[3] = -b[3]
                y = (b[1] + b[3]) & 255
            b[1] = y
    dots = background()
    frame = FRAMES[(count >> 2) & 1]
    for bx, by, _, _ in balls:
        for v in range(8):
            for u in range(8):
                if MASK[v][u] == "#":
                    dots[(by + v) * W + bx + u] = 1 if frame[v][u] == "#" else 0
    return dots

def part():
    """仮想画面を全部点けて、行 1 と 3 の x = 40〜89 だけを送った画面。"""
    dots = [0] * (W * H)
    for row in (1, 3):
        for y in range(row * 8, row * 8 + 8):
            for x in range(40, 90):
                dots[y * W + x] = 1
    return dots

def write(name, data):
    with open(os.path.join(here, name), "wb") as f:
        f.write(data)

write("bg.lcd", lcd(background()))
write("ball.spr", sprite())
for n in (1, 15, 50):
    write(f"test/frames{n}.lcd", lcd(frames(n)))
write("test/part.lcd", lcd(part()))
