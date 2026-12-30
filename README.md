# Apex League Soccer (ALS)

DLS janridan ilhomlangan **original** mobil futbol o'yini. Nomi, dizayni, ranglari, grafikasi va futbolchilar bazasi o'zimizniki: DLS aktivlari, logotipi, musiqasi yoki reytinglari ishlatilmagan.

```
ALS/
├── backend/   FastAPI + SQLite + Pydantic (Python venv)
│   ├── app/als_rules.json  BARCHA raqamli qoidalar (mobile/src/shared/als_rules.json ga aynan nusxa)
│   ├── app/rules.py        daraja, karta, statlar, narxlar, sxemalar, afsonalar rotatsiyasi, season yo'li
│   ├── app/main.py         API: tarkib/sxema, LIVE TRANSFERS (5 kishi), Scouts/Agents, kuchaytirish ($|olmos), o'yin, liga, AP yo'li
│   ├── app/db.py           SQLite sxema va CSV'dan seed (ALS_DATASET)
│   ├── data/real/          haqiqiy ismlar + taxminiy reytinglar (faqat lokal demo)
│   ├── data/fictional/     to'qima futbolchilar va afsonalar
│   ├── tools/              build_real_players.py, generate_fictional_players.py
│   └── tests/test_als.py   76 ta test
├── mobile/    Expo SDK 58 + React Native 0.88 + TypeScript + Expo Router
│   ├── src/app/            (tabs)/index (Hub), squad (Tarkib), market (LIVE TRANSFERS), rewards (Season), settings;
│   │                       league, match, player/[id]
│   ├── src/shared/rules.ts backend bilan bir xil formulalar (+4, karta, stat, autoLineup)
│   ├── src/components/     PlayerCard, PlayerSpriteAnimator, ui
│   ├── src/game/           core (fizika), actions (zarba/pas/olish), ai (futbolchilar aqli), engine (o'yin oqimi), Stadium, ControlPad, Celebration (6 xil)
│   ├── src/game3d/         3D o'yin (three.js, WebView ichida): world (sahna, kamera), body (futbolchi), pose (harakat), stadium, Match3D (ekran va tugmalar)
│   ├── src/i18n/           9 til: uz, en, ru, de, pt, fr, es, zh, ja
│   ├── assets/sprites/     sprite sheet'lar (home/away/legend) + manifest.json
│   └── scripts/            sim-test.ts, rules-test.ts, node-hooks.mjs
├── tools/sprites/make_sprites.py   sprite'larni lokal chizadi va sprite-gen recolor bilan ranglaydi
└── .claude/agents/         Claude Code Game Studios'dan olingan 6 ta agent (hook'larsiz)
```

## O'yin qoidalari (app/als_rules.json + app/rules.py, mobile'da shared/rules.ts)

| Qoida | Amalga oshirilishi |
|---|---|
| Bazaviy daraja | manba 60–70 o'zgarmaydi, 70 dan yuqorisi **+4** (Haaland 86 → 90, Antony 80 → 84) |
| Kuchaytirish | maksimal **+10** (Antony: +3 → 87, +10 → 94); dollar ($) yoki olmos bilan |
| Karta rangi | 60–69 qizil, 70–79 olive, 80+ ko'k‑yashil; +10 da har qanday karta ★ oladi |
| Qora karta | faqat ALS bazasi **80–90** bo'lib +10 ga yetganda: qora + ★ |
| Statlar | SPE/ACC/STA/STR/CON/PAS/SHO/TAC; `min(150, (v*(100+5*level)+50)//100)` backend va frontend'da bir xil |
| Afsonalar | hammasi **80+**; har **55 kunda** 3 ta: 1 hujumchi, 1 markaziy yarimhimoyachi, 1 himoyachi; doim **1 mashhur + 2 o'rtacha** |
| Narxlar | oddiy futbolchi `(base-55)^2*8`; afsona hech qachon shu reytingdagi oddiydan arzon emas (mashhur ≥ 15000, o'rtacha ≥ 8000) |
| Valyuta | **dollar ($)** (boshida $3,000) va **olmos** (20) |
| O'yin mukofoti | g'alaba $600 / durang $300 / mag'lubiyat $120 + gol uchun $20 (5 tagacha); AP 100/60/30; tezkor o'yin to'liq mukofoti kuniga 10 ta |
| Liga | 8 jamoa, 14 tur (uyda va mehmonda), o'yinlar jadvali; g'alaba **+3 ochko**; chempion $5,000 + **50 olmos**, 2‑o'rin $3,000, 3‑o'rin $2,000 |
| Kubok | 16 jamoa, 4 bosqich, bitta mag'lubiyat bilan chiqib ketiladi; durangda penaltilar seriyasini foydalanuvchi o'zi o'ynaydi (o'zi tepadi va darvozabonni sakratadi); g'olibga $4,000 + **40 olmos** |
| Qidiruv | istalgan futbolchi (afsonalardan tashqari), narxi bozordagidan 30% qimmat |
| Ko'chirish kodi | Sozlamalarda bir martalik kod olinadi; boshqa telefonda kiritilsa klub o'sha yerga o'tadi |
| Natija tekshiruvi | hisob 0–15; g'alaba yoki durang o'yin boshlanganidan 90 soniya o'tmasdan qabul qilinmaydi |
| LIVE TRANSFERS | har o'yindan keyin **5 futbolchi**: 1 hujumchi, 2 markaziy, 1 himoyachi, 1 GK; reytinglar past/o'rta/yuqori aralash |
| Scouts ($) | Oddiy $1,500 (60–74), Noyob $5,000 (72–82), Afsonaviy $15,000 (80–90); pozitsiya guruhini tanlash mumkin |
| Agents (olmos) | Oddiy 10 (66–76), Noyob 30 (76–84), Afsonaviy 80 (84–90); karta ochilish animatsiyasi |
| AP yo'li | 20 bosqich × 200 AP; $, olmos; 10 va 15‑bosqich o'rtacha legenda, 20‑bosqich mashhur legenda (bor bo'lsa 40 olmos); har 55 kunda noldan |
| Boshqaruv | o'yin **landscape**: chapda joystick; **A** ushlab turib kuch yig'iladi, qo'yib yuborilsa zarba (to'psiz: sirpanib olish), **B** qisqa bosilsa oyoqqa pas, ushlansa bo'sh joyga pas (to'psiz, ushlab tursa: pressing), **C** oshirma pas (to'psiz: o'yinchi almashtirish). To'p kelguncha bosilsa, birinchi tegishdayoq bajariladi |
| Chempionat | Liga ekranida "Chempionatni tanlash": Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Süper Lig (har birida 7 haqiqiy klub, raqiblar o'z klubi futbolchilari bilan). Almashtirilganda jadval 1-turdan boshlanadi; +3 ochko, $, chempionga olmos, AP va 5 kishilik bozor hamma ligada bir xil. API: `GET /leagues`, `POST /league/select` |
| Rasm | bazadagi 287 futbolchining (257 faol + 30 legenda) hammasi haqiqiy va rasmi bor; rasmlar Wikimedia Commons'dan erkin litsenziyalar (CC BY, CC BY-SA, CC0, public domain) bilan olingan: `tools/fetch_wiki_photos.py` (Pillow kerak), mualliflar `data/photos/ATTRIBUTION.csv` va ilovadagi Sozlamalar → Rasm mualliflari. Qo'shimcha: `backend/data/photos/` ga `<ism-slug>.jpg` (masalan `erling-haaland.jpg`, `kylian-mbappe.png`) yoki `<id>.png` qo'ying; CSV `photo` ustuni ham ishlaydi. Ro'yxat: `.venv\Scripts\python tools\photo_report.py` → `data/photos/rasmlar_royxati.csv`. Yangi rasmdan keyin `POST /photos-status/rescan` (yoki serverni qayta ishga tushirish). Rasm yo'q yoki buzuq bo'lsa futbolchi soyasi ko'rinadi. Faqat litsenziyali rasmlar |

Rotatsiya 2026‑01‑01 (UTC) dan hisoblanadi: `GET /legends/current?at=2027-02-01T00:00:00Z`.

### Futbolchilar bazasi: real yoki to'qima

`ALS_DATASET=real` (standart) haqiqiy ismlar va **taxminiy** reytinglar (rasmiy DLS qiymatlari emas), `ALS_DATASET=fictional` to'liq to'qima baza. Haqiqiy ism, yuz va reytinglar litsenziyalangan ma'lumot: real baza faqat lokal demo uchun, do'konga chiqarish uchun litsenziya yoki `fictional` kerak. Yuz o'rniga original piksel sprite'lar ishlatiladi.

```powershell
$env:ALS_DATASET='fictional'; .venv\Scripts\python -m uvicorn app.main:app --host 0.0.0.0 --port 8010
```

Har dataset o'z bazasiga yoziladi (`als3_real.sqlite3`, `als3_fictional.sqlite3`).
Real baza: Top‑5 liga va Turkiya Superligasi (Galatasaray, Fenerbahçe, Beşiktaş, Trabzonspor...) 257 haqiqiy futbolchi, o'rtamiyona va rotatsiya o'yinchilari bilan; to'qima akademiya yo'q, boshlang'ich tarkib eng past reytingli haqiqiy futbolchilardan tuziladi. CSV o'zgarsa shu faylni o'chiring.

### Sprite'lar

`sprite-gen` AI bilan chizish uchun pullik kalit talab qiladi (OpenAI/xAI/Gemini va h.k.), shuning uchun sprite'lar lokal chiziladi:

```powershell
cd C:\Users\ZETTpro\Desktop\ALS
external\sprite-gen\.venv\Scripts\python tools\sprites\make_sprites.py
```

Menyu uchun harakatlar (`player_moves`): idle, walk, sprint, dribble, shoot, tackle. O'yin ichida (`player_match`, 128x128): idle, walk, sprint, shoot, tackle, dive, header, throw, cheer. Nishonlash: knee_slide, jump, arms_wide, team, corner_flag, backflip. AI sprite'lar kerak bo'lsa, kalitni o'zingiz muhit o'zgaruvchisi qilib kiritasiz (mobile kodiga yozilmaydi).

### Claude Code Game Studios

Repo `external/` da o'qib chiqildi; uning hook'lari va settings.json o'rnatilmadi (ular har bir buyruqqa aralashadi). Faqat economy-designer, systems-designer, game-designer, localization-lead, ux-designer, qa-lead agentlari `.claude/agents/` ga ko'chirildi. Ular bilan qilingan ko'rik topilmalari tuzatildi: afsona narxlari, gol mukofoti cheklovi, tezkor o'yin limiti, parallel so'rovlarda balans himoyasi, 9 tildagi tarjima xatolari.

## Ishga tushirish (Windows, PowerShell)

Kompyuterning Wi‑Fi LAN IP manzilini (`<KOMPYUTER_IP>`, masalan 192.168.1.x) `ipconfig` bilan toping. IP o'zgarsa `ipconfig` bilan toping va `mobile/.env` hamda `mobile/eas.json` dagi manzilni yangilang.

### 1. Backend (port 8010)

```powershell
cd C:\Users\ZETTpro\Desktop\ALS\backend
.venv\Scripts\python -m uvicorn app.main:app --host 0.0.0.0 --port 8010
```

- Tekshirish: http://<KOMPYUTER_IP>:8010/health va Swagger: http://<KOMPYUTER_IP>:8010/docs
- To'xtatish: terminalda `Ctrl+C`.
- Port bandligini tekshirish: `netstat -ano | findstr :8010`
- Testlar: `.venv\Scripts\python -m pytest -q`
- Birinchi marta (venv yo'q bo'lsa): `python -m venv .venv` keyin `.venv\Scripts\python -m pip install -r requirements.txt`

### 2. Mobile / Metro (port 8081)

```powershell
cd C:\Users\ZETTpro\Desktop\ALS\mobile
npx expo start --port 8081 --lan
```

- Telefon (Android): Play Store'dan **Expo Go** ni o'rnating, telefon va kompyuter **bir xil Wi‑Fi** da bo'lsin, terminaldagi QR kodni Expo Go'da skanerlang (yoki Expo Go'da `exp://<KOMPYUTER_IP>:8081` ni kiriting).
- Telefonda `localhost` ishlamaydi: API manzili `.env` dagi `EXPO_PUBLIC_API_URL=http://<KOMPYUTER_IP>:8010`.
- Brauzerda tezkor ko'rish: http://localhost:8081
- To'xtatish: `Ctrl+C`. `.env` o'zgarsa Metro'ni `--clear` bilan qayta ishga tushiring.
- Tekshiruvlar: `npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor`, `npx expo export --platform android`
- Dvigatel va qoidalar: `node --import ./scripts/node-hooks.mjs scripts/sim-test.ts 10` (ikkinchi argument `mech`, `even`, `strong`, `bot` yoki `hard` bo'lsa faqat shu qism ishlaydi) va `node --import ./scripts/node-hooks.mjs scripts/rules-test.ts`

### 3. Windows Firewall

Node.js va Python 3.14 uchun kiruvchi ruxsat qoidalari allaqachon bor. Telefon ulanmasa, Wi‑Fi tarmog'i "Public" ekanini va qoidalarni tekshiring.

## APK (EAS preview, developmentClient'siz)

`mobile/eas.json` dagi `preview` profili: `android.buildType = "apk"`, `distribution = "internal"`, `EXPO_PUBLIC_API_URL = http://<KOMPYUTER_IP>:8010` build paytida qat'iy beriladi. Release APK Metro'ga yoki `localhost` ga suyanmaydi. 3‑bosqichda `expo-screen-orientation` (native modul) qo'shildi: landscape o'yin uchun **yangi APK kerak**.

HTTP (cleartext) faqat demo uchun `expo-build-properties` plaginida `android.usesCleartextTraffic: true` bilan yoqilgan. **Production uchun HTTPS manzil va bu sozlamani o'chirish shart.**

Bosqichlar:

```powershell
cd C:\Users\ZETTpro\Desktop\ALS\mobile
npx eas-cli@latest whoami                 # qaysi Expo hisobda ekaningiz
npx eas-cli@latest init                   # Expo'da loyiha yaratadi va app.json'ga projectId yozadi
$env:EAS_NO_VCS='1'                       # papka git repo emas
npx eas-cli@latest build -p android --profile preview
```

- Cloud build kodingizni (`mobile/` papkasi, `.gitignore` dagilarsiz) Expo serverlariga yuklaydi va u yerda yig'adi.
- Birinchi build'da Android keystore so'raladi: "Generate a new Android Keystore?" → **Yes** (EAS uni hisobingizda saqlaydi). Parol kiritish shart emas.
- Bepul Expo rejasida oyiga cheklangan build bor va navbat bo'lishi mumkin.
- Tugagach, terminal va expo.dev sahifasida APK havolasi chiqadi. Telefonda havolani ochib yuklab oling, "Noma'lum manbalardan o'rnatish"ga ruxsat bering.
- Tekshirish: kompyuterda Metro **o'chiq**, backend **yoniq** bo'lsin; APK ochilib, Sozlamalar → API server "✓ ok" ko'rsatishi kerak.

**iPhone:** APK iPhone'ga o'rnatilmaydi. iOS uchun Expo Go (App Store) orqali dev rejimida sinash mumkin yoki Apple Developer hisobi bilan `eas build -p ios` alohida yo'l.

## API qisqacha

| Metod | Yo'l | Izoh |
|---|---|---|
| GET | `/health`, `/rules` | holat (dataset bilan), qoidalar JSON |
| GET | `/players?position=&q=&sort=` | ma'lumotnoma (sotib olinmaydi) |
| GET/POST | `/market`, `/market/buy/{player_id}` | LIVE TRANSFERS (5 kishi) |
| GET | `/packs` | Scouts/Agents narxlari |
| POST | `/scouts/{tier}?group=`, `/agents/{tier}` | $ yoki olmosga futbolchi |
| GET | `/players/{id}?level=0..10` | futbolchi (daraja ko'rinishi bilan) |
| GET | `/legends/current?at=` | joriy 55 kunlik afsonalar |
| GET/PATCH | `/me` | profil (header `X-Device-Id`) |
| GET | `/squad` | tarkib |
| GET/PUT | `/squad/lineup` | sxema + 11 slot + zaxira |
| POST | `/squad/sign` | joriy legendani sotib olish |
| POST | `/squad/{owned_id}/upgrade?currency=dollars\|diamonds` | +1 daraja |
| DELETE | `/squad/{owned_id}` | bo'shatish (to'langan narxning 25%, bepullar 0) |
| GET | `/matches/lineup`, `/matches/opponent?mode=quick\|league` | o'yin tarkiblari |
| POST | `/matches` | natija va mukofot (`mode`) |
| GET/POST | `/league`, `/league/new-season` | liga jadvali |
| GET/POST | `/cup`, `/cup/new` | kubok setkasi |
| GET/POST | `/transfers`, `/transfers/{id}` | qidirish va to'g'ridan-to'g'ri sotib olish |
| POST | `/me/backup-code`, `/me/restore` | klubni ko'chirish kodi |
| GET/POST | `/ap`, `/ap/claim/{tier}` | Apex Point yo'li |

Profil qurilmadagi tasodifiy ID bilan ajratiladi (parol yoki maxfiy kalit mobile kodida yo'q).
