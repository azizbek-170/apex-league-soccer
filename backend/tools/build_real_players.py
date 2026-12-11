"""Haqiqiy futbolchilar bazasi (lokal demo uchun) -> data/real/players.csv va legends.csv.

DIQQAT: reytinglar DLS'ning rasmiy raqamlari EMAS. Bu yerdagi `rating` DLS shkalasiga
o'xshash (60-86) TAXMINIY baho; jamoalar ham taxminan 2026 yil holatida. Raqamlarni
CSV'da bemalol tuzating. Haqiqiy ism va reytinglar bilan ilovani ommaga tarqatish
litsenziya talab qiladi (FIFPRO / klublar / o'yinchilar huquqi).

Barcha futbolchilar haqiqiy (to'qima akademiya yo'q); boshlang'ich tarkib eng past reytingli haqiqiy futbolchilardan tuziladi.

Ishlatish (backend papkasida):
    .venv\\Scripts\\python tools\\build_real_players.py
"""

from __future__ import annotations

import csv
import random
from pathlib import Path

from generate_fictional_players import FIRST, LAST, STATS, make_stats

OUT = Path(__file__).resolve().parents[1] / "data" / "real"

# (ism, pozitsiya, millat, klub, DLS-shkaladagi taxminiy reyting, arxetip)
# arxetip: pace | power | tech | engine | wall | "" (oddiy)
PLAYERS = [
    # --- Hujumchilar ---
    ("Erling Haaland", "CF", "Norway", "Manchester City", 86, "power"),
    ("Kylian Mbappé", "CF", "France", "Real Madrid", 86, "pace"),
    ("Vinícius Jr.", "LW", "Brazil", "Real Madrid", 85, "pace"),
    ("Harry Kane", "CF", "England", "Bayern München", 85, "power"),
    ("Mohamed Salah", "RW", "Egypt", "Liverpool", 84, "pace"),
    ("Lamine Yamal", "RW", "Spain", "Barcelona", 85, "tech"),
    ("Ousmane Dembélé", "RW", "France", "Paris SG", 85, "pace"),
    ("Lautaro Martínez", "CF", "Argentina", "Inter", 84, "power"),
    ("Bukayo Saka", "RW", "England", "Arsenal", 84, "tech"),
    ("Raphinha", "LW", "Brazil", "Barcelona", 84, ""),
    ("Alexander Isak", "CF", "Sweden", "Liverpool", 84, ""),
    ("Michael Olise", "RW", "France", "Bayern München", 83, "tech"),
    ("Khvicha Kvaratskhelia", "LW", "Georgia", "Paris SG", 83, "tech"),
    ("Julián Álvarez", "CF", "Argentina", "Atlético Madrid", 83, ""),
    ("Viktor Gyökeres", "CF", "Sweden", "Arsenal", 82, "power"),
    ("Rafael Leão", "LW", "Portugal", "Milan", 82, "pace"),
    ("Victor Osimhen", "CF", "Nigeria", "Galatasaray", 82, "power"),
    ("Nico Williams", "LW", "Spain", "Athletic Club", 81, "pace"),
    ("Hugo Ekitiké", "CF", "France", "Liverpool", 80, "pace"),
    ("Gabriel Martinelli", "LW", "Brazil", "Arsenal", 80, "pace"),
    ("Bryan Mbeumo", "RW", "Cameroon", "Manchester United", 80, ""),
    ("Antony", "RW", "Brazil", "Real Betis", 80, "tech"),
    ("Ollie Watkins", "CF", "England", "Aston Villa", 80, ""),
    ("Dušan Vlahović", "CF", "Serbia", "Juventus", 80, "power"),
    ("Son Heung-min", "LW", "South Korea", "LAFC", 80, "pace"),
    ("Leandro Trossard", "LW", "Belgium", "Arsenal", 79, "tech"),
    ("Marcus Rashford", "LW", "England", "Barcelona", 79, "pace"),
    ("Jeremy Doku", "LW", "Belgium", "Manchester City", 79, "pace"),
    ("Jarrod Bowen", "RW", "England", "West Ham", 79, ""),
    ("Benjamin Šeško", "CF", "Slovenia", "Manchester United", 79, "power"),
    ("Jonathan David", "CF", "Canada", "Juventus", 79, ""),
    ("Kingsley Coman", "LW", "France", "Al Nassr", 78, "pace"),
    ("Darwin Núñez", "CF", "Uruguay", "Al Hilal", 78, "pace"),
    ("Ismaïla Sarr", "RW", "Senegal", "Crystal Palace", 77, "pace"),
    ("Federico Chiesa", "RW", "Italy", "Liverpool", 76, ""),
    ("Eldor Shomurodov", "CF", "Uzbekistan", "İstanbul Başakşehir", 74, "power"),
    ("Jaloliddin Masharipov", "LW", "Uzbekistan", "Pakhtakor", 70, "tech"),
    ("Oston Urunov", "RW", "Uzbekistan", "Persepolis", 69, "pace"),
    ("Igor Sergeev", "CF", "Uzbekistan", "Pakhtakor", 68, "power"),
    ("Dostonbek Khamdamov", "RW", "Uzbekistan", "Pakhtakor", 68, "tech"),
    # --- Yarimhimoyachilar ---
    ("Jude Bellingham", "CAM", "England", "Real Madrid", 85, "engine"),
    ("Pedri", "CM", "Spain", "Barcelona", 85, "tech"),
    ("Federico Valverde", "CM", "Uruguay", "Real Madrid", 85, "engine"),
    ("Rodri", "CDM", "Spain", "Manchester City", 85, "wall"),
    ("Declan Rice", "CM", "England", "Arsenal", 85, "engine"),
    ("Vitinha", "CM", "Portugal", "Paris SG", 85, "tech"),
    ("Kevin De Bruyne", "CAM", "Belgium", "Napoli", 84, "tech"),
    ("Florian Wirtz", "CAM", "Germany", "Liverpool", 84, "tech"),
    ("Jamal Musiala", "CAM", "Germany", "Bayern München", 84, "tech"),
    ("Moisés Caicedo", "CDM", "Ecuador", "Chelsea", 84, "engine"),
    ("Joshua Kimmich", "CDM", "Germany", "Bayern München", 84, ""),
    ("Cole Palmer", "CAM", "England", "Chelsea", 83, "tech"),
    ("Martin Ødegaard", "CAM", "Norway", "Arsenal", 83, "tech"),
    ("João Neves", "CM", "Portugal", "Paris SG", 83, "engine"),
    ("Bruno Fernandes", "CAM", "Portugal", "Manchester United", 83, ""),
    ("Nicolò Barella", "CM", "Italy", "Inter", 83, "engine"),
    ("Frenkie de Jong", "CM", "Netherlands", "Barcelona", 83, "tech"),
    ("Alexis Mac Allister", "CM", "Argentina", "Liverpool", 83, ""),
    ("Bruno Guimarães", "CM", "Brazil", "Newcastle", 83, ""),
    ("Enzo Fernández", "CM", "Argentina", "Chelsea", 82, ""),
    ("Aurélien Tchouaméni", "CDM", "France", "Real Madrid", 82, "wall"),
    ("Martín Zubimendi", "CDM", "Spain", "Arsenal", 82, ""),
    ("Ryan Gravenberch", "CDM", "Netherlands", "Liverpool", 82, ""),
    ("Hakan Çalhanoğlu", "CDM", "Turkey", "Inter", 82, "tech"),
    ("Dominik Szoboszlai", "CAM", "Hungary", "Liverpool", 82, "engine"),
    ("Luka Modrić", "CM", "Croatia", "Milan", 81, "tech"),
    ("Arda Güler", "CAM", "Turkey", "Real Madrid", 81, "tech"),
    ("Eduardo Camavinga", "CM", "France", "Real Madrid", 81, "engine"),
    ("Kobbie Mainoo", "CM", "England", "Manchester United", 77, ""),
    ("Abbosbek Fayzullaev", "CAM", "Uzbekistan", "İstanbul Başakşehir", 73, "tech"),
    ("Otabek Shukurov", "CDM", "Uzbekistan", "Baniyas", 70, "wall"),
    ("Odiljon Hamrobekov", "CDM", "Uzbekistan", "Tractor", 69, "engine"),
    ("Jamshid Iskanderov", "CM", "Uzbekistan", "Neftchi", 67, ""),
    # --- Himoyachilar ---
    ("Virgil van Dijk", "CB", "Netherlands", "Liverpool", 85, "wall"),
    ("William Saliba", "CB", "France", "Arsenal", 85, "wall"),
    ("Achraf Hakimi", "RB", "Morocco", "Paris SG", 84, "pace"),
    ("Rúben Dias", "CB", "Portugal", "Manchester City", 84, "wall"),
    ("Gabriel Magalhães", "CB", "Brazil", "Arsenal", 84, "power"),
    ("Alessandro Bastoni", "CB", "Italy", "Inter", 84, ""),
    ("Nuno Mendes", "LB", "Portugal", "Paris SG", 84, "pace"),
    ("Marquinhos", "CB", "Brazil", "Paris SG", 83, ""),
    ("Joško Gvardiol", "CB", "Croatia", "Manchester City", 83, ""),
    ("Jules Koundé", "RB", "France", "Barcelona", 83, "pace"),
    ("Trent Alexander-Arnold", "RB", "England", "Real Madrid", 83, "tech"),
    ("Theo Hernández", "LB", "France", "Al Hilal", 82, "pace"),
    ("Antonio Rüdiger", "CB", "Germany", "Real Madrid", 82, "power"),
    ("Dayot Upamecano", "CB", "France", "Bayern München", 82, "power"),
    ("Federico Dimarco", "LB", "Italy", "Inter", 82, "tech"),
    ("Alphonso Davies", "LB", "Canada", "Bayern München", 81, "pace"),
    ("Kim Min-jae", "CB", "South Korea", "Bayern München", 81, "power"),
    ("Pau Cubarsí", "CB", "Spain", "Barcelona", 81, ""),
    ("Micky van de Ven", "CB", "Netherlands", "Tottenham", 81, "pace"),
    ("Reece James", "RB", "England", "Chelsea", 81, "power"),
    ("Andrew Robertson", "LB", "Scotland", "Liverpool", 80, "engine"),
    ("Kyle Walker", "RB", "England", "Burnley", 77, "pace"),
    ("Abdukodir Khusanov", "CB", "Uzbekistan", "Manchester City", 76, "pace"),
    ("Rustam Ashurmatov", "CB", "Uzbekistan", "Rubin Kazan", 70, "wall"),
    ("Husniddin Aliqulov", "CB", "Uzbekistan", "Çaykur Rizespor", 69, ""),
    ("Farrukh Sayfiev", "LB", "Uzbekistan", "Pakhtakor", 67, ""),
    ("Sherzod Nasrullaev", "LB", "Uzbekistan", "Pakhtakor", 67, "pace"),
    # --- Darvozabonlar ---
    ("Thibaut Courtois", "GK", "Belgium", "Real Madrid", 85, ""),
    ("Alisson", "GK", "Brazil", "Liverpool", 85, ""),
    ("Gianluigi Donnarumma", "GK", "Italy", "Manchester City", 84, ""),
    ("Mike Maignan", "GK", "France", "Milan", 84, ""),
    ("Emiliano Martínez", "GK", "Argentina", "Aston Villa", 83, ""),
    ("David Raya", "GK", "Spain", "Arsenal", 83, ""),
    ("Jan Oblak", "GK", "Slovenia", "Atlético Madrid", 83, ""),
    ("Gregor Kobel", "GK", "Switzerland", "Borussia Dortmund", 83, ""),
    ("Marc-André ter Stegen", "GK", "Germany", "Barcelona", 82, ""),
    ("André Onana", "GK", "Cameroon", "Trabzonspor", 78, ""),
    ("Abduvohid Nematov", "GK", "Uzbekistan", "Nasaf", 68, ""),
    ("Utkir Yusupov", "GK", "Uzbekistan", "Navbahor", 67, ""),
]


# 3-bosqich: Top 5 liga (Angliya, Ispaniya, Italiya, Germaniya, Fransiya) va Turkiya Superligasidan
# qo'shimcha futbolchilar: yulduzlar bilan birga o'rtamiyona va rotatsiya o'yinchilari (taxminiy reyting).
EXTRA_PLAYERS = [
    # Angliya Premyer-ligasi
    ("Eberechi Eze", "CAM", "England", "Arsenal", 80, "tech"),
    ("Morgan Rogers", "CAM", "England", "Aston Villa", 79, "engine"),
    ("Anthony Gordon", "LW", "England", "Newcastle", 79, "pace"),
    ("Marc Guéhi", "CB", "England", "Crystal Palace", 80, ""),
    ("Jordan Pickford", "GK", "England", "Everton", 79, ""),
    ("Matheus Cunha", "CF", "Brazil", "Manchester United", 79, "tech"),
    ("Pedro Neto", "RW", "Portugal", "Chelsea", 78, "pace"),
    ("Ezri Konsa", "CB", "England", "Aston Villa", 78, ""),
    ("Murillo", "CB", "Brazil", "Nottingham Forest", 78, "power"),
    ("Elliot Anderson", "CM", "England", "Nottingham Forest", 78, "engine"),
    ("Kaoru Mitoma", "LW", "Japan", "Brighton", 78, "tech"),
    ("Amad Diallo", "RW", "Ivory Coast", "Manchester United", 77, "pace"),
    ("Adam Wharton", "CM", "England", "Crystal Palace", 77, "tech"),
    ("Dean Henderson", "GK", "England", "Crystal Palace", 77, ""),
    ("Carlos Baleba", "CDM", "Cameroon", "Brighton", 77, "engine"),
    ("Jack Grealish", "LW", "England", "Everton", 77, "tech"),
    ("Lewis Hall", "LB", "England", "Newcastle", 76, "pace"),
    ("Tino Livramento", "RB", "England", "Newcastle", 76, "pace"),
    ("Dominic Solanke", "CF", "England", "Tottenham", 76, ""),
    ("Bart Verbruggen", "GK", "Netherlands", "Brighton", 76, ""),
    ("Harry Maguire", "CB", "England", "Manchester United", 75, "power"),
    ("Lewis Dunk", "CB", "England", "Brighton", 74, ""),
    ("Mats Wieffer", "CDM", "Netherlands", "Brighton", 74, ""),
    ("James Ward-Prowse", "CM", "England", "West Ham", 73, ""),
    ("Idrissa Gueye", "CDM", "Senegal", "Everton", 73, "engine"),
    ("Kieran Trippier", "RB", "England", "Newcastle", 73, ""),
    ("Danny Welbeck", "CF", "England", "Brighton", 72, ""),
    ("Jordan Henderson", "CM", "England", "Brentford", 72, ""),
    ("Łukasz Fabiański", "GK", "Poland", "West Ham", 70, ""),
    ("James Milner", "CM", "England", "Brighton", 67, "engine"),
    ("Ashley Young", "LB", "England", "Ipswich Town", 66, ""),
    # Ispaniya La Liga
    ("Antoine Griezmann", "CF", "France", "Atlético Madrid", 80, "tech"),
    ("Unai Simón", "GK", "Spain", "Athletic Club", 80, ""),
    ("Álex Baena", "CAM", "Spain", "Atlético Madrid", 79, "tech"),
    ("Mikel Oyarzabal", "CF", "Spain", "Real Sociedad", 79, ""),
    ("Dani Carvajal", "RB", "Spain", "Real Madrid", 79, ""),
    ("Alexander Sørloth", "CF", "Norway", "Atlético Madrid", 78, "power"),
    ("Fermín López", "CAM", "Spain", "Barcelona", 78, "engine"),
    ("Takefusa Kubo", "RW", "Japan", "Real Sociedad", 77, "tech"),
    ("Isco", "CAM", "Spain", "Real Betis", 77, "tech"),
    ("Koke", "CM", "Spain", "Atlético Madrid", 76, ""),
    ("Iñaki Williams", "RW", "Ghana", "Athletic Club", 76, "pace"),
    ("Dani Parejo", "CM", "Spain", "Villarreal", 75, "tech"),
    ("Raúl Asencio", "CB", "Spain", "Real Madrid", 74, ""),
    ("Gerard Moreno", "CF", "Spain", "Villarreal", 74, ""),
    ("Iago Aspas", "CF", "Spain", "Celta Vigo", 73, "tech"),
    ("Jorge de Frutos", "RW", "Spain", "Rayo Vallecano", 73, "pace"),
    # Italiya Serie A
    ("Scott McTominay", "CM", "Scotland", "Napoli", 81, "engine"),
    ("Kenan Yıldız", "LW", "Turkey", "Juventus", 80, "tech"),
    ("Ademola Lookman", "LW", "Nigeria", "Atalanta", 80, "pace"),
    ("Yann Sommer", "GK", "Switzerland", "Inter", 80, ""),
    ("Giovanni Di Lorenzo", "RB", "Italy", "Napoli", 78, ""),
    ("Paulo Dybala", "CAM", "Argentina", "Roma", 78, "tech"),
    ("Moise Kean", "CF", "Italy", "Fiorentina", 78, "power"),
    ("Romelu Lukaku", "CF", "Belgium", "Napoli", 77, "power"),
    ("Manuel Locatelli", "CDM", "Italy", "Juventus", 77, ""),
    ("Mattia Zaccagni", "LW", "Italy", "Lazio", 76, ""),
    ("Marten de Roon", "CDM", "Netherlands", "Atalanta", 74, "engine"),
    ("Bryan Cristante", "CDM", "Italy", "Roma", 74, ""),
    ("Matteo Darmian", "RB", "Italy", "Inter", 73, ""),
    ("Ciro Immobile", "CF", "Italy", "Bologna", 71, ""),
    # Germaniya Bundesliga
    ("Jonathan Tah", "CB", "Germany", "Bayern München", 81, "wall"),
    ("Serhou Guirassy", "CF", "Guinea", "Borussia Dortmund", 80, "power"),
    ("Nico Schlotterbeck", "CB", "Germany", "Borussia Dortmund", 80, ""),
    ("Julian Brandt", "CAM", "Germany", "Borussia Dortmund", 77, "tech"),
    ("Leon Goretzka", "CM", "Germany", "Bayern München", 77, "engine"),
    ("Patrik Schick", "CF", "Czechia", "Bayer Leverkusen", 77, "power"),
    ("Oliver Baumann", "GK", "Germany", "Hoffenheim", 76, ""),
    ("Deniz Undav", "CF", "Germany", "Stuttgart", 76, ""),
    ("Christoph Baumgartner", "CAM", "Austria", "RB Leipzig", 75, ""),
    ("Robert Andrich", "CDM", "Germany", "Bayer Leverkusen", 75, "wall"),
    ("Maximilian Mittelstädt", "LB", "Germany", "Stuttgart", 75, ""),
    # Fransiya Ligue 1
    ("Désiré Doué", "RW", "France", "Paris SG", 81, "tech"),
    ("Bradley Barcola", "LW", "France", "Paris SG", 80, "pace"),
    ("Mason Greenwood", "RW", "England", "Marseille", 79, ""),
    ("Lucas Chevalier", "GK", "France", "Paris SG", 78, ""),
    ("Lucas Hernández", "LB", "France", "Paris SG", 77, ""),
    ("Geronimo Rulli", "GK", "Argentina", "Marseille", 77, ""),
    ("Pierre-Emile Højbjerg", "CDM", "Denmark", "Marseille", 76, ""),
    ("Jonathan Clauss", "RB", "France", "Nice", 74, ""),
    ("Corentin Tolisso", "CM", "France", "Lyon", 74, ""),
    ("Olivier Giroud", "CF", "France", "Lille", 72, "power"),
    ("Steve Mandanda", "GK", "France", "Rennes", 68, ""),
    # Turkiya Superligasi
    ("Ederson", "GK", "Brazil", "Fenerbahçe", 81, ""),
    ("Uğurcan Çakır", "GK", "Turkey", "Galatasaray", 79, ""),
    ("İlkay Gündoğan", "CM", "Germany", "Galatasaray", 79, "tech"),
    ("Leroy Sané", "LW", "Germany", "Galatasaray", 79, "pace"),
    ("Kerem Aktürkoğlu", "LW", "Turkey", "Fenerbahçe", 78, "pace"),
    ("Milan Škriniar", "CB", "Slovakia", "Fenerbahçe", 78, "wall"),
    ("Orkun Kökçü", "CM", "Turkey", "Beşiktaş", 78, "tech"),
    ("Mauro Icardi", "CF", "Argentina", "Galatasaray", 77, "power"),
    ("Barış Alper Yılmaz", "RW", "Turkey", "Galatasaray", 77, "pace"),
    ("Lucas Torreira", "CDM", "Uruguay", "Galatasaray", 77, "engine"),
    ("Davinson Sánchez", "CB", "Colombia", "Galatasaray", 77, "power"),
    ("Edson Álvarez", "CDM", "Mexico", "Fenerbahçe", 77, "wall"),
    ("Marco Asensio", "CAM", "Spain", "Fenerbahçe", 77, "tech"),
    ("Ferdi Kadıoğlu", "LB", "Turkey", "Brighton", 77, "pace"),
    ("Fred", "CM", "Brazil", "Fenerbahçe", 76, ""),
    ("Jhon Durán", "CF", "Colombia", "Fenerbahçe", 76, "power"),
    ("Rafa Silva", "CAM", "Portugal", "Beşiktaş", 76, "tech"),
    ("Abdülkerim Bardakcı", "CB", "Turkey", "Galatasaray", 75, ""),
    ("Tammy Abraham", "CF", "England", "Beşiktaş", 75, "power"),
    ("Mert Müldür", "RB", "Turkey", "Fenerbahçe", 74, ""),
    ("Paul Onuachu", "CF", "Nigeria", "Trabzonspor", 74, "power"),
    ("Zeki Çelik", "RB", "Turkey", "Roma", 74, ""),
    ("İrfan Can Kahveci", "RW", "Turkey", "Kasımpaşa", 73, "tech"),
    ("Eren Elmalı", "LB", "Turkey", "Galatasaray", 72, ""),
    ("Ersin Destanoğlu", "GK", "Turkey", "Beşiktaş", 72, ""),
    ("Gabriel Paulista", "CB", "Brazil", "Beşiktaş", 72, ""),
    ("Ernest Muçi", "LW", "Albania", "Trabzonspor", 72, "pace"),
    ("Edin Višća", "RW", "Bosnia and Herzegovina", "Trabzonspor", 71, ""),
    ("Okay Yokuşlu", "CDM", "Turkey", "Trabzonspor", 70, "wall"),
    ("Halil Dervişoğlu", "CF", "Turkey", "Galatasaray", 70, ""),
    ("Muhammed Şengezer", "GK", "Turkey", "İstanbul Başakşehir", 69, ""),
    ("Berat Özdemir", "CDM", "Turkey", "İstanbul Başakşehir", 68, ""),
    ("Ahmed Kutucu", "CF", "Turkey", "Eyüpspor", 68, ""),
]

# 2026-12-10: to'qima akademiya o'rniga Top-5 ligadan har xil darajadagi 30 haqiqiy futbolchi
# (past reytinglilar boshlang'ich tarkib uchun ham kerak). Reytinglar taxminiy.
LOWER_TIER_PLAYERS = [
    ("Mark Flekken", "GK", "Netherlands", "Bayer Leverkusen", 72, ""),
    ("Martin Dúbravka", "GK", "Slovakia", "Burnley", 68, ""),
    ("Marcus Bettinelli", "GK", "England", "Manchester City", 63, ""),
    ("Axel Disasi", "CB", "France", "Chelsea", 72, "power"),
    ("Joe Rodon", "CB", "Wales", "Leeds United", 68, "wall"),
    ("Sead Kolašinac", "CB", "Bosnia and Herzegovina", "Atalanta", 68, "power"),
    ("Chris Mepham", "CB", "Wales", "Sunderland", 65, ""),
    ("Tyrick Mitchell", "LB", "England", "Crystal Palace", 72, "pace"),
    ("Rico Henry", "LB", "England", "Brentford", 66, "pace"),
    ("Timothy Castagne", "RB", "Belgium", "Fulham", 70, ""),
    ("Kenny Tete", "RB", "Netherlands", "Fulham", 68, ""),
    ("Tariq Lamptey", "RB", "Ghana", "Fiorentina", 66, "pace"),
    ("Kalvin Phillips", "CDM", "England", "Manchester City", 68, "wall"),
    ("Lewis Cook", "CDM", "England", "Bournemouth", 68, "engine"),
    ("Nampalys Mendy", "CDM", "Senegal", "Lens", 64, "wall"),
    ("Marcel Sabitzer", "CM", "Austria", "Borussia Dortmund", 74, "engine"),
    ("Ross Barkley", "CM", "England", "Aston Villa", 70, "tech"),
    ("Tom Cairney", "CM", "Scotland", "Fulham", 66, "tech"),
    ("Emile Smith Rowe", "CAM", "England", "Fulham", 74, "tech"),
    ("Dele Alli", "CAM", "England", "Como", 63, "tech"),
    ("Harvey Barnes", "LW", "England", "Newcastle", 74, "pace"),
    ("Arnaut Danjuma", "LW", "Netherlands", "Girona", 70, "pace"),
    ("Jesper Lindstrøm", "LW", "Denmark", "Wolfsburg", 68, "tech"),
    ("Dwight McNeil", "RW", "England", "Everton", 72, "tech"),
    ("Daniel James", "RW", "Wales", "Leeds United", 69, "pace"),
    ("Jack Harrison", "RW", "England", "Leeds United", 67, "pace"),
    ("Dominic Calvert-Lewin", "CF", "England", "Leeds United", 73, "power"),
    ("Che Adams", "CF", "Scotland", "Torino", 70, ""),
    ("Odsonne Édouard", "CF", "France", "Lens", 67, ""),
    ("Jay Rodriguez", "CF", "England", "Burnley", 64, ""),
]

# Erkin litsenziyali rasmi topilmagan futbolchilar bazaga kiritilmaydi
NO_PHOTO = {"Jorge de Frutos"}

# Afsonalar (faoliyatini yakunlagan): har chiziqda 4 mashhur (icon) + 6 o'rtacha (average)
LEGENDS = [
    # hujumchilar
    ("Luís Figo", "RW", "Portugal", 85, "icon", "tech"),
    ("Samuel Eto'o", "CF", "Cameroon", 85, "icon", "pace"),
    ("Thierry Henry", "CF", "France", 86, "icon", "pace"),
    ("Ronaldinho", "LW", "Brazil", 86, "icon", "tech"),
    ("Emile Heskey", "CF", "England", 76, "average", "power"),
    ("Mateja Kežman", "CF", "Serbia", 76, "average", ""),
    ("Klaas-Jan Huntelaar", "CF", "Netherlands", 78, "average", "power"),
    ("Roque Santa Cruz", "CF", "Paraguay", 76, "average", ""),
    ("Djibril Cissé", "CF", "France", 77, "average", "pace"),
    ("Ricardo Quaresma", "RW", "Portugal", 78, "average", "tech"),
    # yarimhimoyachilar
    ("Zinedine Zidane", "CAM", "France", 86, "icon", "tech"),
    ("Kaká", "CAM", "Brazil", 86, "icon", "pace"),
    ("Lothar Matthäus", "CM", "Germany", 85, "icon", "engine"),
    ("Andrea Pirlo", "CM", "Italy", 85, "icon", "tech"),
    ("Graeme Souness", "CM", "Scotland", 79, "average", "power"),
    ("Michael Carrick", "CDM", "England", 78, "average", ""),
    ("Gilberto Silva", "CDM", "Brazil", 78, "average", "wall"),
    ("Tomáš Rosický", "CAM", "Czechia", 77, "average", "tech"),
    ("Mahamadou Diarra", "CDM", "Mali", 76, "average", "engine"),
    ("Gareth Barry", "CM", "England", 76, "average", ""),
    # himoyachilar
    ("Fabio Cannavaro", "CB", "Italy", 86, "icon", "wall"),
    ("Paolo Maldini", "LB", "Italy", 86, "icon", "wall"),
    ("Carles Puyol", "CB", "Spain", 85, "icon", "wall"),
    ("Cafu", "RB", "Brazil", 85, "icon", "pace"),
    ("Jamie Carragher", "CB", "England", 78, "average", "wall"),
    ("Martin Škrtel", "CB", "Slovakia", 77, "average", "power"),
    ("Gaël Clichy", "LB", "France", 76, "average", "pace"),
    ("Joleon Lescott", "CB", "England", 76, "average", ""),
    ("Wes Brown", "RB", "England", 76, "average", ""),
    ("Glen Johnson", "RB", "England", 76, "average", "pace"),
]

ACADEMY_NATIONS = ["Uzbekistan", "Kazakhstan", "Turkey", "Spain", "Brazil", "Nigeria", "Japan", "Poland"]

ARCHETYPE = {
    "pace": dict(speed=6, acceleration=6, strength=-3),
    "power": dict(strength=7, shooting=3, acceleration=-3),
    "tech": dict(control=6, passing=4, strength=-4),
    "engine": dict(stamina=8, tackling=3),
    "wall": dict(tackling=6, strength=5, speed=-3),
    "": {},
}


def stats_for(rng, pos, rating, arche):
    base = make_stats(rng, pos, rating)
    for k, v in ARCHETYPE[arche].items():
        base[k] = max(25, min(99, base[k] + v))
    return base


def main():
    rng = random.Random(4242)
    OUT.mkdir(parents=True, exist_ok=True)
    header = ["name", "position", "nation", "club", "source_rating", *STATS, "photo"]
    seen: set[str] = set()
    all_players = []
    for p in PLAYERS + EXTRA_PLAYERS + LOWER_TIER_PLAYERS:
        if p[0] not in seen and p[0] not in NO_PHOTO:  # takroriy ismlarni tashlab yuboramiz
            seen.add(p[0])
            all_players.append(p)
    # afsonalar 80+ bo'lishi shart: manba >= 76 (+4 -> 80)
    assert all(r >= 76 for _, _, _, r, _, _ in LEGENDS), "legend below 80"
    with open(OUT / "players.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(header)
        for name, pos, nation, club, r, arche in all_players:
            # photo: litsenziyali rasm fayli nomi (data/photos/ ichida) yoki https URL; bo'sh = sprite fallback
            w.writerow([name, pos, nation, club, r, *stats_for(rng, pos, r, arche).values(), ""])
    with open(OUT / "legends.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow([*header, "fame"])
        for name, pos, nation, r, fame, arche in LEGENDS:
            w.writerow([name, pos, nation, "Legend", r, *stats_for(rng, pos, r, arche).values(), "", fame])
    print("OK", OUT)


if __name__ == "__main__":
    main()
