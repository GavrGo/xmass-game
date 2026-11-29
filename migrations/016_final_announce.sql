-- ИТОГИ НОВОГОДНЕГО ИВЕНТА — одна SQL-миграция.
-- Используется API /api/final-announce (Vercel), который фиксирует право
-- на рассылку и возвращает топ-3 победителям.

-- Таблица: право на рассылку (однократная фиксация первого успешного вызова)
CREATE TABLE IF NOT EXISTS public.final_announcements (
  final_at    timestamptz PRIMARY KEY,
  claimed_at  timestamptz NOT NULL DEFAULT NOW(),
  top         jsonb       NOT NULL
);

ALTER TABLE public.final_announcements ENABLE ROW LEVEL SECURITY;
-- Политик нет: доступ только через security definer функцию ниже.

-- Функция: атомарно закрепляет право и возвращает массив
-- {place: 1..3, nickname: ...} или null (если рано / уже фиксировали).
CREATE OR REPLACE FUNCTION public.final_announce_claim(p_final timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  w public.leaderboard_final;
  t jsonb;
BEGIN
  -- Рано — возвращаем null
  IF NOW() < p_final THEN
    RETURN NULL;
  END IF;

  -- Побеждаете ли лидерборд в этот момент (то же, что на экран)
  w := public.leaderboard_final(p_final);
  IF w IS NULL OR w.nickname IS NULL THEN
    RETURN NULL;
  END IF;

  -- 2-е и 3-е место: следующие по хэппе, без самого победителя
  WITH ranked AS (
    SELECT
      telegram_id,
      nickname,
      ROW_NUMBER() OVER (ORDER BY hearts DESC, created_at ASC) AS rn
    FROM public.users
  ),
  others AS (
    SELECT nickname, rn
    FROM ranked
    WHERE NOT (telegram_id IS NOT DISTINCT FROM w.telegram_id
               AND nickname = w.nickname)
    ORDER BY rn
    LIMIT 2
  )
  SELECT jsonb_agg(
           jsonb_build_object('place', p, 'nickname', nickname)
         ORDER BY p
       )
    INTO t
    FROM (
      SELECT 1 AS p, w.nickname AS nickname
      UNION ALL
      SELECT (ROW_NUMBER() OVER (ORDER BY rn) + 1)::int, nickname
        FROM others
    ) s;

  -- Фиксируем однократно
  INSERT INTO public.final_announcements (final_at, top)
  VALUES (p_final, COALESCE(t, '[]'::jsonb))
  ON CONFLICT (final_at) DO NOTHING;

  -- Если insert не прошёл (already) — возвращаем null
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN COALESCE(t, '[]'::jsonb);
END;
$$;

NOTIFY pgrst, 'reload schema';
