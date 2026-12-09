# Промпты для арта ивентов

Генерируете вы, прикладывая **референс** (указан у каждого ассета) — чтобы стиль, ракурс и пропорции совпадали с тем, что уже в игре.
Готовые файлы кладите в `public/assets/events/` под указанными именами. Нет файла — игра рисует замену кодом, ничего не ломается.

Общий стиль игры (добавлять в конец каждого промпта, если генератор теряет стиль):
> glossy stylized 3D render, dark moody background, warm rim light, soft neon glow, high detail, clean edges, no text, no letters, no watermark

---

## 1. Золотой слот (нужно к 12.12)

### 1.1 Золотой корпус автомата — `slot-machine-gold.png`
- **Размер:** 888 × 1552 px, **прозрачный фон**, PNG.
- **Референс:** `public/assets/ui/slot-machine.png` (обязательно — геометрия должна совпасть пиксель в пиксель: экран, скругления, ширина кромки).
- **Промпт:**
> The exact same arcade slot machine cabinet as the reference image, identical shape, proportions, camera angle and screen cutout position. Replace the red glossy rim with polished 24k gold with bright specular highlights, and make the black body a deep dark-bronze lacquer with subtle gold flakes. The glowing trim around the screen becomes warm golden light. The screen area stays fully transparent. Transparent background. No text, no logos.

Проверка: положить поверх оригинала в Figma с прозрачностью 50% — контуры экрана и корпуса должны совпасть.

### 1.2 Золотые кнопки — весь лист слоёв одним промптом
- **Референс:** скрин листа слоёв кнопок из Figma (тёмно-серый фон, 6 деталей: две круглые кнопки Auto — вкл/выкл, задняя рамка Spin, кнопка Spin погасшая и горящая, передняя рамка Spin).
- Генерируете весь лист целиком, потом режете по слоям. **Имена и размеры после нарезки** (как у текущих файлов, прозрачный фон):

| Деталь на листе | Файл | Размер |
|---|---|---|
| задняя рамка (большая, с тёмным проёмом) | `button-base-gold.png` | 410 × 206 |
| передняя рамка (нижняя «подкова») | `button-front-gold.png` | 423 × 102 |
| кнопка Spin горящая | `button-gold.png` | 318 × 164 |
| кнопка Spin погасшая | `button-gold_disable.png` | 318 × 164 |
| Auto вкл (верхняя круглая) | `autospin_button_on-gold.png` | 134 × 88 |
| Auto выкл (нижняя круглая) | `autospin_button_off-gold.png` | 134 × 88 |

- **Промпт:**
> Recreate this exact sprite sheet of arcade button parts, keeping every part in the same position, same size, same shape, same perspective and same flat dark gray background (#1F1F1F). Restyle everything in gold:
> – The metal frames (the large back frame with the dark recess, the lower front frame, and the rims of the two round buttons) become polished brushed gold with crisp specular highlights and slightly darker antique-gold sides. Keep the dark recess inside the back frame dark.
> – The lit push buttons (the right rectangular button and the upper round button) become bright glowing golden-yellow glossy plastic, clearly brighter and warmer than the gold frames, with a soft inner light in the center and a faint warm glow around the edges, as if lit from inside.
> – The unlit push buttons (the middle rectangular button and the lower round button) become dark amber-brown glossy plastic, dim, no glow, same shape as the lit ones.
> Clean edges, soft realistic shading, no text, no icons, no extra objects, no reflections on the background.

Проверка: положить лист поверх оригинального в Figma с прозрачностью 50% — детали должны совпасть по контуру. Если генератор сдвинул деталь, при нарезке выравнивайте по контуру оригинального слоя.

Пока файлов нет — кнопка тонируется в золото кодом.

### 1.3 Баннер ивента — `banner-golden-slot.jpg`
- **Размер:** 1080 × 720 px (3:2), JPG. Текст на баннере **не нужен** — игра пишет название и описание под картинкой.
- **Референс:** `public/assets/ui/slot-machine.png` (для слота) — чтобы автомат на баннере был «нашим».
- **Промпт:**
> Our arcade slot machine from the reference, turned golden, standing in the center of a dark room, glowing with warm golden light. A shower of golden coins and sparkles bursts out of its screen and rains down around it. Soft golden light rays from behind, subtle bokeh, dark vignette at the edges. Festive but premium mood. Centered composition, important details within the middle 70% of the frame. No text.

---

## 2. Вы рассердили торговца (нужно к 16.12)

### 2.1 Баннер — `banner-angry-merchant.jpg`
- **Размер:** 1080 × 720 px.
- **Референс:** `public/assets/characters/exchange_character.png` (торговец — его лицо, одежда и пропорции должны сохраниться).
- **Промпт:**
> The same merchant character as the reference, same face, outfit and style, now furious: narrowed glowing eyes, clenched teeth, leaning toward the viewer from darkness. Red light from below, embers and red sparks floating in the air, heavy shadows. In one hand he holds a heavy chain with a wax seal. Dark red and black palette. Centered, upper body framing. No text.

### 2.2 Сцена появления — `merchant-angry.png` (по желанию)
- **Размер:** 381 × 485 px, прозрачный фон.
- **Референс:** `public/assets/characters/exchange_character_blackjack.png`.
- **Промпт:**
> The same merchant character as the reference, same pose framing and size, but angry: frowning, glowing red eyes, a sly threatening grin. Subtle red rim light. Transparent background. No text.

Печать, цепи, ставни обменника — рисую кодом.

---

## 3. Рождественская ярмарка (нужно к 22.12)

### 3.1 Торговец в шапке — `exchange_character_xmas.png` и `exchange_character_blackjack_xmas.png`
- **Размеры:** 210 × 245 px и 381 × 485 px, прозрачный фон.
- **Референсы:** `public/assets/characters/exchange_character.png` и `exchange_character_blackjack.png` соответственно.
- **Промпт:**
> The exact same merchant character as the reference, identical pose, size, framing and lighting, now wearing a red Santa hat with white fur trim, a small sprig of holly on his coat, and a warm, slightly reluctant friendly smile. Transparent background. No text.

### 3.2 Баннер — `banner-fair.jpg`
- **Размер:** 1080 × 720 px.
- **Референс:** `exchange_character.png`.
- **Промпт:**
> The same merchant character as the reference, wearing a Santa hat, standing behind a festive market stall with price tags, garlands of warm lights and falling snow. He smiles generously, gesturing toward the goods. Cozy warm golden and red palette against a dark night background. Centered composition. No text.

---

## 4. Охота за головами (нужно к 27.12)

### 4.1 Баннер — `banner-bounty.jpg`
- **Размер:** 1080 × 720 px.
- **Референс:** `exchange_character.png`.
- **Промпт:**
> The same merchant character as the reference, sly and grinning, pinning three blank "wanted" posters (no text, no faces) to a wooden wall with a dagger, holding a heavy bag of gold coins in the other hand. Candle light, dark tavern atmosphere, warm orange and deep red tones. Centered composition. No text, no letters.

Плакаты «РАЗЫСКИВАЕТСЯ» на лидерборде и штамп «ГОЛОВА ДОБЫТА» — рисую кодом (текст должен быть живым, с ником и суммой).
