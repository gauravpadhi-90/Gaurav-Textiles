# Gaurav Textile

Phone and computer web app for Gaurav Textile (viscose RFD, job work).
Staff type each paper delivery challan into a phone form; the app works out the
Vyapar bills (one per party per day, one line per lot) and the PC script makes them
in Vyapar and marks them back here.

Separate from the Tashi Creation app: its own Firebase project, its own data, its own
colours (indigo and amber). Works in a computer browser and installs on phones as an app.

## Screens

- **Home**: today's and this month's meters, bills waiting, latest challans.
- **Challans**: search and filter; new challan form (challan no. fills in by itself,
  party and quality suggest from earlier ones, many lots per challan, "Save and start next").
- **Bills**: *To make* shows each bill exactly as Vyapar will print it (Item, HSN/SAC,
  P CH No., LOT No., CH No., CH Date, F.Meter, Rate, Amount, CGST/SGST or IGST, round off).
  *Made* lists bills with their Vyapar invoice no.; a bill can be undone.
- **Parties**: GSTIN, address, rate per meter from a date, and a rate for one quality.
- **Reports**: month view by party and by quality, CSV download.
- **More**: English / Hindi, GST % and HSN/SAC, quality list, backup download, change history.

## Rules the bill follows

- Amounts are worked out in paise: meters × rate rounded to the paisa per line.
- GST 5 % by default. Party in Gujarat (GSTIN starting 24): CGST + SGST, each half
  rounded to the paisa. Other states: IGST.
- Total rounded to the rupee, difference shown as Round Off (as Vyapar does).
- `npm test` checks this against a real bill (Fy26-27/82: 2813 m and 2837.5 m at
  ₹1.60 → ₹9,493 with ₹0.16 round off).

## Data (Firestore)

| Collection | What |
| --- | --- |
| `challans/{id}` | `{ no, date, party, lots: [{ lot, pch, quality, meters }], by, at, createdBy, bill?: { id, no, date, amount }, deleted? }` |
| `parties/{id}` | `{ name, gstin, address, rates: [{ from, rate }], qualityRates: { quality: [{ from, rate }] } }` |
| `settings/main` | `{ gst, hsn, qualities: [] }` |
| `log/{id}` | `{ action, what, by, at }` |

A challan is never removed, only marked `deleted`. History can't be edited.

## Run

```
npm install
npm run dev     # local
npm test
npm run build   # to dist/
```

While `src/config.js` has `firebaseConfig = null`, the app runs in trial mode and keeps
data only in that browser.

## Where it runs

Every push to `main` tests, builds and publishes the app with GitHub Pages:
https://gauravpadhi-90.github.io/Gaurav-Textiles/

On a phone, open that link and use **Install app** (More screen), or on iPhone Share >
Add to Home Screen. It then opens full screen like an app and starts without signal.

## Shared data (one-time)

Until Firebase is set up, each phone keeps its own data (trial mode). To share one set of
data between all phones and the office PC:

1. Create a Firebase project for Gaurav Textile. Turn on Firestore and Email/Password sign-in,
   and add the staff sign-in under Authentication > Users.
2. Put the web app's config in `src/config.js` and publish `firestore.rules`.
