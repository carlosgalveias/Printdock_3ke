# PrintDock 3KE

Offline-first PWA: costs a 3D print (filament + electricity) and imports the
Ender 3 KE print history (with screenshots) straight from the printer.

Installable on a phone (Add to Home Screen) and works fully offline.

## Run / serve

- Build:  `npm install && npm run build`
- Dev:    `npm run dev`
- LAN:    `start-lan.bat`  →  `node server.js` (HTTP on this machine, port 8099)

Find the LAN IP: in a terminal on this machine run `python -c "import socket;s=socket.socket(socket.AF_INET,socket.SOCK_DGRAM);s.connect(('192.168.1.1',80));print(s.getsockname()[0])"`
(or check the router). Then open `http://<that-ip>:8099/` on the phone.

## Import (phone → printer)

Phone, PC and printer must all be on the **same LAN/Wi-Fi**.
App opens `ws://192.168.1.101:9999`, sends `{"method":"get","params":{"reqHistory":1}}`,
gets the last 50 jobs (`usagetime` seconds, `usagematerial` mm, `starttime`),
and pulls each thumbnail from `http://192.168.1.101:80/downloads/humbnail/<gcode>.png`.
It then prices each job from your settings.

## Import ALL gcode files

The **Import ALL gcode files** button pulls the *entire* SD library via
`reqGcodeFile` (every gcode on the card, not just history's last 50). Each file
carries its **filament length (mm)** (all files) and its **time** is parsed from
the filename (`4h14m`, `28m59s`, `48m`); the ~files whose name has no duration
get an **editable `t` (min)** field. Thumbnails load lazily on demand.

The list is **one row per gcode file**: a gcode that's in both the measured
history (50) and the library merges into one row (measured time wins). × sets
how many copies a run lays out (cost ÷ units); ✕ removes a row.

> The HTTPS copy (surge.sh) cannot talk to the printer (a secure page can't
> open a plain `ws://` to a LAN box — browser mixed-content block), so use the
> LAN host for import. The app itself stays 100% offline.

## 3D view of the gcode

Each row has a **3D** button. It downloads that file's gcode straight from the
printer (`http://<ip>:80/downloads/gcode/<name>`, CORS `*`) and renders the
**printed toolpath** in 3D (three.js):

- Only **extruding** XY moves are drawn — travels/retracts are dropped.
- Coloured by **bed height (Z)** (warm at the bed, cool up top) with a 10 mm bed grid.
- **One-finger drag = orbit, pinch = zoom/pan.**
- Big files are thinned to a 60 000-segment budget so they stay phone-friendly.
- The three.js engine (~750 kB) is a **separate lazy-loaded chunk** — the main
  bundle stays ~27 kB, so only the 3D download is paid, and only when you tap it.
- Header info from the slicer (slicer name, layer count, max Z) is surfaced.

> The first 3D open of a big file pulls the whole gcode from the printer (some
> files are 30–100 MB); it streams from the LAN, so expect a few seconds on a
> large print. Smaller files open instantly.

## Settings

- Printer URL (default `192.168.1.101`)
- € / kWh and printer power (W) → power cost
- Filaments: name, €/kg, density g/cm³ (PLA/PETG/TPU/ABS/PP/PA preloaded)

## Calc

Pick material, set grams **or** mm length (they auto-sync via density) and print
time h+min → shows filament g, energy kWh, filament cost, power cost, total.
