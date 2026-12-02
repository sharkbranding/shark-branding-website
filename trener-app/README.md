# Tréner – aplikácia pre osobného trénera

Slovenská webová aplikácia na správu klientov, individuálnych tréningových plánov, jedálničkov, check-inov, pokroku, termínov a platieb. Funguje pre osobné tréningy aj online koučing.

- **Tréner** (počítač aj mobil): Prehľad · Klienti · Kalendár · Knižnica · Správy · Platby
- **Klient** (mobilná zóna): dnešný tréning, jedlá, termín, check-in, zápis tréningu, recepty, pokrok, správy

Technológie: React + Vite (TypeScript) na **Netlify**, databáza, prihlasovanie a súkromné úložisko v **Supabase**. Prístup k dátam sa kontroluje na serveri cez Row Level Security (RLS).

## Inštalácia

### 1. Supabase

1. Vytvorte projekt na [supabase.com](https://supabase.com).
2. Spustite migrácie v poradí podľa názvu (SQL Editor, alebo `supabase link` + `supabase db push`):
   ```
   supabase/migrations/20261201000001_schema.sql      – tabuľky
   supabase/migrations/20261201000002_security.sql    – RLS, triggery, vytváranie profilov
   supabase/migrations/20261201000003_functions.sql   – kopírovanie, presuny, prepočty
   supabase/migrations/20261201000004_storage.sql     – súkromný bucket „media“
   supabase/migrations/20261201000005_library.sql     – spoločná knižnica cvikov a potravín
   supabase/migrations/20261201000006_demo.sql        – funkcie pre ukážkové dáta
   supabase/migrations/20261201000007_realtime.sql    – správy v reálnom čase
   ```
3. **Authentication → URL Configuration**: *Site URL* = adresa na Netlify, do *Redirect URLs* pridajte `https://VASA-ADRESA/nastavit-heslo`.
4. Pre ostrú prevádzku nastavte vlastné SMTP (Authentication → Emails), aby odchádzali pozvánky klientom. Šablóny e-mailov môžete preložiť do slovenčiny.
5. Ak nechcete, aby sa mohli registrovať ďalší tréneri, po vytvorení svojho účtu vypnite *Allow new users to sign up* (pozvánky klientom fungujú aj tak).

### 2. Netlify

1. Pripojte repozitár, **Base directory** nastavte na `trener-app` (zvyšok je v `netlify.toml`).
2. Premenné prostredia (Site settings → Environment variables):

   | Premenná | Hodnota | Kde sa používa |
   |---|---|---|
   | `VITE_SUPABASE_URL` | URL projektu | frontend |
   | `VITE_SUPABASE_ANON_KEY` | anon (verejný) kľúč | frontend |
   | `SUPABASE_URL` | URL projektu | funkcia pozvánok |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role kľúč – **tajný** | iba funkcia `invite-client` |
   | `SITE_URL` | napr. `https://trener.netlify.app` | odkaz v pozvánke |

   Service role kľúč nikdy nedávajte do premennej s prefixom `VITE_`.

### 3. Ukážkové dáta (voliteľné)

```bash
cd trener-app
npm install
SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… npm run seed:demo
```

Vytvorí účty (heslo `Demo1234!`, zmeníte cez `DEMO_PASSWORD`):

| Účet | Čo obsahuje |
|---|---|
| `trener@demo.sk` | tréner so šablónami plánov a jedálnička, receptami, šablónami správ |
| `peter@demo.sk` | **osobné tréningy** – balík 10 tréningov, termíny (aj neúčasť), platby, plán so zápismi; bez jedálnička a check-inov. K tomu klient Martin Kováč (bez účtu, pozastavený, neuhradená platba). |
| `jana@demo.sk` | **online koučing** – plán horná/dolná, zverejnený jedálniček (tréningový a voľný deň), 4 check-iny (posledný čaká na vyhodnotenie), alergia na orechy, 2 vynechané tréningy, neprečítané správy. K tomu klientka Lucia Bieliková (bez účtu, oneskorený check-in, plán končí). |

Všetky dátumy sú relatívne k dňu spustenia, takže prehľad trénera má hneď čo zobraziť.

### Lokálny vývoj

```bash
cp .env.example .env.local   # doplňte VITE_SUPABASE_URL a VITE_SUPABASE_ANON_KEY
npm install
npm run dev                  # http://localhost:5173
npx netlify dev              # ak chcete skúšať aj funkciu pozvánok
```

## Ako to funguje

### Účty a prístup
- Tréner sa registruje sám (`/registracia`), klient dostane pozvánku e-mailom. Pozvánku posiela Netlify funkcia `netlify/functions/invite-client.ts`: overí trénera, overí, že klient mu patrí, vytvorí účet a sprístupní vstupný dotazník.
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
npm run test:db   # RLS a databázové funkcie na skutočnom PostgreSQL (potrebuje lokálny PostgreSQL 15+)
npm run test:ui   # UI v prehliadači (Playwright) proti napodobenému Supabase API
```

Overené testami:
- **každý klient má prístup iba k svojim údajom** – pre 3 klientov dvoch trénerov a všetky tabuľky s údajmi klienta, vrátane úložiska; tréner nevidí ani nemôže meniť klientov iného trénera; anonymný používateľ nevidí nič; vypnutý modul a nezverejnený plán sú pre klienta skryté,
- **tréner upraví budúci týždeň** – zmena zadania aj presun týždňa; odcvičené tréningy ostanú na mieste a ich pôvodné zadanie zostane v zázname,
- **prepočet jedálnička po zmene gramáže** – v logike aj v prehliadači (jedlo aj deň sa prepočítajú hneď, uloží sa nová gramáž, prepnutie surové/pripravené),
- celý postup: založenie klienta → pozvánka a dotazník → plán zo šablóny + úpravy → zverejnenie → jedálniček → zápis tréningu klientom → check-in → vyhodnotenie trénerom,
- odpočet z balíka pri zmene stavu termínu, kopírovanie šablón a dní.

`npm run test:db` používa `test/db/supabase-shim.sql`, ktorý napodobňuje schémy `auth` a `storage` zo Supabase.
