# Bekijk aan je muur: see a HelloPrint poster on your own wall before you order

**Live demo: https://kjamesjitkul-maker.github.io/helloprint-ar-poster/**

This is a concept demo, not the real HelloPrint site. I built it in December 2026 for my application to HelloPrint's
*AI Engineer | Young Talent Program*. It is a working copy of HelloPrint's poster page with one new feature,
**Bekijk aan je muur**: the customer sees the poster at its real size on their own wall before they order.
Nothing can be ordered.

<p align="center">
  <img src="docs/img/ar-simulation.webp" width="610" alt="AR simulation: a person scans the wall with a phone, taps to hang the poster and walks around it. The phone screen shows the poster at true size.">
  <br><sub>The AR simulation tab: what AR on a phone does, seen from the outside.</sub>
</p>

## Try it in one minute

**On your phone:** open the live demo, tap **Bekijk aan je muur** on the product photo, pick a size, open
**3D & AR** and tap **Hang hem aan je muur**. Point the phone at a wall. The poster hangs there at its real size, and
you can walk up to it.

**On a computer:** open the live demo, click **Bekijk aan je muur**, pick a size and open **3D & AR**. Scan the QR
code with your phone. The phone opens with the same size and design you chose.

AR works on an iPhone (Safari) and on Android phones with ARCore (Chrome). No phone to hand? Go straight to a view:
[sample room](https://kjamesjitkul-maker.github.io/helloprint-ar-poster/#ar=room),
[photo of a wall](https://kjamesjitkul-maker.github.io/helloprint-ar-poster/#ar=photo&sample=1),
[3D & AR](https://kjamesjitkul-maker.github.io/helloprint-ar-poster/#ar=3d) or
[AR simulation](https://kjamesjitkul-maker.github.io/helloprint-ar-poster/#ar=sim).

## What I built

- **Four ways to see the size**, each for a different situation: a sample room drawn in real centimetres, a photo
  of your own wall, AR on the phone, and a 3D simulation that explains AR before you try it.
- **An A4 finder that runs in the browser.** The customer tapes an A4 sheet to the wall and takes a photo. The page
  finds the sheet by itself, works out the scale and hangs the poster on that spot. The photo never leaves the device.
- **A file check** behind *Bestellen met eigen ontwerp*. Before the order, it tells the customer whether their design
  is sharp enough for the chosen size, how much gets cut off and whether the orientation is right, with one-click
  fixes.
- **A 3D poster built in the browser** from the chosen design at the exact size, so there is no 3D file to maintain
  for each product.

## What it shows about me

I study Logistics Engineering, so I look at a web shop the way I look at a supply chain: where does an order go
wrong, and what does it cost when it does? A poster in the wrong size turns into a reprint, a support ticket or a
customer who does not come back. I picked that one failure point, built a fix for it, and wrote down how I would
measure whether the fix is worth keeping.

It also shows how I work with AI. I built this with Claude Code as my coding partner. I chose what to build and
checked every step; most of the code was written by Claude. For an AI engineering role, that seemed the honest way
to show how I work. I am also clear about what is AI and what is not: see
[where the AI is](#where-the-ai-is-and-where-it-is-not-yet) below.

## Why the size

Choosing a size is where a poster order most often goes wrong. On the product page, A2 and A1 are numbers in
centimetres. Most people cannot picture 59.4 × 84.1 cm on their own wall, so they guess. A wrong guess means a
poster that looks lost on the wall or does not fit at all.

The fix is not more text about sizes. The fix is letting the customer *see* the size, on their own wall, before
they pay. Each of the four views works on a different device:

| | What the customer does | Works on |
|---|---|---|
| **Voorbeeldkamer** | Sees the poster in a living room drawn at true scale, next to a 1.75 m person and the other A-sizes. | Everything |
| **Foto van jouw muur** | Tapes an A4 sheet to the wall and takes a photo. The page finds the sheet, measures the scale and hangs the poster on that spot. | Everything |
| **3D & AR** | Scans a QR code and hangs the poster on the real wall with the phone camera, at 1:1. | iPhone, Android |
| **AR-simulatie** | Watches a 3D person scan a wall, tap and walk around the poster, to understand AR before trying it. | Everything |

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/img/photo.png" alt="Photo of a wall: the A4 sheet was found automatically and the poster hangs on that spot at true size"><br><sub><b>Foto van jouw muur.</b> The A4 sheet is found automatically (97% sure, 29.7 cm = 208 px). The poster hangs where the sheet was.</sub></td>
    <td width="50%"><img src="docs/img/sim.png" alt="AR simulation: the person stands 1.3 m from the wall, the phone shows the poster at true size"><br><sub><b>AR-simulatie.</b> In the room the poster is only a ghost; on the phone it hangs solid, at 42 × 59.4 cm.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/img/room.png" alt="Sample room drawn in centimetres with the poster above a sideboard"><br><sub><b>Voorbeeldkamer.</b> Every size is drawn in real centimetres. Drag the poster, compare A-sizes, add a person for scale.</sub></td>
    <td><img src="docs/img/sim-aim.png" alt="AR simulation: the phone shows scan points and a frame with the poster's real size"><br><sub><b>Tap to hang.</b> The frame on the phone already has the poster's real size before you tap.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/img/3d.png" alt="3D poster at true size with a QR code that opens AR on a phone"><br><sub><b>3D & AR.</b> The QR code opens the same poster on a phone, ready to hang on the wall. This one works: scan it.</sub></td>
    <td><img src="docs/img/page.png" alt="The HelloPrint poster page with the new Bekijk aan je muur button on the product photo"><br><sub><b>Where it starts.</b> One new button on the product photo. Everything else on the page stays as HelloPrint built it.</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/img/phone-photo.png" width="260" alt="The photo mode on a phone">
  &nbsp;&nbsp;
  <img src="docs/img/phone-sim.png" width="260" alt="The AR simulation on a phone">
</p>

## Where the AI is, and where it is not yet

**The A4 finder** (`js/detect.js`) is the part I would call AI. It is computer vision that runs in the browser in
about 0.1 to 0.3 seconds, with no server and no upload.

1. Shrink the photo and make a copy with uneven lighting evened out.
2. Cut both copies at many brightness levels and look at every bright region that does not touch the edge.
3. Keep regions shaped like a sheet of paper: four corners, filled, ratio 1 : 1.414. A little off is allowed,
   because photos are rarely taken straight on.
4. A real sheet looks the same across many levels; noise does not. That stability becomes the confidence score.
5. Find the four edges to a fraction of a pixel and intersect them for the exact corners.

What it does with the result matters as much as the detection:

- **Sure (50% or more):** it shows a green outline, then hangs the poster there.
- **Not sure:** white kitchen cabinets also have the A4 shape. It shows every candidate and asks
  *Welke is je A4'tje?* One tap fixes it. It never picks between two different sizes on its own.
- **Nothing found:** it says so, and the customer drags two points by hand.

To be precise about what this is: the detector is written by hand, not a trained model. I tested it on seven
drawn wall photos where the true size is known
([test page](https://kjamesjitkul-maker.github.io/helloprint-ar-poster/tools/detect-test.html)): all seven pass,
within 0.4% of the real size. Drawn photos are not real photos. Real customer photos are the next test.

**The AR itself** uses Google's model-viewer. The 3D poster is built in the browser from the chosen design, at
the exact size in metres, so there is no 3D file per product to maintain.

## What I would do next at HelloPrint

1. **Measure it first.** Put the button on the product page for half of the visitors and compare: conversion,
   which sizes people choose, and reprints or support tickets caused by a wrong size. If those numbers do not
   move, the feature is not worth more work.
2. **Train the A4 finder on real photos.** Replace steps 2 to 4 with a small detector trained on customer photos,
   running on the device. It could also use doors, sockets and light switches as scale references, so the
   customer does not need a sheet of paper at all.
3. **Generate the 3D files on a server.** Android's Scene Viewer needs a real file address, which is why this demo
   uses WebXR on Android. A server-side GLB and USDZ per order would also make AR links shareable.
4. **Reuse it for every product with a size.** Canvas prints, banners, roll-up displays, flags and stickers all
   have the same problem.

## Honest notes

- The A2 / 135 g gloss prices are HelloPrint's own, copied on 17 December 2026. Other sizes and materials use an
  estimate, and the material lists for Mat, Voor buiten, Eco and the others are made up for the demo.
- Delivery dates are worked out from today with a simple rule (1, 3 or 5 working days), not HelloPrint's real
  planning.
- Only the poster options work. The header, menu, footer and chat look the same but do nothing. Nothing is
  ordered: *In winkelwagen* only shows a message.
- The page layout, texts, product photos and logo belong to HelloPrint. I copied the public poster page only to
  show the feature in its real context. The repository is public because free GitHub Pages requires it; the page
  asks search engines not to index it.

## Run it locally

```bash
python3 -m http.server 8766
```

Run it from this folder and open http://localhost:8766/. Everything works locally except real AR on a phone,
which needs an https address (the live demo has one).

Direct links to each view: `#ar=room`, `#ar=photo&sample=1`, `#ar=3d`, `#ar=sim`.
The A4 finder test page is at `tools/detect-test.html`.

## How it is built

- `tools/build.py` turns a snapshot of the live page (`tools/source/payload.json`) into `index.html`,
  `css/helloprint.css` and `img/`. It stamps every CSS and JS file with a version, so browsers never keep an old
  copy. Run `python3 -I tools/build.py` after any change.
- `js/page.js`: the poster options, prices and delivery dates. `js/ar.js`: the AR studio and the file check.
- `js/detect.js`: the automatic A4 finder. `tools/make_test_photos.py` draws its test photos.
- `js/glb.js`: builds the 3D poster in the browser. `js/arsim.js`: the AR simulation (three.js, loaded only when
  the tab opens). `js/designs.js`: the sample designs.
- `css/demo.css`: everything added on top of HelloPrint's own styles.

Third-party code: [model-viewer](https://github.com/google/model-viewer) 4.4.0 (Apache-2.0),
[three.js](https://threejs.org) 0.171.0 (MIT, see `vendor/three-LICENSE.txt`),
[qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4 (MIT) and the
[Inter](https://rsms.me/inter/) font (SIL Open Font License).
