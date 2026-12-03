-- =====================================================================
-- Program DOMA FIT (10 týždňov, tréningy A/B/C) a predávané materiály (PDF)
-- =====================================================================

-- cviky programu (spoločná knižnica, iba chýbajúce)
insert into public.exercises (name, muscle_group, equipment, instructions)
select v.name, v.mg, v.eq, v.instr from (values
  ('Ab crunch standing', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Air squat', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Bear hold', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Bicep curl banded', 'biceps', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Bird dog', 'stred tela', 'vlastná váha', 'Tempo 2 s dole, 2 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Bulgarian split squat', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Bulgarian split squat double', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Burpees', 'celé telo', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Butt kicks', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Chest press mini-band', 'hrudník', 'minibandy', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Dead bug', 'stred tela', 'vlastná váha', 'Tempo 2 s dole, 2 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Forward lunge', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Front kicks', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Front raise banded', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Glute bridge', 'zadok', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Glute bridge banded', 'zadok', 'minibandy', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Glute bridge single leg', 'zadok', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('High plank to toes', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Hollow hold', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Jumping jacks', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Lateral raises banded', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Lateral walk', 'zadok', 'minibandy', 'Dýchanie: plynulé a pravidelné.'),
  ('Low plank', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Low plank single leg', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Lunge jumps', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Lying shoulder press', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Mountain climber', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Plank jacks', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Pull aparts banded', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Push up incline', 'hrudník', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Push up incline kneeling', 'hrudník', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Push up kneeling', 'hrudník', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Reverse lunge', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Reverse lunge double', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Reverse lunge to kick', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Romanian deadlift banded', 'zadná strana stehien', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Seated row banded', 'chrbát', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Shoulder press banded', 'ramená', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Shoulder taps', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Side plank', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Side plank kneeling', 'stred tela', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Sprint', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Squat banded', 'nohy', 'minibandy', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Squat double', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Squat jump variation', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Squat pulses', 'nohy', 'vlastná váha', 'Tempo 2 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Squat to calves', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Squat to jump', 'kardio', 'vlastná váha', 'Dýchanie: plynulé a pravidelné.'),
  ('Step ups', 'nohy', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Sumo squat banded', 'nohy', 'minibandy', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Tricep extension banded', 'triceps', 'odporová guma', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.'),
  ('Y raises', 'ramená', 'vlastná váha', 'Tempo 3 s dole, 1 s hore. Dýchanie: nádych dole / výdych hore.')
) as v(name, mg, eq, instr)
where not exists (select 1 from public.exercises e where e.trainer_id is null and e.name = v.name);

create table if not exists public.program_doma_fit (
  workout text, week int, weekday int, position int, exercise text, sets int, reps text, rest_sec int, tempo text, notes text
);
truncate public.program_doma_fit;
insert into public.program_doma_fit values
('A',1,0,0,'Air squat',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,1,'Glute bridge',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,2,'Reverse lunge',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',1,0,3,'Butt kicks',3,'30 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',1,0,4,'Low plank',3,'25 s',45,null,'Dýchanie: plynulé a pravidelné.'),
('A',1,0,5,'Bird dog',3,'8',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,0,'Air squat',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,1,'Glute bridge',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,2,'Reverse lunge',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',2,0,3,'Butt kicks',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',2,0,4,'Low plank',3,'30 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('A',2,0,5,'Bird dog',3,'10',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,0,'Squat double',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,1,'Glute bridge banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,2,'Reverse lunge double',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',3,0,3,'Butt kicks',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',3,0,4,'Low plank',3,'35 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('A',3,0,5,'Dead bug',3,'8',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,0,'Squat double',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,1,'Glute bridge banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,2,'Reverse lunge double',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',4,0,3,'Mountain climber',3,'30 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',4,0,4,'Low plank',3,'40 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('A',4,0,5,'Dead bug',3,'10',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,0,'Squat double',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,1,'Glute bridge banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,2,'Reverse lunge double',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',5,0,3,'Mountain climber',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',5,0,4,'Low plank',3,'45 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('A',5,0,5,'Dead bug',3,'12',60,'2-2','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,0,'Bulgarian split squat',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,1,'Squat pulses',3,'25 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,2,'Glute bridge single leg',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',6,0,3,'Mountain climber',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',6,0,4,'Low plank single leg',3,'20 s',50,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',6,0,5,'Side plank kneeling',3,'25 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',7,0,0,'Bulgarian split squat',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,1,'Squat pulses',3,'30 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,2,'Glute bridge single leg',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',7,0,3,'Burpees',3,'30 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',7,0,4,'Low plank single leg',3,'25 s',50,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',7,0,5,'Side plank kneeling',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',8,0,0,'Bulgarian split squat',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,1,'Squat pulses',3,'35 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,2,'Glute bridge single leg',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',8,0,3,'Burpees',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',8,0,4,'Low plank single leg',3,'25 s',45,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',8,0,5,'Side plank',3,'25 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',9,0,0,'Step ups',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',9,0,1,'Squat pulses',3,'40 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',9,0,2,'Lateral walk',3,'10',60,null,'Dýchanie: plynulé a pravidelné.'),
('A',9,0,3,'Burpees',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',9,0,4,'Shoulder taps',3,'8',50,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',9,0,5,'Side plank',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',10,0,0,'Step ups',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('A',10,0,1,'Squat pulses',4,'30 s',60,'2-1','Dýchanie: nádych dole / výdych hore.'),
('A',10,0,2,'Lateral walk',3,'12',60,null,'Dýchanie: plynulé a pravidelné.'),
('A',10,0,3,'Burpees',4,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('A',10,0,4,'Shoulder taps',3,'10',50,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('A',10,0,5,'Side plank',3,'35 s',60,null,'Dýchanie: plynulé a pravidelné. Každá strana.'),
('B',1,2,0,'Seated row banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,1,'Push up incline kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,2,'Pull aparts banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,3,'Lying shoulder press',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',1,2,4,'Squat to jump',3,'30 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',1,2,5,'Bear hold',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',2,2,0,'Seated row banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,1,'Push up incline kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,2,'Pull aparts banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,3,'Lying shoulder press',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',2,2,4,'Squat to jump',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',2,2,5,'Bear hold',3,'35 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',3,2,0,'Seated row banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,1,'Push up incline kneeling',4,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,2,'Pull aparts banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,3,'Lying shoulder press',3,'15',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',3,2,4,'Squat to jump',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',3,2,5,'Bear hold',3,'40 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',4,2,0,'Push up kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,1,'Shoulder press banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,2,'Chest press mini-band',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,3,'Bicep curl banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',4,2,4,'Squat to jump',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('B',4,2,5,'Bear hold',3,'40 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('B',5,2,0,'Push up kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,1,'Shoulder press banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,2,'Chest press mini-band',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,3,'Bicep curl banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',5,2,4,'Jumping jacks',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',5,2,5,'High plank to toes',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',6,2,0,'Push up kneeling',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,1,'Shoulder press banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,2,'Chest press mini-band',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,3,'Bicep curl banded',3,'15',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',6,2,4,'Jumping jacks',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',6,2,5,'High plank to toes',3,'35 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('B',7,2,0,'Push up incline',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,1,'Front raise banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,2,'Y raises',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,3,'Tricep extension banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',7,2,4,'Jumping jacks',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('B',7,2,5,'High plank to toes',3,'35 s',50,null,'Dýchanie: plynulé a pravidelné.'),
('B',8,2,0,'Push up incline',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,1,'Front raise banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,2,'Y raises',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,3,'Tricep extension banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',8,2,4,'Lunge jumps',3,'35 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',8,2,5,'Mountain climber',3,'8',50,null,'Dýchanie: plynulé a pravidelné.'),
('B',9,2,0,'Push up incline',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,1,'Front raise banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,2,'Y raises',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,3,'Tricep extension banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',9,2,4,'Lunge jumps',3,'40 s',20,null,'Dýchanie: plynulé a pravidelné.'),
('B',9,2,5,'Mountain climber',3,'10',50,null,'Dýchanie: plynulé a pravidelné.'),
('B',10,2,0,'Push up incline',3,'max',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,1,'Front raise banded',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,2,'Y raises',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,3,'Tricep extension banded',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('B',10,2,4,'Lunge jumps',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('B',10,2,5,'Mountain climber',3,'12',50,null,'Dýchanie: plynulé a pravidelné.'),
('C',1,4,0,'Squat banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,1,'Romanian deadlift banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,2,'Forward lunge',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,3,'Seated row banded',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',1,4,4,'Sprint',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',1,4,5,'Plank jacks',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',2,4,0,'Squat banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,1,'Romanian deadlift banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,2,'Forward lunge',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,3,'Seated row banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',2,4,4,'Sprint',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',2,4,5,'Plank jacks',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',3,4,0,'Squat banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,1,'Romanian deadlift banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,2,'Forward lunge',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,3,'Seated row banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',3,4,4,'Sprint',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',3,4,5,'Plank jacks',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',4,4,0,'Squat to calves',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,1,'Sumo squat banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,2,'Reverse lunge to kick',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,3,'Seated row banded',3,'15',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,4,'Lateral raises banded',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',4,4,5,'Ab crunch standing',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',5,4,0,'Squat to calves',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,1,'Sumo squat banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,2,'Reverse lunge to kick',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,3,'Seated row banded',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,4,'Lateral raises banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',5,4,5,'Ab crunch standing',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',6,4,0,'Squat to calves',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,1,'Sumo squat banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,2,'Reverse lunge to kick',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,3,'Seated row banded',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,4,'Lateral raises banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',6,4,5,'Ab crunch standing',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',7,4,0,'Bulgarian split squat double',3,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,1,'Sumo squat banded',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,2,'Reverse lunge to kick',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,3,'Seated row banded',4,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',7,4,4,'Squat jump variation',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',7,4,5,'Plank jacks',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',8,4,0,'Bulgarian split squat double',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,1,'Front raise banded',3,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',8,4,2,'Squat jump variation',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',8,4,3,'Front kicks',3,'30 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',8,4,4,'Plank jacks',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',8,4,5,'Hollow hold',3,'30 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('C',9,4,0,'Bulgarian split squat double',4,'8',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,1,'Front raise banded',3,'12',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',9,4,2,'Squat jump variation',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',9,4,3,'Front kicks',3,'35 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',9,4,4,'Plank jacks',3,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',9,4,5,'Hollow hold',3,'35 s',60,null,'Dýchanie: plynulé a pravidelné.'),
('C',10,4,0,'Bulgarian split squat double',4,'10',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,1,'Front raise banded',3,'15',60,'3-1','Dýchanie: nádych dole / výdych hore.'),
('C',10,4,2,'Squat jump variation',4,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',10,4,3,'Front kicks',3,'40 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',10,4,4,'Plank jacks',4,'45 s',25,null,'Dýchanie: plynulé a pravidelné.'),
('C',10,4,5,'Hollow hold',3,'35 s',50,null,'Dýchanie: plynulé a pravidelné.');
revoke all on public.program_doma_fit from anon, authenticated;

-- vytvorí šablónu DOMA FIT pre prihláseného trénera
create or replace function public.add_doma_fit_template() returns uuid
language plpgsql security definer set search_path = public as $$
declare v_plan uuid; v_w uuid; r record; w record;
  v_names constant jsonb := '{"A": "Tréning A – spodná časť + core", "B": "Tréning B – horná časť + core", "C": "Tréning C – full body"}';
  v_note constant text := 'Rozcvička 3–5 min (mobilita, aktivácia). Cviky pomaly a kontrolovane, dýchaj nosom do brucha. Prechod medzi cvikmi 60–90 s. Na záver strečing 45–60 s a dýchacie cvičenie v ľahu 3 min (4 s nádych nosom, 4 s výdych ústami).';
begin
  if not public.is_trainer() then raise exception 'Iba pre trénera.'; end if;
  if exists (select 1 from public.training_plans where trainer_id = auth.uid() and is_template and name like 'DOMA FIT%') then
    raise exception 'Šablóna DOMA FIT už existuje v knižnici.';
  end if;
  insert into public.training_plans (trainer_id, is_template, name, description, weeks, training_days)
  values (auth.uid(), true, 'DOMA FIT – domáci program (10 týždňov)',
    E'Domáci program s minibandom a odporovou gumou, 3× týždenne, 30–45 min.\n1. Stabilita a technika (týždeň 1–3)\n2. Sila a kontrola (týždeň 4–7)\n3. Výkon a kondícia (týždeň 8–10)\nPomôcky: odporová guma, mini-band, podložka.',
    10, '{0,2,4}')
  returning id into v_plan;
  for w in select distinct workout, week, weekday from public.program_doma_fit order by week, weekday loop
    insert into public.plan_workouts (trainer_id, plan_id, week, weekday, position, name, notes)
    values (auth.uid(), v_plan, w.week, w.weekday, 0, (v_names ->> w.workout) || ' · týždeň ' || w.week, v_note)
    returning id into v_w;
    for r in select p.*, e.id as ex_id from public.program_doma_fit p
             join public.exercises e on e.trainer_id is null and e.name = p.exercise
             where p.workout = w.workout and p.week = w.week order by p.position loop
      insert into public.workout_exercises (trainer_id, workout_id, exercise_id, position, sets, reps, rest_sec, tempo, notes)
      values (auth.uid(), v_w, r.ex_id, r.position, r.sets, r.reps, r.rest_sec, r.tempo, r.notes);
    end loop;
  end loop;
  return v_plan;
end $$;
grant execute on function public.add_doma_fit_template() to authenticated;

-- =====================================================================
-- Materiály na predaj (PDF programy): tréner nahrá, sprístupní kupujúcim klientom
-- =====================================================================
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  path text not null,
  price_eur numeric(10,2),
  template_plan_id uuid references public.training_plans(id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.document_access (
  id uuid primary key default gen_random_uuid(),
  trainer_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  granted_at timestamptz not null default now(),
  unique (document_id, client_id)
);

create or replace function public.owns_document(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.documents where id = p_id and trainer_id = auth.uid())
$$;
create or replace function public.client_has_document(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.document_access where document_id = p_id and client_id = public.my_client_id())
$$;
create or replace function public.client_can_read_doc_path(p_path text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.documents d join public.document_access a on a.document_id = d.id
                 where d.path = p_path and a.client_id = public.my_client_id())
$$;

alter table public.documents enable row level security;
alter table public.document_access enable row level security;
drop policy if exists documents_trainer on public.documents;
create policy documents_trainer on public.documents for all
  using (trainer_id = auth.uid()) with check (trainer_id = auth.uid() and public.is_trainer());
drop policy if exists documents_client on public.documents;
create policy documents_client on public.documents for select using (public.client_has_document(id));
drop policy if exists document_access_trainer on public.document_access;
create policy document_access_trainer on public.document_access for all
  using (trainer_id = auth.uid())
  with check (trainer_id = auth.uid() and public.owns_client(client_id) and public.owns_document(document_id));
drop policy if exists document_access_client on public.document_access;
create policy document_access_client on public.document_access for select using (client_id = public.my_client_id());

revoke all on public.documents, public.document_access from anon;
grant select, insert, update, delete on public.documents, public.document_access to authenticated;
grant all on public.documents, public.document_access to service_role;

drop policy if exists media_client_docs on storage.objects;
create policy media_client_docs on storage.objects for select to authenticated
  using (bucket_id = 'media' and public.client_can_read_doc_path(name));
