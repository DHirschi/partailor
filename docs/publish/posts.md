# Posts: Reddit, forums, MakerWorld article

Drafts to adapt. Fill in the parts in [brackets] from your own prints; use only numbers you measured. Say that you
made Partailor: most communities require it, and it is fairer.

## Photo set (for all of them)

1. The same model printed twice: with generic clearances and with your calibrated ones (e.g. the screw jar: one lid
   jams or wobbles, the other turns smoothly). Same printer, same spool.
2. The calibration plate after printing, with the holes you rated.
3. A screenshot of the profile with the fit code.
4. A screenshot of *Customize → Fit* on MakerWorld.

## Reddit (r/BambuLab, r/3Dprinting, r/openscad)

**Title:** I made a free tool so parametric models fit *your* printer, not the designer's

**Text:**

Lids that jam, pegs that wobble: clearances that work on one printer are off on the next by a few tenths. I got
tired of guessing, so I built Partailor (free, open source, no account). You print one calibration plate, rate
which holes slide, press or fall through, and it keeps a fit profile for your printer and material.

New: the profile gives you a short **fit code**. Models exported from Partailor for MakerWorld have a `fit_code`
field under *Customize → Fit*: paste yours and every fit in the model uses your measured clearances. Without a code
you pick your material and tighter/looser.

[Photo 1: generic vs calibrated, same printer and spool. What happened: …]

- Self-hosted (Docker or Home Assistant add-on); the fit library `partailor.scad` also works alone in OpenSCAD (MIT)
- Models: [MakerWorld links]
- Code: https://github.com/dhirschi/partailor

I'm the developer, so I'd love to hear where it doesn't fit yet, literally.

## Deutsch (Foren, Facebook-Gruppen, r/3Ddruck)

**Titel:** Kostenloses Tool: parametrische Modelle, die zu *deinem* Drucker passen

**Text:**

Deckel, die klemmen, Zapfen, die wackeln: Spielmaße, die auf einem Drucker passen, liegen auf dem nächsten ein paar
Zehntel daneben. Ich hatte das Raten satt und habe Partailor gebaut (kostenlos, Open Source, ohne Konto). Du
druckst eine Kalibrierplatte, bewertest, welche Löcher gleiten, klemmen oder durchfallen, und Partailor merkt sich
ein Passungs-Profil für Drucker und Material.

Neu: Das Profil gibt dir einen kurzen **Passungs-Code**. Modelle, die aus Partailor für MakerWorld exportiert sind,
haben unter *Customize → Fit* ein Feld `fit_code`: Code einfügen, und jede Passung nutzt dein gemessenes Spiel.
Ohne Code wählst du Material und enger/lockerer.

[Foto 1: allgemein vs. kalibriert, gleicher Drucker, gleiche Spule. Was passiert ist: …]

- Selbst gehostet (Docker oder Home-Assistant-Add-on); die Bibliothek `partailor.scad` geht auch allein in
  OpenSCAD (MIT)
- Modelle: [MakerWorld-Links]
- Code: https://github.com/dhirschi/partailor

Ich bin der Entwickler und freue mich über Rückmeldungen, wo es noch nicht passt.

## MakerWorld article (English)

**Title:** Why your lid jams, and how to make parametric models fit your printer

**Body:**

1. *The problem.* A clearance is the gap between two parts. 0.2 mm that slides on one printer can jam on another:
   flow, nozzle wear, filament brand and slicer settings all move it. [Photo 1]
2. *Measure instead of guess.* Print the calibration plate [link], try a rod or the printed pegs in each hole and
   note which slide, press or fall through. [Photo 2]
3. *Keep it.* Partailor turns that into a fit profile and refines it from how later prints fitted. The profile
   shows your fit code. [Photo 3]
4. *Use it everywhere.* In Fit-ready models, open *Customize → Fit* and paste the code. [Photo 4] No code yet?
   Pick your material and tighter/looser.
5. *For designers.* Build with `partailor.scad` and export with *Code → MakerWorld*; your buyers get the Fit group
   for free. Guide: https://github.com/dhirschi/partailor/blob/main/docs/publish/designers.md

## MakerWorld-Artikel (Deutsch)

**Titel:** Warum dein Deckel klemmt, und wie parametrische Modelle zu deinem Drucker passen

1. *Das Problem.* Spiel ist der Abstand zwischen zwei Teilen. 0,2 mm, die auf einem Drucker gleiten, klemmen auf
   einem anderen: Fluss, Düsenverschleiß, Filamentmarke und Slicer-Einstellungen verschieben es. [Foto 1]
2. *Messen statt raten.* Druck die Kalibrierplatte [Link], probier einen Stab oder die gedruckten Zapfen in jedem
   Loch und notier, welche gleiten, klemmen oder durchfallen. [Foto 2]
3. *Behalten.* Partailor macht daraus ein Passungs-Profil und verfeinert es mit jedem bewerteten Druck. Das Profil
   zeigt deinen Passungs-Code. [Foto 3]
4. *Überall nutzen.* In Fit-ready-Modellen *Customize → Fit* öffnen und den Code einfügen. [Foto 4] Noch kein Code?
   Material wählen und enger/lockerer.
5. *Für Designer.* Mit `partailor.scad` bauen und mit *Code → MakerWorld* exportieren; deine Käufer bekommen die
   Fit-Gruppe dazu. Anleitung: https://github.com/dhirschi/partailor/blob/main/docs/publish/designers.md
