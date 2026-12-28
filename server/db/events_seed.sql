-- Additive event content. Dates are anchored to the first application of the seed.
INSERT INTO public.events (id, kind, title, subtitle, game_id, starts_at, ends_at, reward_json)
VALUES
 ('astral_sketch', 'arte', 'Festival de bocetos', 'Comparte dibujos y completa partidas en el taller.', 'drawguess', now() - interval '1 day', now() + interval '6 days', '{"coins":120,"xp":100}'),
 ('astral_trivia', 'conocimiento', 'Órbita de preguntas', 'Pon a prueba tus conocimientos en Trivia Arena.', 'trivia', now() + interval '7 days', now() + interval '14 days', '{"coins":150,"xp":120}'),
 ('astral_escape', 'cooperativo', 'Archivo de escape', 'Resuelve misiones cooperativas en Escape Room.', 'escape', now() - interval '14 days', now() - interval '7 days', '{"coins":180,"xp":150}')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.missions (id, cadence, title, description, rule_json, target, xp_reward, coin_reward)
VALUES
 ('event_astral_sketch', 'event', 'Tres bocetos', 'Completa tres partidas de Dibuja y Adivina durante el festival.', '{"event_id":"astral_sketch"}', 3, 100, 120),
 ('event_astral_trivia', 'event', 'Dos órbitas', 'Completa dos partidas de Trivia Arena durante el evento.', '{"event_id":"astral_trivia"}', 2, 120, 150),
 ('event_astral_escape', 'event', 'Archivo resuelto', 'Completa dos partidas de Escape Room durante el evento.', '{"event_id":"astral_escape"}', 2, 150, 180)
ON CONFLICT (id) DO NOTHING;
