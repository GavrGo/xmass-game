"""
Подгонка золотых ассетов к оригиналам попиксельно (контур и проём экрана совпадают),
чтобы при переключении обычный ↔ золотой ничего не прыгало.

Как работает. Кнопки: контур (непрозрачная часть) вписывается в контур оригинала простым масштабом.
Корпус: ищутся контур и проём экрана.
Дальше картинка деформируется раздельно: в каждом столбце все края (верх, низ, края проёма) и в каждой строке
все края (левый, правый, края проёма и выреза) сдвигаются туда же, где они у оригинала (с субпиксельной точностью). Кнопки из 1x сначала увеличиваются до размера оригинала.

Запуск (нужны pillow и numpy):  python3 design/events/fit_to_original.py
Результат кладётся в public/assets/events/.
"""
import os
from collections import deque
import numpy as np
from PIL import Image

КОРЕНЬ = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
ИСХ = os.path.join(КОРЕНЬ, "design", "events")
UI = os.path.join(КОРЕНЬ, "public", "assets", "ui")
ВЫХОД = os.path.join(КОРЕНЬ, "public", "assets", "events")

ПАРЫ = [  # (золотой исходник, оригинал, имя результата, есть проём экрана)
    # корпус поправлен вручную в Фотошопе (верх и проём совпадают) — копируется как есть, без деформации:
    # деформация «жевала» края. Режим True (подгонка с проёмом) оставлен на случай новой генерации.
    ("Gold slot.png", "slot-machine.png", "slot-machine-gold.png", "копия"),
    ("gold_Button_base.png", "button-base.png", "button-base-gold.png", False),
    ("gold_Button_base_foreground.png", "button-front.png", "button-front-gold.png", False),
    ("gold_button.png", "button-red.png", "button-gold.png", False),
    ("gold_button_disable.png", "button-red_disable.png", "button-gold_disable.png", False),
    ("gold_autospin_button_on.png", "autospin_button_on.png", "autospin_button_on-gold.png", False),
    ("gold_autospin_button_off.png", "autospin_button_off.png", "autospin_button_off-gold.png", False),
]
ПОРОГ = 30  # альфа, начиная с которой пиксель считается «телом»


def загрузить(путь):
    return np.asarray(Image.open(путь).convert("RGBA")).astype(np.float64) / 255.0


def проём(a, центр):
    """Ограничивающий прямоугольник прозрачной области, связанной с точкой центр (y, x)."""
    m = a < ПОРОГ / 255
    H, W = m.shape
    seen = np.zeros_like(m)
    y0, x0 = центр
    q = deque([(y0, x0)])
    seen[y0, x0] = True
    ys, xs = [y0], [x0]
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < H and 0 <= nx < W and m[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
                ys.append(ny)
                xs.append(nx)
    return min(ys), max(ys) + 1, min(xs), max(xs) + 1


def края(линия):
    """Первый и последний непрозрачный пиксель (с субпиксельной точностью по альфе)."""
    idx = np.where(линия > ПОРОГ / 255)[0]
    if len(idx) == 0:
        return None
    return float(idx[0]), float(idx[-1] + 1)


def все_края(линия):
    """Все переходы прозрачное↔непрозрачное (альфа 0.5) с субпиксельной точностью."""
    a = np.concatenate([[0.0], линия, [0.0]])
    out = []
    for i in range(len(a) - 1):
        if (a[i] < 0.5) != (a[i + 1] < 0.5):
            t = (0.5 - a[i]) / (a[i + 1] - a[i])
            out.append(i - 0.5 + t)  # координата в системе исходной линии
    return out


ПО_ВСЕМ_КРАЯМ = False  # включается для деталей без проёма (см. подогнать)


def опоры(линия_g, линия_o, запас_g, запас_o):
    """Опорные точки для одной линии: все края, если их число совпало, иначе — запасные."""
    if not ПО_ВСЕМ_КРАЯМ:
        return запас_g, запас_o
    eg, eo = все_края(линия_g), все_края(линия_o)
    if len(eg) == len(eo) and len(eg) >= 2 and all(b > a for a, b in zip(eg, eg[1:])):
        return eg, eo
    return запас_g, запас_o


def сгладить(v, r=6):
    """Сглаживание профиля краёв, чтобы деформация была плавной (без «ступенек»)."""
    v = np.asarray(v, dtype=np.float64)
    k = np.ones(2 * r + 1) / (2 * r + 1)
    p = np.pad(v, r, mode="edge")
    return np.convolve(p, k, mode="valid")


def выборка(img, sy, sx):
    """Билинейная выборка премультиплицированного RGBA по картам координат."""
    H, W, _ = img.shape
    pm = img.copy()
    pm[..., :3] *= pm[..., 3:4]
    y0 = np.clip(np.floor(sy).astype(int), 0, H - 1)
    x0 = np.clip(np.floor(sx).astype(int), 0, W - 1)
    y1 = np.clip(y0 + 1, 0, H - 1)
    x1 = np.clip(x0 + 1, 0, W - 1)
    fy = np.clip(sy - np.floor(sy), 0, 1)[..., None]
    fx = np.clip(sx - np.floor(sx), 0, 1)[..., None]
    out = (pm[y0, x0] * (1 - fy) * (1 - fx) + pm[y0, x1] * (1 - fy) * fx
           + pm[y1, x0] * fy * (1 - fx) + pm[y1, x1] * fy * fx)
    вне = (sy < -0.5) | (sy > H - 0.5) | (sx < -0.5) | (sx > W - 0.5)
    out[вне] = 0
    a = out[..., 3:4]
    out[..., :3] = np.where(a > 1e-6, out[..., :3] / np.maximum(a, 1e-6), 0)
    return out


def деформировать_по_y(g, o, точки_g, точки_o):
    """Каждый столбец: верх контура → верх оригинала, низ → низ, плюс общие опорные линии (края проёма)."""
    H, W, _ = o.shape
    ag, ao = g[..., 3], o[..., 3]
    верх_g, верх_o, низ_g, низ_o = [], [], [], []
    for x in range(W):
        eg, eo = края(ag[:, x]), края(ao[:, x])
        if eg and eo:
            верх_g.append(eg[0]); низ_g.append(eg[1]); верх_o.append(eo[0]); низ_o.append(eo[1])
        else:
            верх_g.append(np.nan); низ_g.append(np.nan); верх_o.append(np.nan); низ_o.append(np.nan)
    def заполнить(v):
        v = np.array(v); ok = ~np.isnan(v)
        if not ok.any():
            return np.zeros_like(v)
        return np.interp(np.arange(len(v)), np.where(ok)[0], v[ok])
    верх_g, верх_o, низ_g, низ_o = (сгладить(заполнить(v)) for v in (верх_g, верх_o, низ_g, низ_o))
    sy = np.zeros((H, W))
    yo = np.arange(H, dtype=np.float64)
    for x in range(W):
        cg, co = [верх_g[x]], [верх_o[x]]
        for pg, po in zip(точки_g, точки_o):
            if верх_o[x] + 4 < po < низ_o[x] - 4:
                cg.append(pg); co.append(po)
        cg.append(низ_g[x]); co.append(низ_o[x])
        cg, co = опоры(ag[:, x], ao[:, x], cg, co)
        # за пределами контура — тот же сдвиг, что у ближайшей опоры
        sy[:, x] = np.interp(yo, co, cg, left=np.nan, right=np.nan)
        lo = np.isnan(sy[:, x]) & (yo < co[0]); hi = np.isnan(sy[:, x]) & (yo > co[-1])
        sy[lo, x] = yo[lo] - co[0] + cg[0]
        sy[hi, x] = yo[hi] - co[-1] + cg[-1]
    sx = np.tile(np.arange(W, dtype=np.float64), (H, 1))
    return выборка(g, sy, sx)


def деформировать_по_x(g, o, точки_g, точки_o):
    """Каждая строка: левый край → левый край оригинала, правый → правый, плюс края проёма."""
    H, W, _ = o.shape
    ag, ao = g[..., 3], o[..., 3]
    Lg, Rg, Lo, Ro = [], [], [], []
    for y in range(H):
        eg, eo = края(ag[y]), края(ao[y])
        if eg and eo:
            Lg.append(eg[0]); Rg.append(eg[1]); Lo.append(eo[0]); Ro.append(eo[1])
        else:
            Lg.append(np.nan); Rg.append(np.nan); Lo.append(np.nan); Ro.append(np.nan)
    def заполнить(v):
        v = np.array(v); ok = ~np.isnan(v)
        if not ok.any():
            return np.zeros_like(v)
        return np.interp(np.arange(len(v)), np.where(ok)[0], v[ok])
    Lg, Rg, Lo, Ro = (сгладить(заполнить(v), 3) for v in (Lg, Rg, Lo, Ro))
    sx = np.zeros((H, W))
    xo = np.arange(W, dtype=np.float64)
    for y in range(H):
        cg, co = [Lg[y]], [Lo[y]]
        for pg, po in zip(точки_g, точки_o):
            if Lo[y] + 4 < po < Ro[y] - 4:
                cg.append(pg); co.append(po)
        cg.append(Rg[y]); co.append(Ro[y])
        cg, co = опоры(ag[y], ao[y], cg, co)
        sx[y] = np.interp(xo, co, cg, left=np.nan, right=np.nan)
        lo = np.isnan(sx[y]) & (xo < co[0]); hi = np.isnan(sx[y]) & (xo > co[-1])
        sx[y, lo] = xo[lo] - co[0] + cg[0]
        sx[y, hi] = xo[hi] - co[-1] + cg[-1]
    sy = np.tile(np.arange(H, dtype=np.float64)[:, None], (1, W))
    return выборка(g, sy, sx)


def подогнать(золото, оригинал, есть_проём, по_всем_краям=False):
    global ПО_ВСЕМ_КРАЯМ
    ПО_ВСЕМ_КРАЯМ = по_всем_краям
    o = загрузить(оригинал)
    gi = Image.open(золото).convert("RGBA")
    H, W = o.shape[:2]
    if not есть_проём:
        # Мелкие детали (кнопки): без деформации — контур целиком вписывается в контур оригинала
        # (масштаб по x и y отдельно). Деформация по краям даёт на рамках волны.
        bo = Image.fromarray((o[..., 3] * 255).astype(np.uint8)).point(lambda v: 255 if v > ПОРОГ else 0).getbbox()
        bg = gi.getchannel("A").point(lambda v: 255 if v > ПОРОГ else 0).getbbox()
        кусок = gi.crop(bg).resize((bo[2] - bo[0], bo[3] - bo[1]), Image.LANCZOS)
        холст = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        холст.paste(кусок, (bo[0], bo[1]))
        g = np.asarray(холст).astype(np.float64) / 255.0
        if os.path.basename(оригинал) == "button-front.png":
            # передняя рамка лежит поверх задней: её края на стыке должны совпасть с оригиналом точь-в-точь
            g = края_по_строкам(g, o)
            g = растушевать_верх_боковин(g, 10, 63, 355)
        return g, o
    if gi.size != (W, H):
        # 1x → размер оригинала: сначала по контуру, потом добивает деформация
        gi = gi.resize((W, H), Image.LANCZOS)
    g = np.asarray(gi).astype(np.float64) / 255.0
    ty_g, ty_o, tx_g, tx_o = [], [], [], []
    if есть_проём:
        центр = (H * 31 // 100, W // 2)
        pg, po = проём(g[..., 3], центр), проём(o[..., 3], центр)
        ty_g, ty_o = [pg[0], pg[1]], [po[0], po[1]]
        tx_g, tx_o = [pg[2], pg[3]], [po[2], po[3]]
        print(f"  проём: золото y{pg[0]}–{pg[1]} x{pg[2]}–{pg[3]}  →  оригинал y{po[0]}–{po[1]} x{po[2]}–{po[3]}")
    g = деформировать_по_y(g, o, ty_g, ty_o)
    g = деформировать_по_x(g, o, tx_g, tx_o)
    return g, o


def края_по_строкам(g, o, r=3):
    """Только по x: в каждой строке внешний левый и правый край сдвигаются к краям оригинала
    (субпиксельно, профиль сглажен) — без вертикальной деформации, она даёт волны."""
    H, W, _ = o.shape
    def профиль(a):
        L, R = [], []
        for y in range(H):
            e = все_края(a[y])
            L.append(e[0] if e else np.nan); R.append(e[-1] if e else np.nan)
        def зап(v):
            v = np.array(v); ok = ~np.isnan(v)
            return np.interp(np.arange(H), np.where(ok)[0], v[ok])
        return сгладить(зап(L), r), сгладить(зап(R), r)
    Lg, Rg = профиль(g[..., 3]); Lo, Ro = профиль(o[..., 3])
    xo = np.arange(W, dtype=np.float64)
    sx = np.zeros((H, W))
    for y in range(H):
        k = (Rg[y] - Lg[y]) / max(Ro[y] - Lo[y], 1e-6)
        sx[y] = Lg[y] + (xo - Lo[y]) * k
    sy = np.tile(np.arange(H, dtype=np.float64)[:, None], (1, W))
    return выборка(g, sy, sx)


def растушевать_верх_боковин(g, высота, внутр_от, внутр_до):
    """Передняя рамка: верх боковин плавно проявляется, чтобы не было ступеньки поверх задней рамки.
    Средняя часть (внутр_от..внутр_до, где под ней ходит кнопка) не трогается."""
    H, W, _ = g.shape
    g = g.copy()
    for y in range(min(высота, H)):
        k = (y + 1) / (высота + 1)
        k = k * k * (3 - 2 * k)
        g[y, :внутр_от, 3] *= k
        g[y, внутр_до:, 3] *= k
    return g


def расхождение(g, o):
    """Сколько пикселей контура не совпало (в % от площади оригинала)."""
    mg, mo = g[..., 3] > 0.5, o[..., 3] > 0.5
    return 100.0 * np.logical_xor(mg, mo).sum() / max(mo.sum(), 1)


if __name__ == "__main__":
    os.makedirs(ВЫХОД, exist_ok=True)
    for исх, ориг, имя, есть_проём in ПАРЫ:
        путь = os.path.join(ИСХ, исх)
        if not os.path.exists(путь):
            print("нет файла:", исх)
            continue
        print(исх, "→", имя)
        if есть_проём == "копия":
            import shutil
            shutil.copyfile(путь, os.path.join(ВЫХОД, имя))
            g, o = загрузить(путь), загрузить(os.path.join(UI, ориг))
            print(f"  скопирован как есть, несовпадение контура: {расхождение(g, o):.2f}%")
            continue
        g, o = подогнать(путь, os.path.join(UI, ориг), есть_проём)
        print(f"  несовпадение контура: {расхождение(g, o):.2f}%")
        Image.fromarray((np.clip(g, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(os.path.join(ВЫХОД, имя), optimize=True)
