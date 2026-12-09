# Babka Crash: промпты анимаций бабки

Генерировать в Figma с картинкой-образцом. Одна поза на генерацию, вертикальный кадр 3:5 (как спрайт 43×73), максимальное разрешение.

## Образец

`babka-ref-x8.png` в этой папке. Это спрайт из игры (`public/assets/babka/Babka.png`, 43×73), увеличенный в 8 раз без сглаживания, чтобы модель видела крупные пиксели. Если генератору нужен непрозрачный фон, подавайте `babka-ref-x8-white.png`.

## Общий блок

Вставить в начало каждого промпта, после него — строку позы из таблицы ниже.

```
Use the reference image as the exact character: the same pixel-art old lady (babushka) seen from ABOVE and BEHIND (top-down 3/4 view from behind, like in a top-down road-crossing arcade game). Keep EVERYTHING identical to the reference: same pixel size and pixel density (chunky pixels, about 43x73 pixels for the whole figure), same limited palette, same dark 1-pixel outline, same shading style. Same character: white-grey hair in a bun on top of the head, pink scarf/collar, beige-tan cardigan, dark burgundy skirt, brown shoes, wooden walking cane in her right hand. Same proportions and same size as the reference. Do not redesign, do not add detail, do not smooth or anti-alias, do not make it high-resolution illustration — it must stay crisp pixel art that matches the reference pixel for pixel in style. Only change the pose.
NO ground shadow under her (the game draws the shadow). Plain flat pure white background, nothing else in the frame, figure centered, whole figure fits with margin.
```

## Позы

| Файл | Поза |
|---|---|
| `babka-walk-1.png` | `Pose: walking away from the camera (up the screen), left foot stepping forward, right foot behind, cane planted forward on the ground, slight sway to the left.` |
| `babka-walk-2.png` | `Pose: walking away from the camera, passing position — feet together under the body, cane lifted slightly off the ground, body upright.` |
| `babka-walk-3.png` | `Pose: walking away from the camera, right foot stepping forward, left foot behind, cane swinging forward, slight sway to the right.` |
| `babka-walk-4.png` | `Pose: walking away from the camera, passing position — feet together, cane moving forward, slight hunch.` |
| `babka-hit.png` | `Pose: just hit by a car coming from the LEFT side: her body flung to the RIGHT and tilted, arms thrown up and out, legs leaving the ground, cane flying out of her hand, hair bun loosened.` |
| `babka-fallen.png` | `Pose: knocked down — lying flat on her back on the ground seen from above, arms and legs spread out, eyes as dizzy swirls, cane lying on the ground next to her.` |
| `babka-getup.png` | `Pose: getting back up after a fall — on one knee, leaning on her cane with both hands, pushing herself up, determined.` |
| `babka-berserk-1.png` | `Pose: berserk rage mode, charging forward away from the camera at full speed: cane raised high above her head with both hands like a club, left foot forward, hair bun flaming up, furious.` |
| `babka-berserk-2.png` | `Pose: berserk rage mode, charging forward away from the camera: cane swung above her head to the other side, right foot forward, furious.` |

## Что игра делает сама, рисовать не нужно

- Тень под бабкой.
- Удар машины: сплющивание, тряска экрана, вспышка, отлёт.
- Пыль от шагов и от падения.
- Звёздочки над головой, когда она лежит.
- Огонь и искры Берсерка.
- Свечение при воскрешении.
- Удар машины справа: это зеркальное отражение `babka-hit.png`.

## Порядок работы

1. Для пробы сгенерировать `babka-walk-1.png` и `babka-hit.png` и сравнить их с образцом.
2. Если похожи, сгенерировать остальные.
3. Убрать белый фон и положить файлы в эту папку под именами из таблицы.
4. Дальше работа Claude: свести кадры к пиксельной сетке спрайта 43×73 с той же палитрой, выровнять по ногам и подключить в игре (шаг, удар, падение, подъём, Берсерк) вместе с эффектами из списка выше.
