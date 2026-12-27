# Material aus dem AMS
In Home Assistant kann Partailor das Material aus dem aktiven AMS-Fach deines Bambu-Lab-Druckers übernehmen.
1. Richte in Home Assistant die Bambu-Lab-Integration ein (über HACS).
2. Öffne Partailor als Add-on und dort ⚙︎ → **AMS**.
3. Lass **Material aus dem aktiven AMS-Fach übernehmen** eingeschaltet. Ein eigenes Material mit dem Namen des Filaments findet Partailor selbst. Sonst wählst du es im Profil und tippst auf **Immer**.
4. Hast du mehrere Drucker, wähle dort, welcher zum Profil gehört.
5. Ist der Drucker fertig, fragt Partailor, wie dein Teil gepasst hat. Unter **Auf dem Handy fragen** wählst du Handys, die auch eine Mitteilung bekommen. Prüf es mit **Test senden**.
6. Für Dashboards und Automationen schaltest du **Sensoren in Home Assistant** ein: offene Bewertungen und Stand des Profils.

**Tipp:** Wählst du das Material von Hand, bleibt es, bis im AMS ein anderes Fach aktiv wird. Diese Funktion ist noch Beta.
