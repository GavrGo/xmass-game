# Ksuha Run: промпты новых поз

Генерировать в Figma с картинками-образцами. Одна поза на одну генерацию, квадрат 1:1, максимальное разрешение.

## Образцы

Брать только кадры бега из фрейма Figma «JAM», узел `3596:6559` (те же файлы лежат в `public/assets/ksuha/`). Обложку не подавать.

- **Ксюха:** `ksuha-run-1`, `ksuha-run-3`, `ksuha-run-5`
- **Мэн:** `man-run-1`, `man-run-4`, `man-run-6`

Если лицо или волосы всё равно уплывают, попробовать подать один кадр (`ksuha-run-1` или `man-run-1`) вместо трёх.

## Общий блок

Вставить в начало каждого промпта, после него — строку позы из таблиц ниже.

```
Use the reference images as the exact character model. Keep EVERYTHING identical to the references: same face, same hair (shape, length, strands, color), same clothes, same colors, same body proportions and thickness, same 3D render style, same materials, same soft lighting and shading. Do not redesign, do not stylize, do not make it more cartoonish, do not add gloss or shine. Only change the pose.
Strict side view facing RIGHT, exactly the same camera angle and distance as in the references. Full body, whole figure fits in frame with margin, centered. Plain pure white background, no ground, no shadow, no text, no props.
```

## Ксюха

| Файл | Поза |
|---|---|
| `ksuha-jump-1.png` | `Pose: jump takeoff — back leg pushing off the ground, front knee driving up high, arms swinging up and forward, body leaning slightly back.` |
| `ksuha-jump-2.png` | `Pose: top of the jump — airborne, both knees tucked up to the chest, arms forward for balance, hair lifted slightly.` |
| `ksuha-jump-3.png` | `Pose: landing — legs reaching down toward the ground, knees slightly bent, arms spread back for balance, body leaning slightly forward.` |
| `ksuha-dash.png` | `Pose: dash — strong forward lunge, torso leaning far forward almost horizontal, legs stretched far behind, arms swept back, hair streaming backward.` |
| `ksuha-hit.png` | `Pose: just crashed into an obstacle in front of her — torso thrown backward, head snapped back, arms flung up, feet leaving the ground, shocked face.` |
| `ksuha-fall.png` | `Pose: fallen — lying face-down flat on the ground, head to the right, arms stretched forward, legs behind.` |

## Мэн

| Файл | Поза |
|---|---|
| `man-jump-1.png` | `Pose: jump takeoff — back leg pushing off the ground, front knee driving up high, fists swinging forward.` |
| `man-jump-2.png` | `Pose: top of the jump — airborne, both knees tucked up, fists forward.` |
| `man-jump-3.png` | `Pose: landing — legs reaching down toward the ground, knees bent, heavy landing, fists at the sides.` |
| `man-dash.png` | `Pose: dash — strong forward lunge, torso leaning far forward almost horizontal, legs stretched far behind, fists back.` |
| `man-grab.png` | `Pose: lunging forward with both arms reaching out to grab someone in front of him, mouth open shouting.` |
| `man-stop.png` | `Pose: stopped after the chase — standing bent forward, hands on knees, panting, still angry.` |

## Порядок работы

1. Для пробы сгенерировать `ksuha-jump-2.png` и `man-jump-2.png` и сравнить их с кадрами бега.
2. Если похожи, сгенерировать остальные. Если нет, поправить промпт и повторить пробу.
3. Передать картинки: положить рядом с фреймом `3596:6559` в Figma и прислать ссылку, или сохранить файлы в эту папку под именами из таблиц.
4. Дальше работа Claude: убрать белый фон, выровнять кадры по опорной точке корпуса, как кадры бега, и показать в игре. Файлы попадут в `public/assets/ksuha/` только после «ок».
