# draw.asm の玉（ball.spr）と、テストで比べる絵（frame.lcd）を作る（python make_data.py）。
# 絵は draw.asm と同じ決まりで計算する。PC-E200 の液晶に無い点（x % 6 == 5、y % 8 == 7）は消しておく。
import os

W, H = 144, 48
here = os.path.dirname(os.path.abspath(__file__))
BALL = ["..####..", ".######.", "##.#####", "#.######", "########", "########", ".######.", "..####.."]

def lcd(dots):
    """点（1 = 点灯）の並びを .lcd（6 行 × 144 バイト、ビット 0 が上）にする。"""
    out = bytearray(W * H // 8)
    for y in range(H):
        for x in range(W):
            if dots[y * W + x]:
                out[(y // 8) * W + x] |= 1 << (y % 8)
    return bytes(out)

def sprite():
    """8 × 8 ドット、1 コマ、マスク無し。1 バイトが縦 8 点の 1 列（ビット 0 が上）。"""
    out = bytearray([8, 1, 1, 0])
    for x in range(8):
        out.append(sum(1 << y for y in range(8) if BALL[y][x] == "#"))
    return bytes(out)

def frame(right, bottom, gaps):
    dots = [0] * (W * H)
    for x in range(right + 1):
        dots[x] = dots[bottom * W + x] = 1
    for y in range(bottom + 1):
        dots[y * W] = dots[y * W + right] = 1
    for y in range(8):
        for x in range(8):
            if BALL[y][x] == "#":
                dots[(12 + y) * W + 20 + x] = 1
    if gaps:
        for y in range(H):
            for x in range(W):
                if x % 6 == 5 or y % 8 == 7:
                    dots[y * W + x] = 0
    return dots

if __name__ == "__main__":
    with open(os.path.join(here, "ball.spr"), "wb") as f:
        f.write(sprite())
    with open(os.path.join(here, "frame.lcd"), "wb") as f:
        f.write(lcd(frame(142, 30, True)))
