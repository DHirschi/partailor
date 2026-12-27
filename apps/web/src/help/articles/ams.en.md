# Material from the AMS
In Home Assistant, Partailor can take the material from the active AMS slot of your Bambu Lab printer.
1. Set up the Bambu Lab integration in Home Assistant (through HACS).
2. Open Partailor as an add-on and there ⚙︎ → **AMS**.
3. Leave **Set the material from the active AMS slot** switched on. Partailor finds an own material with the filament's name by itself. Otherwise choose it in the profile and tap **Always**.
4. If you have several printers, choose there which one belongs to the profile.
5. When the printer is done, Partailor asks how your part fitted. Under **Ask on the phone** you choose phones that get a notification too. Check it with **Send a test**.
6. For dashboards and automations, switch on **Sensors in Home Assistant**: open ratings and the state of your profile.

**Tip:** A material you choose by hand stays until another AMS slot becomes active. This feature is still beta.
