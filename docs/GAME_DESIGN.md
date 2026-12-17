# JACKPOT PROTOCOL (Arbeitstitel)

Schneller Top-down-Roguelite im Neon-Cyber-Look. Skill trägt dich, ein absurder Pull macht dich zeitweise zum Gott.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Perspektive | Top-down |
| Plattform | Browser (Chrome/Edge), eigener WebGL2-Renderer, TypeScript |
| Eingabe | Maus + Tastatur und Gamepad |
| Koop | Lokal an einem PC: P1 Maus/Tastatur (oder zweites Pad), P2 Gamepad. Kein Online-Koop |
| Waffen | 2 Slots, selbst zielen |
| Seed | Map, Gegnerwellen und Türen kommen immer aus dem Seed. Loot nur in der Daily, sonst jedes Mal neu |
| Daily | Beliebig viele Versuche |
| Meta-Buffs | Runen mit Score-Abzug, der im Lauf verschwindet |
| Highscores | Erst lokal, später online |
| Grafik, Sound | Komplett per Code erzeugt |

## Ablauf

Raum leeren → Belohnung → Tür wählen (das Symbol zeigt die Belohnung) → nach 6 Räumen Boss. 3 Sektoren.

## Skill

- **Farbsprache:** Pink ist parierbar, Orange nur ausweichen.
- **Dash / Perfect Dodge:** Im letzten Moment durch einen Angriff dashen gibt Zeitlupe, +40 % Schaden für 2,5 s und den Dash zurück.
- **Parry:** 0,17 s Fenster. Wirft Kugeln zurück, betäubt Nahkämpfer. Daneben kostet 0,42 s.
- **Aktives Nachladen:** Im grünen Bereich nochmal drücken: sofort voll, +25 % Schaden. Daneben dauert es länger. Das Fenster ist mindestens 0,2 s lang (Vektor 0,27 s; höchstens 40 % der Nachladezeit) plus rund 60 ms Kulanz auf beiden Seiten.
- **Flow (0–5):** Steigt durch Kills, Parrys, Perfect Dodges. Pro Stufe +7 % Schaden, +4 % Angriffstempo, +3 % Lauftempo, +0,5 Score-Multiplikator, und die Musik wird dichter. Ein Treffer kostet 38 von 100 Punkten.

## Charaktere

| | Spielweise | Stark | Schwach |
|---|---|---|---|
| Ronin | Reingehen, parieren | Parry +40 %, Reflexion +60 %, Klingen-Kills laden Dash | Schusswaffen −20 % |
| Vektor | Abstand, Nachlade-Rhythmus | Stapelt +12 % je perfektem Nachladen (5x) | Treffer löscht Stapel, Parry −25 % |
| Joker | Jedes Magazin ein Würfelwurf | 6 = 220 % Schaden + Explosionen, Rad +15 %. Klingen würfeln im Kampf alle 10 s | 1 = 60 % Schaden, 85 HP |
| Nova | Hitze aufbauen, per Dash entladen | Bis +50 % Schaden, ab 60 % Hitze Brand, Dash ab 50 % Hitze = Explosion, die Kugeln löscht | 100 % Hitze = −10 HP und 1,5 s kein Angriff |
| Dirigent | Drohnen schießen, Parry und Perfect Dodge geben den Takt | 2 Drohnen (ab Flow 3 drei), 4 s doppeltes Tempo mit Kettenblitzen | Eigene Waffen −20 % |
| Phantom | Zuschlagen und verschwinden | 2 Dashes, erster Treffer nach Dash immer kritisch und +30 %, Echo lockt Gegner an (alle 3 s) | 75 HP, Bosse ignorieren das Echo |

## Gegner

| | ab Stufe* | Verhalten |
|---|---|---|
| Skitter, Grunt | 0 | Sprung (pink) / Dreiersalve (pink) |
| Orbiter | 1 | Kugelring |
| Lancer | 2 | Schneller Einzelschuss mit Ziellinie |
| Brute | 3 | Sturmangriff (orange), an der Wand betäubt |
| Mörser | 4 | Flächentreffer (orange) auch über Wände, zielt leicht voraus. Ohne Sicht rückt er nach |
| Sanitäter | 5 | Heilt den nächsten Verletzten um 10 % pro Sekunde (Elite 5 %), höchstens einer pro Welle |

\* Stufe = Raum + 2 × Sektor

## Items

Alles folgt aus `(UUID, Level, Boost)`. Die UUID ist der Seed für Klasse, Farbe, Affixe und den Glückswert `z ~ N(0, 1)`, begrenzt auf −3 bis 5.

`Stärke = Basis × 1,15^(Level−1) × (1 + 0,18 × z)`

| Seltenheit | ab z | Chance pro Wurf |
|---|---|---|
| Verbessert | 0,5 | 31 % |
| Selten | 1,28 | 10 % |
| Episch | 1,88 | 3 % |
| Legendär (mit Spezialeffekt) | 2,58 | 0,5 % |
| Glitched | 4,0 | 0,003 % |

Gute Kisten würfeln mehrfach und behalten das Beste, die Verteilung selbst bleibt unangetastet. Level 1 schlägt ein durchschnittliches Level 5 mit ca. 1 zu 60.000, ein durchschnittliches Level 6 nie.

**Protokolle** (Scrolls): Rot, Violett, Cyan. Jede Stufe +15 % Schaden für alle Waffen der Farbe, multiplikativ.
**Chips:** 26 Buffs mit 7 Tags. Ab 3 gleichen Tags gibt es einen Set-Bonus.
**Korrupte Kisten:** Glückswert +1,2, dafür ein echter Nachteil.

## Glücksspiel

- Kisten mit Rollanimation, echte Chancen stehen darunter.
- Geldrad: x1,5 bis x10. Der leuchtende Bereich ist exakt die Gewinnchance. Maximal 3 Drehungen pro Casino.
- Alles oder nichts: Waffe aufwerten oder verlieren.
- Die Schwierigkeitsstufe verändert nie eine Chance.

## Runen und Score

Abzug: voll in Sektor 1, halb in Sektor 2, null in Sektor 3. Weil Punkte mit dem Level wachsen, liegt das meiste in Sektor 3. Zwei Runen mit zusammen 20 % Abzug kosten über einen ganzen Lauf nur wenige Prozent, erhöhen aber die Chance, überhaupt dorthin zu kommen. Ohne Runen bleibt ein kleiner Vorteil für perfekte Läufe.

## Leistung

Ziel: 200 FPS, also unter 5 ms pro Bild auf CPU und GPU, ohne Abstriche bei der Grafik.

- **Trefferpausen haben ein Budget** (`World.freeze`): dauerhaft höchstens ca. 8 % der Zeit. Neue Effekte nie direkt auf `hitstop` schreiben.
- **Partikel laufen auf der Grafikkarte** (`PART_VS`): die CPU schreibt nur Startwerte in einen Ringpuffer.
- **Schatten** nutzen ein Distanzfeld pro Raum statt 19 Abtastungen pro Pixel und Licht.
- **HUD** hat feste Elemente und ändert nur, was sich geändert hat. Balken laufen über `transform`.
- **Häufige Sounds** werden beim Start vorgerendert.
- Effekte, die beim Zeichnen entstehen, über `fx.often(p)` auslösen, sonst hängt ihre Menge von den FPS ab.

## Stand und nächste Schritte

Drin: 3 Sektoren, 6 Waffenklassen mit Skillshot, 6 Charaktere, 7 Gegnertypen + Elite, 1 Boss mit 3 Phasen, alles oben Genannte.

Offen:
1. Balancing mit echten Spielern (bisher nur per Bot simuliert)
2. Eigene Bosse pro Sektor, Event-Räume
3. Freischaltbare Waffenklassen und Chips
4. Online-Highscores
