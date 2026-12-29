# Changelog

## 2026.12.63

- **New template, Partailor key tag (beta):** the logo in three colours for a key ring. The P, the ring and the pin are printed
  one by one and pressed together with your calibrated fit, so it needs no multi-colour printer.
- The help also recommends a new calibration after a hotend change or changed slicer settings.

## 2026.12.62

- **Test piece printed along:** now and then the download offers a small ring and peg for the fit your profile is least
  sure about. One tick puts it beside the part in the same 3MF, or on the plate.
- **Does it still hold?** Three months after a press fit was rated "Fits", Partailor asks whether it still holds. After
  two that became loose with the same clearance, the profile suggests a slightly tighter one.

## 2026.12.61

- **Print plate:** parts sit in the middle of the bed. On the P1S, P1P, X1 Carbon and X1E they stay out of the front-left
  corner that Bambu Studio blocks.
- The button for the plate is called "Download whole plate", so it is not mixed up with the one for a single part.
- **Phone:** the controls for section, overhangs and thin walls sit below the model instead of over it.
- **Fixed:** calibrating shows the whole test piece, also when a section was open before.
- Long part names are no longer cut off after one line, and My parts has one background down to the bottom.

## 2026.12.60

- **Errors in plain words:** the console and the code editor say what is wrong, such as a missing semicolon or an unknown
  variable, in English and German. OpenSCAD's own message stays in the tooltip.
- **Fixed:** the headings of the calibration table sit above their circles on the iPhone.
- A new password needs at least 10 characters. Existing ones keep working, also shorter ones.
- **AI assistants (MCP):** the list of templates is much shorter; the details come for the one that fits.

## 2026.12.59

- **Dashboard card:** the [Partailor card](https://github.com/DHirschi/partailor-card) for Home Assistant shows the last
  print that waits for a rating and takes the answer right there. Install it through HACS; the help says how.
- **Fixed:** two devices or tabs that change the same profile at the same moment no longer overwrite each other. Applying a
  suggestion also keeps a screw calibration made elsewhere meanwhile.
- **Fixed:** renaming a printer or an own material keeps the ratings of its prints, also when it was never calibrated.
- **Fixed:** Partailor closes its database properly when it is stopped or updated, and in plain Docker stops within a
  second or two instead of ten.
- Runs on Node.js 24, which gets security updates until April 2028.

## 2026.12.58

- **Start card:** leads new users from calibrating to the first part and its rating, and ticks off what is done.
- On a computer, Partailor opens with the templates at first, not with the form for an AI key.
- **AMS and own materials:** an own material such as *PETG-CF* is found by the filament's name; any other one can be
  remembered for a filament, also for types without a profile such as nylon.
- **Test pieces together:** all test pieces of a part, or only those not calibrated yet, as one 3MF.
- **Sensors:** open ratings and the state of the profile for dashboards and automations; switch them on under ⚙︎ → *AMS*.
- Partailor notices the end of a print even while it is not open in a browser and no phone is chosen, and asks when
  you open it.
- Files are sent compressed when you open Partailor directly at its port, so it loads faster on slow connections.

## 2026.12.57

- **Fit check looks at the depth too:** it says when a screw cannot get through a hole, or a hole is too shallow for an
  insert or a bearing. An own diameter such as 6.35 mm is cut exactly.
- **Fixed:** the fit check no longer disappears when you change print settings, no longer hides errors and the stop
  button on a phone, and one hole open at the side no longer blocks *Make it fit* for the others.
- **Fixed:** **3MF** files with many parts open; only a part that is too big itself cannot be chosen.

## 2026.12.56

- **Fit check for models from elsewhere:** *Adapt an STL* lists all round holes of a downloaded or AI-made model, says
  whether your screw, magnet or bearing fits on your printer, and changes them with one tap.
- *Adapt an STL* also opens **3MF** files; if there are several parts in it, you choose one.
- **Fixed:** changing a stepped hole, such as the seat of a bearing, no longer cuts away the shoulder below it.

## 2026.12.55

- **Phone question:** on an iPhone, tapping an answer should no longer open Partailor; tapping the notification itself
  still does. The result of a test stays visible when you close the settings.
- Home Assistant offers a new version only once it can be downloaded.

## 2026.12.54

- **Fixed:** in the Home Assistant sidebar, buttons that send nothing but the click failed: *Send a test* for the phone
  question, deleting parts, profiles, materials and ratings, and cancelling an AI design.

## 2026.12.53

- **Make downloaded models fit:** *Adapt an STL* marks the holes a model already has. Tap one and choose what goes in: a
  rod, magnet, bearing or screw. Equal holes can change together.
- **Asks on the phone (beta):** choose a phone under ⚙︎ → *AMS*, and Home Assistant asks there how a print fitted when the
  printer is done. You answer in the notification. Off until you choose a phone. Not tried on a real printer yet.

## 2026.12.52

- **Your fits in Claude, ChatGPT and other programs:** profile → *Use in other programs* → *Copy for AI* gives them your
  printer's clearances as text.
- **Rate parts from other programs** in the same place, so your profile learns from every print.
- **Asks when the print is done (beta):** with the Bambu Lab integration, Partailor asks how a print fitted when the
  printer has finished, instead of after two hours. Not tried on a real printer yet: tell us if it asks too early or
  not at all.
- Stated more clearly: Partailor has not been print-tested yet. Calibrate first, and print a small test piece before a
  big part.

## 2026.12.51

- **New help:** the *?* at the top opens short articles for every function, with a search. *Show me* leads to the right
  place, and a small *?* sits beside profile, nozzle, fits, print settings, plate and code.
- **Nozzle and own materials:** choose 0.2, 0.4, 0.6 or 0.8 mm, and add materials such as PETG-CF. Each combination has
  its own fits.
- **Several Bambu Lab printers:** the material comes from the AMS of the printer chosen in the profile (⚙︎ → *AMS*).
- **Home Assistant now stops Partailor briefly during a backup**, so the copy of your parts is always complete. An AI
  request running at that moment is cut off.
- Test pieces can be rated, so the profile learns before the big print. *Fits in this part* also lists lid gaps and
  threads.
- *My parts*: put several parts on the plate or into a ZIP at once, and compare two versions.
- Ball bearings, magnets and batteries by name, in the templates and under *Adapt an STL*.
- Code editor with colours, marked errors, suggestions and find and replace; your own OpenSCAD libraries; *Undo last
  change* brings back a part that no longer renders.
- AI assistants (MCP) can work on parts in your library if you allow it. The AI design with Claude uses Opus 5.6 and
  Sonnet 5.6. Each printer can have its own print costs.
- The database is updated on the first start. To go back to an older version, restore a Home Assistant backup made
  before this update.

## 2026.12.50

- **If you use a password, log in once more after this update.** *Log out* now ends the login on the server too, and
  there is *Log out everywhere*. Logins end after 90 days without use. A damaged settings file locks Partailor instead
  of dropping the password.
- Ratings always reach the right profile: when your clearances changed, a download is saved as a new version. Printers
  with similar names each keep their own calibration, and renaming a printer takes it along.
- Printed threads are rated on their own, and the thread clearances learn from it.
- Parts put on the plate are saved in the library, and after downloading the plate Partailor asks how each one fitted.
- Switching templates can be undone, long renders can be stopped, and a profile can take back its last change (for
  changes from this version on) or start over.
- The database is updated on the first start. To go back to an older version, restore a Home Assistant backup made
  before this update.

## 2026.12.49

- Many fixes from a big test round. Slider values survive a reload, every tab keeps its own draft and chat, and nothing
  is lost silently when the storage is full or the server cannot save.
- An export always matches the code and values in the editor, and carries the right version number.
- **Templates stay sound with unusual sizes.** A very low shelf bracket now gets one wall screw instead of two
  overlapping ones. This applies to newly created parts; saved ones stay as they are.
- At most two renders run at once on the server, and stopped ones make way. From outside your home network without a
  password, the MCP token is no longer shown.
- AI assistants (MCP): printer names and values are understood more reliably.
- Phones: full screen works after rotating, the code editor is taller, and *Check* results are no longer covered.
- Better with keyboard and screen readers; dark theme fixes.

## 2026.12.48

- **Public beta**: a Beta badge in the header and a feedback form; parts not print-tested yet are marked Beta (snap-lid
  box, insert and screw calibration, AMS material).
- Share links open on Partailor Online once it is published, so they also work outside your home network.

## 2026.12.47

- The AI chat shows how to send from the keyboard: Ctrl+Enter (⌘+Enter on a Mac); Enter alone starts a new line.

## 2026.12.46

- Numbers use your language's decimal separator everywhere (sizes, clearances, costs).
- Template cards no longer show a cut-off line; the desktop no longer shows the phone's *Tools* menu.
- Calibration says what to rate on each plate: holes, or the nuts on the thread plate.
- More room for the sliders: the fit code sits with the clearances (*Profile → Clearances and fit code*); on phones
  the welcome card only shows on the first tab.
- The update setup in ⚙︎ (Docker without socket) no longer assumes a ZimaOS install.

## 2026.12.45

- **Print costs** have their own section in the settings: spool prices for every material, electricity, and wear
  worked out from the printer's price and life. Saved with the library (all devices, backups); prices entered in the
  browser before move there by themselves.
- Each printer has its own power for the electricity cost (*Settings → Printers*). Print settings and the plate show
  the result, or a link to set costs up.

## 2026.12.44

- **Print costs**: besides the spool price, enter your electricity price, the printer's power and wear per print hour
  under *Print settings*; the part and the plate show the total and what it is made of.
- The plate also shows a rough print time.

## 2026.12.43

- A calmer look: orange marks only the part, the main button and your selection; icons share one line style, cards
  and buttons have softer corners.
- Below *Download 3MF*, STL, Plate and Share sit side by side in one row.
- Shorter texts in the AI pane.

## 2026.12.42

- After calibrating, the profile shows your **fit code**. Pasted into Partailor-made models on MakerWorld
  (*Customize → Fit*) or into OpenSCAD models with `partailor.scad`, they use your clearances.

## 2026.12.41

- *Code → MakerWorld* saves a part as one `.scad` file for MakerWorld's "Customize": the fit library is built
  in, and people there choose their material and tighter or looser fits.

## 2026.12.40

- The fit profile is the heart of Partailor: calibrate once, and everything you design fits – in Partailor, OpenSCAD
  or your AI assistant.
- AI assistants (Claude Code, Claude Desktop, Cursor) can design with your profile over MCP: ⚙︎ → *AI assistants*.
  From the Home Assistant sidebar they need the add-on's port 8080 (see the documentation).
- Each clearance shows where it comes from and from how many rated prints; Partailor asks when a fit that used to
  fit goes wrong three prints in a row.
- An uncalibrated material starts from your calibrated one on the same printer; parts list their fits before
  printing; the profile shows the hole compensation for models from elsewhere in your slicer.

## 2026.12.39

- With the Bambu Lab integration (HACS), Partailor sets the material from the active AMS slot. The add-on now
  reads states from Home Assistant's API for this; restart it once after updating. ⚙︎ → AMS switches it off.
- All templates have proper English parameter names.

## 2026.12.38

- A link to support Partailor on Ko-fi in the help, and once after the tenth download. Partailor stays free.

## 2026.12.37

- The calibration plates carry the Partailor mark on a strip at the front.

## 2026.12.36

- Calibrate heat-set inserts and screw holes (tapped and through) with a plate of seven holes per size.
- New template: box with a snap-on lid, its hooks sized for the material.
- Measure on a photo in the AI chat, against a bank card or a ruler.

## 2026.12.35

- The help explains both AI ways (API key and chat subscription) and the new backups.
- Clearer note: Partailor is made for your home network. Do not forward the optional direct-access port on your
  router; from outside, use Home Assistant's remote access or a VPN.

## 2026.12.34

- Before every database change Partailor keeps a copy of your data in the add-on's data folder (`snapshots`, the
  last three). To go back to an older version, use Home Assistant's own backup of the add-on.
- A backup file every night at 3:00 when something changed; ⚙︎ lists the last seven to download or add back, and
  the nightly backup can be switched off there.
- Instead of a white page after an error: reload, download a backup, report the problem or start on the overview.
  Browsers that are too old get a clear note with the versions that work.
- The chat shows what Claude cost in this conversation and today, and can warn above an amount per day (setting
  under the chat). The key form explains how to set a monthly limit at Anthropic with a separate workspace.
- The help says it plainly: your parts belong to you.

## 2026.12.33

- "What's new": after an update Partailor shows once what changed; the help lists the recent updates.
- Help and settings have a "Report a problem" link that opens a prefilled GitHub issue with the version.
- When Anthropic retires a Claude model, the AI design switches to the next model on its own. If none is left (or
  another AI no longer knows its model), the chat says to pick another model and to update Partailor.
- The help and the legal notice say that printed parts are your own responsibility, especially load-bearing ones.
- A list of the open-source licenses Partailor uses, linked at the bottom of the page.

## 2026.12.32

- Security: the server only accepts changes (saving, settings, password, update) from its own pages. Another web
  page or another app on the same machine can no longer trigger them through your browser. Pages now get a strict
  Content-Security-Policy, and the login cookie is marked Secure when you open Partailor over HTTPS.
- The image installs exactly the tested package versions and reports its health to Docker.
- Touch screens: sliders have a bigger handle, and checkboxes and small links are easier to hit; the lists stay
  as compact as before. The orange and grey text have more contrast, and screen readers find the main areas.
- Partailor Online explains per device how the browser keeps your data: on iPhone and iPad the 7-day rule of
  Safari and the Home Screen app, on Android and computers installing the app.

## 2026.12.31

- Partailor Online: while the AI works, the chat no longer claims it keeps running on the server; it says to keep
  the page open and the screen on.

## 2026.12.30

- Large iPhones on their side (Plus and Pro Max, over 800 pixels wide) got a jumbled layout: the tablet layout from
  2026.12.27 took over. Tablets now need a screen taller than 500 pixels, so phones on their side keep the phone
  layout (3D view on the left, header and content on the right).

## 2026.12.29

- Partailor Online opened from a server over plain http (e.g. http://192.168.…): the AI chat broke off right away
  with "connection lost", and saving a part could fail. Both needed a browser function that exists only on HTTPS;
  they now work without it. If starting the AI fails online, the chat shows the actual cause.

## 2026.12.28

- AI chat: a new switch *Send previews* under the chat. Off, the AI gets only the render report and no preview
  images, which saves credit; on (default) it checks its parts with eight views as before.
- Partailor Online can now use the AI with your own key (Claude, OpenAI or OpenRouter), stored only in the browser
  and sent from there straight to the provider; the screen stays on while the AI works. The design loop is the same
  code on the server and online.
- Partailor Online gets strict security headers and is ready to be published on Cloudflare (still switched off).

## 2026.12.27

- Phones: the export buttons (3MF · STL · + Plate · Share) are one slim row sitting on the bottom navigation; the
  test piece and plate bar scroll with the content. The header stays at the top, so nothing slides under the status
  bar. Landscape works the same way.
- Tablets (iPad and similar) show templates and My parts beside the 3D view instead of squeezing it.
- Vibration on +/− and messages is gone; it did not work on the iPhone.
- The 3D engine loads as its own file: smaller download and faster first preview.
- Partailor Online works offline after the first visit and asks the browser to keep its data; ⚙︎ → *Storage* shows
  whether it does and how to install the app. The backup reminder also comes after 30 days, not only after five
  versions. Dark mode colours the browser bar from the start.

## 2026.12.26

- Printers with their build volume: the printer chosen in the profile now also sets the plate size. About 30 common
  printers come with width, depth and height; under ⚙︎ → *Printers* you add your own (or give a listed one other
  sizes) with a rough speed class. Plate layout, plate preview and 3MF use the plate size, the grid under a part
  shows it, and parts too large or too high get a warning under the preview and in the plate bar. The print time
  follows the speed class. Own printers are part of the backup; restoring only adds.

## 2026.12.25

- Share dialog: the address is no longer shown, only the QR code and *Copy link*. On a screenshot, iOS Photos read
  the cut-off address as a link of its own, which then opened broken. If copying fails, the whole address appears
  to select by hand. A broken link now says how to open it properly.

## 2026.12.24

- Share a part as a link: *Share* next to the downloads and at every version in My parts, with a QR code,
  *Copy link* and the iPhone share sheet. The part travels inside the link (nothing is uploaded); whoever opens it
  gets the sizes for their own printer. Opening a link shows the part without saving it.
- Plate preview: while the plate bar is open, the 3D view shows the P2S plate as it goes into the 3MF; with several
  plates, 1 | 2 | … switches between them. The bar shows how many plates it takes.
- Note: behind the Home Assistant sidebar, links point to your Home Assistant address and open only for people
  who can sign in there.

## 2026.12.23

- Print plate: "+ Plate" next to the downloads and at every test piece collects pieces with a count; one 3MF
  arranges them for a Bambu Lab P2S and starts another plate when one is full. Kept on this device.
- Filament cost only appears once you enter a price per kg (no preset prices any more); the plate shows the total.
- My parts: under each version, what changed since the version before (e.g. "Pipe diameter 20 → 24.2").
- Test pieces now also for the device holder, square leg caps and shelf pins.
- Phone landscape: smaller download buttons and a flatter bar at the bottom.

## 2026.12.22

- New look: IBM Plex fonts (built in), calmer workshop style, and a dark mode that follows the system or a switch
  in ⚙︎ → Appearance, including the 3D view and the template pictures.
- Phone: compact header, landscape layout with the 3D view on the left, haptic feedback (switch in ⚙︎).
- 3D view: full screen (⤢); the section remembers its position and shows the cut face as printed, with walls,
  top and bottom layers and the infill pattern from the print settings.
- Parameters: foldable groups, − / + buttons, undo / redo (also Ctrl/⌘+Z), fields that only matter for another
  choice are hidden, and ⓘ measuring tips for the dimensions of every template.
- Test piece: print a small ring or frame with exactly the fit a part uses before printing the whole part.
- Downloads are named after the main dimensions and the fit, e.g. `Rohrschelle_20mm_Gleitend-v1.3mf`.
- Templates: "Recently used" row; confirmations as short messages.

## 2026.12.21

- Phone: the 3D view's tools (Dimensions, + Feature, Orient, Measure, Check) sit behind one *Tools* button, so
  more of the model stays visible; the button shows the active tool.

## 2026.12.20

- Check in the 3D view: cut the part open with a section (X, Y or Z, with a slider) to look at holes and
  pockets inside, show overhangs over 45° in red (they need supports) and walls under 0.8 mm in violet.
- Print time: the print settings now also show a rough print time for the Bambu Lab P2S.
- Adapt an STL: *Orient* lays a tapped face on the bed or turns the model by 90°; features turn with it.

## 2026.12.19

- Adapt an STL: under *Templates* (or *Import* in the code view) load an STL, e.g. from Printables. With
  *+ Feature* in the 3D view, tap where a fitted hole, a magnet pocket or a screw hole goes in; it is cut square to
  the surface with your fit profile, and the sliders fine-tune size, depth and position.

## 2026.12.18

- Thread calibration: a new *Thread* tab in the calibration prints a bolt and eight numbered nuts with
  increasing clearance. Rate how each nut turns, and printed threads (such as the screw jar) get their own
  clearances in the profile. Profiles without a thread calibration keep using the printed clearances.

## 2026.12.17

- Filament estimate: the print settings show roughly how many grams and metres a part needs and what it costs.
  Enter your spool price per kg (per material) there.

## 2026.12.16

- Security: without a password, Partailor only answers to IP addresses and local names, so a web page on
  another domain cannot reach it through the browser (DNS rebinding). With your own domain name and no
  password, add it to `PARTAILOR_ALLOWED_HOSTS`. Inside Home Assistant nothing changes.
- The app can only be embedded by itself (Home Assistant's sidebar still works), which stops other pages from
  framing it to trick clicks.

## 2026.12.15

- Shelf support: now prints lying on its side, so the layers run along the pin and the ledge and the pin no
  longer breaks off at a layer line under the shelf's weight.

## 2026.12.14

- Four new templates for parts that must fit something you bought: bearing housing (flange or pillow block for
  608 and other ball bearings), magnet holder (strip for disc magnets), rotary knob (potentiometers and
  encoders, D-shaft or round with set screw) and shelf support (pin for the holes in cabinet sides).

## 2026.12.13

- Six new templates: screw-top jar (thread printed without supports), box with press-on lid (square or round),
  cable channel with snap-on lid, battery holder (AAA to D, 18650, 21700, CR123A), hose adapter and furniture
  handle / knob. Lids and threads use the clearances of your profile, like every other fit.

## 2026.12.12

- AI design with any OpenAI-compatible API, not only Claude: OpenAI, Mistral, OpenRouter, or a model on your own
  computer with Ollama or LM Studio. Set it up under "Other AI" in the chat; Partailor checks the connection and
  lists the models. The key stays on the server.
- Error messages no longer assume Claude.

## 2026.12.11

- Calibration: "Back to part" is a real button now, and there is a second one below the save button. The bottom
  bar on the phone and the pane buttons on the desktop stay visible and also lead back.

## 2026.12.10

- Tolerance atlas: after calibrating, share your clearances with one click (a prefilled GitHub form, public under
  your GitHub account, CC0). Once three prints of a printer and material are in, new profiles start from their
  median.
- The OpenSCAD fit library and calibration plate are now MIT-licensed and documented for use without the app.

## 2026.12.9

- The fit loop comes first: a few hours after a download Partailor asks "Did you print it? How did it fit?".
- Rate the open part right below its name, not only under My parts.
- The profile shows how many rated prints it learned from, and its history lists every calibration and applied
  improvement with the clearances before and after.

## 2026.12.8

- iPhone on its side: the 3D view stays on the left while sliders and export buttons scroll on the right; the
  bottom bar is flatter.
- On a phone, Partailor starts in "Adjust" on the first visit.
- The API key field no longer pushes its button off narrow screens.

## 2026.12.7

- Pick your printer (Bambu Lab, Prusa, Creality, Elegoo, Anycubic, Voron, or type any name); each printer keeps its
  own calibrated profiles.
- Copy mode works with Claude, ChatGPT, Gemini, Le Chat or any other AI chat; pick it under the chat.
- Print-setting hints name Bambu Studio and OrcaSlicer, which apply them; other slicers get them by hand.

## 2026.12.6

- iPhone: the bottom bar keeps clear of the home indicator, also when Partailor is on the home screen, and landscape
  keeps content out of the notch.
- iPhone: the AI tab no longer leaves a big empty area; the input sits right below the hint.

## 2026.12.5

- Clearer layout: "My parts" and "Templates" are separate tabs, templates have a search, and the export buttons stay
  in view. The console moved into the Code tab; errors show as a hint in the 3D view.
- On the phone, a bar at the bottom switches between Adjust, AI, Templates and Parts.
- Pieces that would print in mid-air are reported for every part, and the AI design fixes them before it answers.
- Sliding-lid box: the groove can no longer cut through the wall.

## 2026.12.4

- New logo: a "P" with a peg sitting in its hole, for parts that fit.

## 2026.12.3

- The AI design check renders each model in its own thread with a time limit (2 minutes): a very heavy or endless
  model no longer freezes the app, and Claude is asked to simplify it.

## 2026.12.2

- Security: requests with an encoded path (like `/%61pi/...`) no longer skip the password check.
- A long design chat with photos no longer breaks the app when the browser's storage is full.
- Settings are written in one step, so a crash cannot leave a half-written file behind.
- Importing a zip only unpacks its `.scad` files.

## 2026.12.1

- Help in the app (**?** in the header) and a welcome card on the first start.

## 2026.12.0

- First version of the add-on, with the sidebar panel (Ingress).
