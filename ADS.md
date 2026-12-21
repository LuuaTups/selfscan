# Reklaamid: nurgad, skriptid ja testimise plaan

Iga reklaam viib lehele oma `?hook=` lingiga. Nii kordab avalehe pealkiri täpselt seda, mida reklaam lubas, ja statistika lehel (`/admin`) näed tulu iga nurga kaupa.

Link: `https://scan.drealm.ee/?hook=<võti>`

## 1. Nurgad

| # | Nurk | `?hook=` | Kellele | Konksud (esimene sekund) | Miks töötab |
|---|---|---|---|---|---|
| 1 | Võõra pilk | `stranger` | kõik, 18–35 | "What does a stranger learn about you in 30 seconds?" · "I typed my name into this and… yeah." · "Don't type your name into this." | Puhas uudishimu. Kõige laiem nurk, hea esimeseks testiks |
| 2 | Skoor / väljakutse | `score` | 18–30, TikTok | "My internet exposure score is 74. What's yours?" · "Comment your score 👇" · "Rate how findable you are" | Number = võrdlus = kommentaarid ja jagamised. Sobib jagamiskaardiga |
| 3 | Vanad kontod (piinlikkus) | `past` | 22–40 | "Your 2012 self is still online." · "I found my Myspace from 2009." · "Everything you posted at 15 is still searchable" | Nostalgia ja piinlikkus. Väga TikTok-native, reaktsioonivideo formaat |
| 4 | Kohting | `dates` | 20–35, vallalised | "Your date will Google you before the first drink." · "See what they find before they do." | Tugev emotsioon, aga ära väida, et keegi juba otsis |
| 5 | Värbajad | `recruiters` | tööotsijad, 22–45, LinkedIn-tüüpi | "Recruiters Google you. See what they see." · "This is what came up before my interview" | Ratsionaalne põhjus maksta. Kõrgem maksevalmidus |
| 6 | Andmemaaklerid | `brokers` | 30–55, USA | "People-search sites list millions of home addresses. See if yours is one." · "Type your name. See who's listing you." | Hirm + konkreetne asi. Parim USA-s, kus maaklerid on suured |
| 7 | "Ma olen privaatne" | `privacy` | 25–45 | "You think you're private online. Check in 30 seconds." · "I had my Instagram on private. Didn't matter." | Ego-väljakutse: "mina kindlasti mitte" → proovib |

**Alusta nurkadest 1, 2 ja 3** (TikTok/Reels). Need on kõige laiemad ja odavamad. Nurgad 5 ja 6 sobivad Meta pildi- ja karusellireklaamidele.

## 2. Videoskriptid (15–20 s, 9:16)

Kõigi skriptide puhul: näita päris ekraanisalvestust rakendusest. Skann, mis voogab allikaid, ja skoor, mis loeb üles, on parim "toote demo" ja usaldust tekitav osa. Kasuta testinime või enda nime, mitte kellegi teise.

**A — "Ära sisesta oma nime" (stranger)**
- 0–1 s: ekraanil tekst *"Don't type your name into this"*, sõrm trükib nime.
- 1–6 s: skann voogab allikaid (LinkedIn ✓, Instagram ✓, Reddit ✓…). VO: "It checks like 25 sites in 30 seconds…"
- 6–11 s: skoor loeb üles 0 → 68. VO: "…and gives you a score. Sixty-eight. That's not great."
- 11–15 s: hägune leid "Only you can open this". VO: "There's stuff on here I forgot existed."
- Lõpp: *"Link in bio — it's free to scan"*.

**B — "Kommenteeri oma skoori" (score)**
- 0–1 s: suur number ekraanil *"74"*, tekst *"my internet exposure score"*.
- 1–8 s: kiire montaaž skannist ja kategooriatest (sotsiaalprofiilid 6, vanad kontod 2, andmemaaklerid 3).
- 8–13 s: AI esmamulje lause ekraanil. VO: "And this is how a stranger sees me. Rude."
- 13–15 s: *"Comment yours 👇"*.

**C — "Mu 2012 mina" (past)**
- 0–2 s: kaamera näole, šokeeritud ilme, tekst *"my 2012 self is STILL online"*.
- 2–10 s: ekraanisalvestus: vanad kontod kategooria, hägune "Old account that is still public".
- 10–15 s: VO: "I had no idea this was still searchable. Check yours before someone else does."

**D — "Enne esimest kohtingut" (dates)**
- 0–2 s: tekst *"POV: your date Googles you before tonight"*.
- 2–10 s: skann + skoor + esmamulje.
- 10–15 s: VO: "So I checked first. Thirty seconds, free to scan."

**E — "Enne intervjuud" (recruiters)**
- 0–2 s: tekst *"Interview tomorrow. Did this first."*
- 2–12 s: skann → LinkedIn ✓ → kategooriad → "How a stranger sees you".
- 12–15 s: VO: "Recruiters Google you. Now I know what they'll see."

**F — "Need saidid müüvad su aadressi" (brokers, USA)**
- 0–2 s: tekst *"People-search sites list millions of home addresses"*.
- 2–10 s: stakes-kaart "3 data-broker sites are listing you" koos maaklerite nimedega.
- 10–15 s: VO: "Type your name, see which ones. Took 30 seconds."

**Formaadid, mida igat nurka proovida:**
1. Ekraanisalvestus + hääl peale (kõige odavam teha)
2. Nägu kaameras + roheline taust (green screen), taga rakendus
3. Reaktsioon: inimene näeb oma skoori esimest korda

Tee iga nurga kohta 3 konksu × 1 keha. Nii testid konkse odavalt.

## 3. Meta pildid ja karussellid

- **Pilt:** telefoni ekraanipilt skooriga ("68 — Quite visible") + pealkiri nurgast. Valge taust, roheline nupp, sama stiil nagu leht.
- **Karussell (brokers):** 1) "People-search sites list millions of addresses" 2) skann 3) "3 data-broker sites are listing you" 4) "Find out which — 30 seconds".
- **Karussell (past):** 1) "Your 2012 self is still online" 2) vanad kontod 3) hägune leid 4) CTA.

## 4. Testimise plaan

**Enne esimest dollarit:**
1. Loo Meta Pixel ja Conversions API token (Events Manager) ning TikTok Pixel ja Events API token.
2. Pane need `.env.production` faili (`NEXT_PUBLIC_META_PIXEL_ID`, `META_CAPI_TOKEN`, `NEXT_PUBLIC_TIKTOK_PIXEL_ID`, `TIKTOK_EVENTS_TOKEN`) ja tee `npm run deploy`.
3. Tee üks testost ja vaata Meta "Test events" vahekaardilt, et Purchase jõuab kohale (ajutiselt `META_TEST_EVENT_CODE`).

**Esimene nädal (umbes 20–30 $ päevas):**
- TikTok: 1 kampaania, 3 reklaamirühma (nurgad stranger / score / past), igas 3 videot. Optimeeri **InitiateCheckout** peale, kuni ostusid on alla ~50 nädalas, siis vaheta **CompletePayment** peale.
- Meta: Advantage+ kampaania, 6 loovat (2 igast nurgast), optimeeri **Purchase** peale. Kui ostusid on liiga vähe, alusta **AddPaymentInfo**-ga.
- USA + Ühendkuningriik + Austraalia + Kanada (ingliskeelne, kõrge maksevalmidus, andmemaaklerid kõige suuremad USA-s).

**Mida jälgida (/admin):**
- **Tulu skanni kohta** on peamine number. Täisraport maksab $0.99 aastas ja uueneb kord aastas sama hinnaga, seega peab ühe skanni hind (CPC ÷ skanni määr) jääma alla tulu/skann.
- **Konksu määr** (3 s vaatamised ÷ näitamised): alla 25% → vaheta konksu, mitte keha.
- **Teaser → paywall** alla 40% → probleem on teaseris, mitte reklaamis.

**Reeglid:**
- Tapa loov, mis on kulutanud 2× sihthinna ilma ostuta.
- Skaleeri võitjat +20% päevas, mitte korraga kahekordseks.
- Uued konksud igal nädalal. TikTokis väsivad loovad 5–10 päevaga.

**Kreaatorid (UGC):** maksa 3–5 mikrokreaatorile (5–50k jälgijat) skripti B või C eest ja kasuta neid Spark Ads'ina (TikTok) või Partnership Ads'ina (Meta). Nende enda skoori reaktsioon on parim sotsiaalne tõestus, mida osta saab.

## 5. Mida reklaamides vältida (konto ellujäämine)

- Ära väida, et tead midagi vaataja kohta ("We found your address", "You have a criminal record") — Meta keelab isikliku info vihjamise.
- Ära kasuta "look up anyone / your ex / your neighbour" — see on teine tootekategooria ja reklaamikontod lähevad kinni.
- Ära näita reklaamis päris inimese päris andmemaakleri lehte ega aadressi.
- Hirmu võib kasutada, valet mitte. Meta "personal attributes" reegel: ära väida vaatajale tema kohta midagi ("Sites are selling YOUR address", "Your address is on 7 sites") — lükatakse tagasi. Üldine väide on okei: "People-search sites list millions of home addresses. See if yours is one."
- Ära kasuta sõnu: "look up anyone", "background check", "criminal/public records", "identity theft", "dark web" — need teevad sellest inimeste otsingu teenuse (Stripe/Meta/TikTok riskid).
- Alusta ainult USA sihtimisega (EL/UK = käibemaks ja 14-päeva taganemisõigus).
