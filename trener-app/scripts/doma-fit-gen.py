# Prepis programu DOMA FIT (str. 26–28, 39–41, 52–54) do SQL migrácie.
import sys
A = {
1:[("Air squat",3,"10",60),("Glute bridge",3,"10",60),("Reverse lunge",3,"8",60),("Butt kicks",3,"30 s",20),("Low plank",3,"25 s",45),("Bird dog",3,"8",60)],
2:[("Air squat",3,"12",60),("Glute bridge",3,"12",60),("Reverse lunge",3,"10",60),("Butt kicks",3,"35 s",20),("Low plank",3,"30 s",50),("Bird dog",3,"10",60)],
3:[("Squat double",3,"10",60),("Glute bridge banded",3,"10",60),("Reverse lunge double",3,"8",60),("Butt kicks",3,"40 s",20),("Low plank",3,"35 s",50),("Dead bug",3,"8",60)],
4:[("Squat double",3,"12",60),("Glute bridge banded",3,"12",60),("Reverse lunge double",3,"10",60),("Mountain climber",3,"30 s",20),("Low plank",3,"40 s",50),("Dead bug",3,"10",60)],
5:[("Squat double",4,"10",60),("Glute bridge banded",4,"10",60),("Reverse lunge double",4,"8",60),("Mountain climber",3,"35 s",20),("Low plank",3,"45 s",60),("Dead bug",3,"12",60)],
6:[("Bulgarian split squat",3,"8",60),("Squat pulses",3,"25 s",60),("Glute bridge single leg",3,"8",60),("Mountain climber",3,"40 s",20),("Low plank single leg",3,"20 s/stranu",50),("Side plank kneeling",3,"25 s/stranu",60)],
7:[("Bulgarian split squat",3,"10",60),("Squat pulses",3,"30 s",60),("Glute bridge single leg",3,"10",60),("Burpees",3,"30 s",20),("Low plank single leg",3,"25 s/stranu",50),("Side plank kneeling",3,"30 s/stranu",60)],
8:[("Bulgarian split squat",4,"8",60),("Squat pulses",3,"35 s",60),("Glute bridge single leg",4,"8",60),("Burpees",3,"35 s",20),("Low plank single leg",3,"25 s/stranu",45),("Side plank",3,"25 s/stranu",60)],
9:[("Step ups",3,"8",60),("Squat pulses",3,"40 s",60),("Lateral walk",3,"10",60),("Burpees",3,"40 s",20),("Shoulder taps",3,"8/stranu",50),("Side plank",3,"30 s/stranu",60)],
10:[("Step ups",3,"10",60),("Squat pulses",4,"30 s",60),("Lateral walk",3,"12",60),("Burpees",4,"40 s",20),("Shoulder taps",3,"10/stranu",50),("Side plank",3,"35 s/stranu",60)],
}
B = {
1:[("Seated row banded",3,"10",60),("Push up incline kneeling",3,"max",60),("Pull aparts banded",3,"10",60),("Lying shoulder press",3,"10",60),("Squat to jump",3,"30 s",20),("Bear hold",3,"30 s",60)],
2:[("Seated row banded",3,"12",60),("Push up incline kneeling",3,"max",60),("Pull aparts banded",3,"12",60),("Lying shoulder press",3,"12",60),("Squat to jump",3,"35 s",20),("Bear hold",3,"35 s",60)],
3:[("Seated row banded",4,"10",60),("Push up incline kneeling",4,"max",60),("Pull aparts banded",4,"10",60),("Lying shoulder press",3,"15",60),("Squat to jump",3,"40 s",20),("Bear hold",3,"40 s",60)],
4:[("Push up kneeling",3,"max",60),("Shoulder press banded",3,"10",60),("Chest press mini-band",3,"10",60),("Bicep curl banded",3,"10",60),("Squat to jump",3,"45 s",25),("Bear hold",3,"40 s",50)],
5:[("Push up kneeling",3,"max",60),("Shoulder press banded",3,"12",60),("Chest press mini-band",3,"12",60),("Bicep curl banded",3,"12",60),("Jumping jacks",3,"35 s",20),("High plank to toes",3,"30 s",60)],
6:[("Push up kneeling",3,"max",60),("Shoulder press banded",4,"10",60),("Chest press mini-band",4,"10",60),("Bicep curl banded",3,"15",60),("Jumping jacks",3,"40 s",20),("High plank to toes",3,"35 s",60)],
7:[("Push up incline",3,"max",60),("Front raise banded",3,"10",60),("Y raises",3,"10",60),("Tricep extension banded",3,"10",60),("Jumping jacks",3,"45 s",25),("High plank to toes",3,"35 s",50)],
8:[("Push up incline",3,"max",60),("Front raise banded",3,"12",60),("Y raises",3,"12",60),("Tricep extension banded",3,"12",60),("Lunge jumps",3,"35 s",20),("Mountain climber",3,"8",50)],
9:[("Push up incline",3,"max",60),("Front raise banded",4,"10",60),("Y raises",4,"10",60),("Tricep extension banded",4,"10",60),("Lunge jumps",3,"40 s",20),("Mountain climber",3,"10",50)],
10:[("Push up incline",3,"max",60),("Front raise banded",4,"12",60),("Y raises",4,"12",60),("Tricep extension banded",4,"12",60),("Lunge jumps",3,"45 s",25),("Mountain climber",3,"12",50)],
}
C = {
1:[("Squat banded",3,"10",60),("Romanian deadlift banded",3,"10",60),("Forward lunge",3,"8",60),("Seated row banded",3,"8",60),("Sprint",3,"30 s",25),("Plank jacks",3,"30 s",25)],
2:[("Squat banded",3,"12",60),("Romanian deadlift banded",3,"12",60),("Forward lunge",3,"10",60),("Seated row banded",3,"10",60),("Sprint",3,"35 s",25),("Plank jacks",3,"35 s",25)],
3:[("Squat banded",4,"10",60),("Romanian deadlift banded",4,"10",60),("Forward lunge",3,"12",60),("Seated row banded",3,"12",60),("Sprint",3,"40 s",25),("Plank jacks",3,"40 s",25)],
4:[("Squat to calves",3,"10",60),("Sumo squat banded",3,"10",60),("Reverse lunge to kick",3,"8",60),("Seated row banded",3,"15",60),("Lateral raises banded",3,"8",60),("Ab crunch standing",3,"30 s",25)],
5:[("Squat to calves",3,"12",60),("Sumo squat banded",3,"12",60),("Reverse lunge to kick",3,"10",60),("Seated row banded",4,"8",60),("Lateral raises banded",3,"10",60),("Ab crunch standing",3,"35 s",25)],
6:[("Squat to calves",4,"10",60),("Sumo squat banded",4,"10",60),("Reverse lunge to kick",3,"12",60),("Seated row banded",4,"10",60),("Lateral raises banded",3,"12",60),("Ab crunch standing",3,"40 s",25)],
7:[("Bulgarian split squat double",3,"8",60),("Sumo squat banded",4,"12",60),("Reverse lunge to kick",4,"8",60),("Seated row banded",4,"12",60),("Squat jump variation",3,"30 s",25),("Plank jacks",3,"40 s",25)],
8:[("Bulgarian split squat double",3,"10",60),("Front raise banded",3,"10",60),("Squat jump variation",3,"35 s",25),("Front kicks",3,"30 s",25),("Plank jacks",3,"45 s",25),("Hollow hold",3,"30 s",60)],
9:[("Bulgarian split squat double",4,"8",60),("Front raise banded",3,"12",60),("Squat jump variation",3,"40 s",25),("Front kicks",3,"35 s",25),("Plank jacks",3,"45 s",25),("Hollow hold",3,"35 s",60)],
10:[("Bulgarian split squat double",4,"10",60),("Front raise banded",3,"15",60),("Squat jump variation",4,"40 s",25),("Front kicks",3,"40 s",25),("Plank jacks",4,"45 s",25),("Hollow hold",3,"35 s",50)],
}
# meta: partia, vybavenie, tempo, dýchanie
SLOW = ("3-1", "nádych dole / výdych hore")
META = {
"Air squat":("nohy","vlastná váha")+SLOW, "Glute bridge":("zadok","vlastná váha")+SLOW, "Reverse lunge":("nohy","vlastná váha")+SLOW,
"Butt kicks":("kardio","vlastná váha",None,"plynulé a pravidelné"), "Low plank":("stred tela","vlastná váha",None,"plynulé a pravidelné"),
"Bird dog":("stred tela","vlastná váha","2-2","nádych dole / výdych hore"), "Squat double":("nohy","vlastná váha")+SLOW,
"Glute bridge banded":("zadok","minibandy")+SLOW, "Reverse lunge double":("nohy","vlastná váha")+SLOW, "Dead bug":("stred tela","vlastná váha","2-2","nádych dole / výdych hore"),
"Mountain climber":("kardio","vlastná váha",None,"plynulé a pravidelné"), "Bulgarian split squat":("nohy","vlastná váha")+SLOW,
"Squat pulses":("nohy","vlastná váha","2-1","nádych dole / výdych hore"), "Glute bridge single leg":("zadok","vlastná váha")+SLOW,
"Low plank single leg":("stred tela","vlastná váha",None,"plynulé a pravidelné"), "Side plank kneeling":("stred tela","vlastná váha",None,"plynulé a pravidelné"),
"Burpees":("celé telo","vlastná váha",None,"plynulé a pravidelné"), "Side plank":("stred tela","vlastná váha",None,"plynulé a pravidelné"),
"Step ups":("nohy","vlastná váha")+SLOW, "Lateral walk":("zadok","minibandy",None,"plynulé a pravidelné"), "Shoulder taps":("stred tela","vlastná váha",None,"plynulé a pravidelné"),
"Seated row banded":("chrbát","odporová guma")+SLOW, "Push up incline kneeling":("hrudník","vlastná váha")+SLOW, "Pull aparts banded":("ramená","odporová guma")+SLOW,
"Lying shoulder press":("ramená","odporová guma")+SLOW, "Squat to jump":("kardio","vlastná váha",None,"plynulé a pravidelné"), "Bear hold":("stred tela","vlastná váha",None,"plynulé a pravidelné"),
"Push up kneeling":("hrudník","vlastná váha")+SLOW, "Shoulder press banded":("ramená","odporová guma")+SLOW, "Chest press mini-band":("hrudník","minibandy")+SLOW,
"Bicep curl banded":("biceps","odporová guma")+SLOW, "Jumping jacks":("kardio","vlastná váha",None,"plynulé a pravidelné"), "High plank to toes":("stred tela","vlastná váha",None,"plynulé a pravidelné"),
"Push up incline":("hrudník","vlastná váha")+SLOW, "Front raise banded":("ramená","odporová guma")+SLOW, "Y raises":("ramená","vlastná váha")+SLOW,
"Tricep extension banded":("triceps","odporová guma")+SLOW, "Lunge jumps":("kardio","vlastná váha",None,"plynulé a pravidelné"),
"Squat banded":("nohy","minibandy")+SLOW, "Romanian deadlift banded":("zadná strana stehien","odporová guma")+SLOW, "Forward lunge":("nohy","vlastná váha")+SLOW,
"Sprint":("kardio","vlastná váha",None,"plynulé a pravidelné"), "Plank jacks":("kardio","vlastná váha",None,"plynulé a pravidelné"),
"Squat to calves":("nohy","vlastná váha")+SLOW, "Sumo squat banded":("nohy","minibandy")+SLOW, "Reverse lunge to kick":("nohy","vlastná váha")+SLOW,
"Lateral raises banded":("ramená","odporová guma")+SLOW, "Ab crunch standing":("stred tela","vlastná váha",None,"plynulé a pravidelné"),
"Bulgarian split squat double":("nohy","vlastná váha")+SLOW, "Squat jump variation":("kardio","vlastná váha",None,"plynulé a pravidelné"),
"Front kicks":("kardio","vlastná váha",None,"plynulé a pravidelné"), "Hollow hold":("stred tela","vlastná váha",None,"plynulé a pravidelné"),
}
used = {n for d in (A,B,C) for w in d.values() for (n,*_) in w}
missing = used - set(META)
assert not missing, missing
q = lambda s: "null" if s is None else "'" + s.replace("'", "''") + "'"
def instr(n):
    t = META[n][2]
    pre = ("Tempo " + t.replace("-", " s dole, ") + " s hore. ") if t else ""
    return pre + "Dýchanie: " + META[n][3] + "."
ex_rows = ",\n  ".join("(%s, %s, %s, %s)" % (q(n), q(META[n][0]), q(META[n][1]), q(instr(n))) for n in sorted(used))
rows = []
for letter, d, wd in (("A",A,0),("B",B,2),("C",C,4)):
    for wk, lst in d.items():
        for pos,(n,sets,reps,rest) in enumerate(lst):
            tempo = META[n][2]
            note = "Dýchanie: " + META[n][3] + "." + (" Každá strana." if "stranu" in reps else "")
            rows.append(f"('{letter}',{wk},{wd},{pos},{q(n)},{sets},{q(reps.replace('/stranu','').strip() if 'max' not in reps else 'max')},{rest},{q(tempo)},{q(note)})")
sql = f"""-- =====================================================================
-- Program DOMA FIT (10 týždňov, tréningy A/B/C) a predávané materiály (PDF)
-- =====================================================================

-- cviky programu (spoločná knižnica, iba chýbajúce)
insert into public.exercises (name, muscle_group, equipment, instructions)
select v.name, v.mg, v.eq, v.instr from (values
  {ex_rows}
) as v(name, mg, eq, instr)
where not exists (select 1 from public.exercises e where e.trainer_id is null and e.name = v.name);

create table if not exists public.program_doma_fit (
  workout text, week int, weekday int, position int, exercise text, sets int, reps text, rest_sec int, tempo text, notes text
);
truncate public.program_doma_fit;
insert into public.program_doma_fit values
{",\n".join(rows)};
revoke all on public.program_doma_fit from anon, authenticated;

-- vytvorí šablónu DOMA FIT pre prihláseného trénera
create or replace function public.add_doma_fit_template() returns uuid
language plpgsql security definer set search_path = public as $$
declare v_plan uuid; v_w uuid; r record; w record;
  v_names constant jsonb := '{{"A": "Tréning A – spodná časť + core", "B": "Tréning B – horná časť + core", "C": "Tréning C – full body"}}';
  v_note constant text := 'Rozcvička 3–5 min (mobilita, aktivácia). Cviky pomaly a kontrolovane, dýchaj nosom do brucha. Prechod medzi cvikmi 60–90 s. Na záver strečing 45–60 s a dýchacie cvičenie v ľahu 3 min (4 s nádych nosom, 4 s výdych ústami).';
begin
  if not public.is_trainer() then raise exception 'Iba pre trénera.'; end if;
  if exists (select 1 from public.training_plans where trainer_id = auth.uid() and is_template and name like 'DOMA FIT%') then
    raise exception 'Šablóna DOMA FIT už existuje v knižnici.';
  end if;
  insert into public.training_plans (trainer_id, is_template, name, description, weeks, training_days)
  values (auth.uid(), true, 'DOMA FIT – domáci program (10 týždňov)',
    E'Domáci program s minibandom a odporovou gumou, 3× týždenne, 30–45 min.\\n1. Stabilita a technika (týždeň 1–3)\\n2. Sila a kontrola (týždeň 4–7)\\n3. Výkon a kondícia (týždeň 8–10)\\nPomôcky: odporová guma, mini-band, podložka.',
    10, '{{0,2,4}}')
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
"""
open(sys.argv[1], 'w').write(sql)
print(len(rows), "riadkov,", len(used), "cvikov")
