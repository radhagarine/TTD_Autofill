# TTD Booking Autofill

A small Chrome extension (Manifest V3) that autofills pilgrim details on the
TTD (Tirumala Tirupati Devasthanams) darshan ticket booking site. Save your
party's details once, then on booking day click **Fill All Details** to populate
the form for every passenger row.

> **Disclaimer:** This is an independent third-party tool. Not affiliated with,
> endorsed by, or connected to Tirumala Tirupati Devasthanams (TTD). It only fills
> visible form fields that you could type yourself — you still solve any CAPTCHA
> and click submit. Your data is stored locally on your device only.

## Features

- Save up to 10 pilgrims (name, age, gender, ID proof type, ID number).
- Save shared "general" details (email, city, state, country, pincode, gothram).
- Add / edit / delete pilgrims and reorder them with ▲ / ▼ (order maps to form rows).
- One-click **Fill All Details**, plus **General Only**, **Fill One**, and **Inspect** (debug).
- JSON **export / import** to back up or move your data.

## Install (load unpacked)

1. Open `chrome://extensions` in Chrome.
2. Enable **Developer mode** (top-right).
3. Click **Load unpacked** and select this repository's root folder.
4. Pin the extension and open its popup to enter your details.

No build step is required — it is plain HTML/CSS/JS.

## Usage

1. Open the extension popup and fill in **General Details** and your **Pilgrims**.
2. Go to the TTD booking page (`ttdevasthanams.ap.gov.in` or `tirupatibalaji.ap.gov.in`),
   log in, and reach the passenger-details step. Select the correct number of
   passengers on the site first — pilgrims map to rows in order, and extras are skipped.
3. Open the popup and click **Fill All Details**. A status line reports how many
   fields were filled (e.g. `Form filled - General: 6/6, Pilgrims: 15/15 fields`).
4. Review the form, complete anything not auto-filled (e.g. file uploads), and submit.

If a fill fails with "Open the TTD booking page first", make sure the active tab
is the booking page and reload it, then try again.

## How it works

- `popup.html` / `popup.js` / `popup.css` — the UI. Stores data in
  `chrome.storage.local` under keys `ttdPilgrims` and `ttdGeneral`, and sends the
  saved data to the page via `chrome.tabs.sendMessage` (with a `chrome.scripting`
  re-injection fallback if the content script isn't loaded yet).
- `content.js` — the autofill engine injected on the TTD domains. It locates
  pilgrim rows (via a selector cascade plus a domain-agnostic name-token grouping
  fallback), matches each field by a list of name "variants" case-insensitively,
  and sets values with the native value setter + bubbling `input`/`change`/`blur`
  events so the site's React form registers them. Handles native `<select>` and
  custom `.dropdown_scroll` dropdowns.

## Testing offline

`test/mock-form.html` replicates the TTD field `name` attributes (a `.table_tr`
table with native and custom dropdowns, plus the general block) so the engine can
be exercised without a login. Serve it locally and load the engine against it:

```sh
python3 -m http.server 8899
# then open http://localhost:8899/test/mock-form.html?rows=3
```

Use `?rows=N` to change the number of pilgrim rows.

## Notes & limitations

- **File uploads can't be auto-filled** (browsers forbid setting `<input type=file>`
  values programmatically), so Aadhaar/photo uploads must be done manually.
- Government sites change markup without notice; if fills start missing, the field
  name "variants" in `content.js` are the first thing to update. The partial-fill
  counts in the status line make misses visible.
- Aadhaar numbers are validated to be exactly 12 digits before saving.
