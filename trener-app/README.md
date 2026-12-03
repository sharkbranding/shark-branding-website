# Mario · mobilná aplikácia osobného trénera

Mobilná aplikácia (PWA – inštaluje sa na plochu telefónu, beží na celej obrazovke ako bežná aplikácia) pre trénera **Maria** a jeho klientov: klienti, tréningové plány, jedálničky, check-iny, pokrok, termíny, balíky, platby a správy. Funguje aj na počítači, kde je pohodlnejšia tvorba plánov.

Beží na **Netlify** (aplikácia) a **Supabase** (databáza, prihlasovanie, súkromné fotky a videá).

## Spustenie – bez programovania

### 1. Supabase (asi 3 minúty)
1. Na [supabase.com](https://supabase.com) vytvor nový projekt.
2. Otvor **SQL Editor → New query**, vlož celý obsah súboru **`trener-app/supabase/setup.sql`** a klikni **Run**. To je celé nastavenie databázy.
3. V **Project Settings → API** si nechaj otvorené: *Project URL*, kľúč *anon public* a kľúč *service_role* (ten je tajný).

### 2. Netlify (asi 3 minúty)
1. **Add new site → Import an existing project → GitHub** a vyber tento repozitár.
2. Do poľa **Base directory** napíš `trener-app` (ostatné sa nastaví samo zo súboru `netlify.toml`).
3. Do **Environment variables** pridaj tri hodnoty zo Supabase:

   | Názov | Hodnota |
   |---|---|
   | `SUPABASE_URL` | Project URL |
   | `SUPABASE_ANON_KEY` | anon public |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role (tajný – vidí ho iba server) |

   (Ak namiesto toho na Netlify pripojíš rozšírenie *Supabase*, aplikácia vie použiť aj ním nastavené premenné.)
4. **Deploy**. Hotovo.

### 3. Prvé spustenie
1. V Supabase v **Authentication → URL Configuration** nastav *Site URL* na adresu z Netlify a do *Redirect URLs* pridaj `https://TVOJA-ADRESA/nastavit-heslo` (aby fungovali pozvánky klientom).
2. Otvor aplikáciu – prihlasovacia obrazovka ponúkne **Prvé spustenie**. Prvý vytvorený účet je automaticky tréner (Mario). Každý ďalší sa už trénerom stať nemôže.
3. Voliteľne: **Nastavenia → Nahrať ukážkové dáta**. Pridá oddelené ukážky pre osobné tréningy (Peter) a online koučing (Jana); do klientskej zóny sa dá prihlásiť ako `peter@demo.sk` / `jana@demo.sk`, heslo `Demo1234!`.
4. Na telefóne otvor adresu a zvoľ **Pridať na plochu** (iPhone: Safari → Zdieľať; Android: Inštalovať aplikáciu).

Pre ostrú prevádzku odporúčame v Supabase nastaviť vlastné SMTP (Authentication → Emails), lebo bezplatné odosielanie e-mailov má nízky limit.

Pre vývojárov: migrácie sú aj jednotlivo v `supabase/migrations/` (`setup.sql` sa z nich generuje cez `npm run build:sql`), lokálne spustenie `npm install && npm run dev` s premennými z `.env.example`, ukážkové dáta aj cez `npm run seed:demo`. Meno trénera v aplikácii sa dá zmeniť premennou `VITE_BRAND_NAME`.

## Ako to funguje

### Účty a prístup
- Prvý účet je tréner, klient dostane pozvánku e-mailom. Pozvánku posiela Netlify funkcia `netlify/functions/invite-client.ts`: overí trénera, overí, že klient mu patrí, vytvorí účet a sprístupní vstupný dotazník.
- Klienta je možné založiť aj bez pozvánky (napr. osobné tréningy bez aplikácie).
- RLS: tréner vidí iba riadky s `trainer_id = auth.uid()` a pri zápise sa kontroluje aj vlastníctvo nadradeného záznamu (klient, plán, deň…). Klient vidí iba vlastné riadky, **zverejnené** plány a iba **sprístupnené moduly** – aj vypnutý modul je skrytý priamo v databáze.
- Interné poznámky (`client_notes`) a platby sú len pre trénera. Klient nemôže meniť odpoveď trénera pri check-ine ani zadanie tréningu.
- Fotografie a videá sú v súkromnom buckete `media` (`{tréner}/{klient}/…`), zobrazujú sa cez dočasné podpísané odkazy.

### Tréningové plány
- Plán od začiatku alebo zo šablóny; priradenie šablóny vytvorí samostatnú kópiu (`copy_training_plan`).
- Týždne → tréningové dni → cviky so sériami, opakovaniami, záťažou, pauzou, tempom, RPE/RIR, technikou, videom a náhradným cvikom. Supersérie a okruhy cez skupinu.
- Kopírovanie cviku, dňa (`copy_workout`), týždňa (`copy_week`) aj celého plánu; uloženie ako šablóna.
- Presun tréningu / týždňa / zvyšku plánu (`shift_workouts`) – odcvičené tréningy sa nepresúvajú.
- Pri zápise tréningu sa uloží **snímka pôvodného zadania** (`workout_logs.prescription`), takže úpravy budúcich tréningov nemenia históriu.
- Pri úprave sa zobrazuje posledný zaznamenaný výkon klienta pri cviku a jeho komentár.
- Koncept → klientsky náhľad → zverejnenie.

### Jedálničky
- Konkrétne jedlá po dňoch, iba denné ciele, alebo oboje; rozdielne ciele pre tréningový a voľný deň.
- Potraviny na 100 g alebo na porciu, hodnoty pre surový alebo pripravený stav a pomer po príprave – položka môže byť zadaná surová aj pripravená a prepočíta sa.
- Po zmene gramáže sa okamžite prepočíta jedlo aj deň. Chýbajúce údaje označia súčet ako **neúplný**.
- Pri výbere suroviny alebo náhrady upozornenie na alergény a intolerancie z profilu klienta.
- Kopírovanie jedál a dní, zmena veľkosti porcie, recepty z knižnice, nákupný zoznam na zvolené dni.

### Check-iny, upozornenia, kalendár, platby
- Deň a frekvencia check-inu, zapnuté položky (hmotnosť, obvody, fotky, tréningy, jedálniček, energia, hlad, spánok, stres, regenerácia) a vlastné otázky.
- Vyhodnotenie: aktuálny vs. predošlý check-in, trend hmotnosti a obvodov, splnené tréningy, vývoj výkonu, odpoveď (aj zo šablóny), interná poznámka, priamy odkaz na úpravu plánu.
- Pravidlá upozornení si tréner nastaví (vynechané tréningy za sebou, oneskorený check-in, koniec plánu, dochádzajúci balík, platby po splatnosti). Upozornenia iba informujú, o zmene plánu rozhoduje tréner.
- Termíny: naplánovaný / absolvovaný / zrušený / presunutý / neúčasť. Absolvovaný sa odpočíta z balíka, oprava stavu odpočet vráti, pri zrušení a neúčasti rozhoduje tréner (trigger `appointment_deduction`, prehľad `package_usage`).
- Platby v eurách s obdobím alebo balíkom, splatnosťou, stavom a dátumom úhrady; mesačný prehľad zaplatených a neuhradených súm.
- Správy v reálnom čase, komentáre k tréningu, cviku a check-inu, pripomienky (termín, check-in, obnova spolupráce), šablóny správ s úpravou pred odoslaním.

## Testy

```bash
npm test          # logika výživy, check-inov, upozornení (Vitest)
npm run test:db   # RLS a databázové funkcie na skutočnom PostgreSQL – aplikuje presne supabase/setup.sql
npm run test:ui   # UI v prehliadači (Playwright) proti napodobenému Supabase API
```

Overené testami:
- **každý klient má prístup iba k svojim údajom** – pre 3 klientov dvoch trénerov a všetky tabuľky s údajmi klienta, vrátane úložiska; tréner nevidí ani nemôže meniť klientov iného trénera; anonymný používateľ nevidí nič; vypnutý modul a nezverejnený plán sú pre klienta skryté,
- **tréner upraví budúci týždeň** – zmena zadania aj presun týždňa; odcvičené tréningy ostanú na mieste a ich pôvodné zadanie zostane v zázname,
- **prepočet jedálnička po zmene gramáže** – v logike aj v prehliadači (jedlo aj deň sa prepočítajú hneď, uloží sa nová gramáž, prepnutie surové/pripravené),
- celý postup: založenie klienta → pozvánka a dotazník → plán zo šablóny + úpravy → zverejnenie → jedálniček → zápis tréningu klientom → check-in → vyhodnotenie trénerom,
- odpočet z balíka pri zmene stavu termínu, kopírovanie šablón a dní.

`npm run test:db` používa `test/db/supabase-shim.sql`, ktorý napodobňuje schémy `auth` a `storage` zo Supabase.
