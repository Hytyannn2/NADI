-- Registers the demo sensor, so readings from the node have somewhere to go. Run once, by hand,
-- in the Supabase SQL Editor. Not a migration.
--
-- mode = 'demo' and no position: the node is not installed on a river, so the map must not show it there.
-- The levels are for the 200 cm demo rig, the same as in firmware/NADI_ESP32_Sonar.
insert into public.sensors (name, mode, river, place, reference_point, warning_level_m, danger_level_m, levels_source)
values (
  'Sungai Kelantan Node A', 'demo', null, 'Rig demo, belum dipasang di sungai',
  'Dasar rig demo', 1.0, 1.6, 'Nilai demo NADI untuk rig 200 cm. Bukan paras rasmi.'
)
on conflict (name) do nothing;
