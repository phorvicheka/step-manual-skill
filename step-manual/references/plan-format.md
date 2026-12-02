# plan.json

Systems are named in `config.json` (see config-format.md).

Any text is either `"one text"` or one text per language: `{ "km": "...", "en": "..." }`. The first language prints bold.

```json
{
  "title": { "km": "សៀវភៅណែនាំ", "en": "User manual" },
  "subtitle": "Orders", "date": "2026-12-04", "accent": "#1D4ED8", "font": "Leelawadee UI",
  "flows": [{
    "title": "Send an order to stock",
    "diagram": ["Make the order", "Push to stock", "Check in stock"],
    "slides": [{
      "id": "push-order",
      "title": "Push the order",
      "panels": [
        { "system": "shop", "capture": { "path": "/orders/1", "actions": [{ "click": "text=Details" }] },
          "marks": [{ "n": 1, "selector": "#push" }], "hide": [".phone"] },
        { "system": "stock", "shot": "raw/stock.png", "marks": [{ "n": 2, "box": [0.1, 0.3, 0.2, 0.08] }] }
      ],
      "steps": [{ "n": 1, "text": "Click Push." }, { "n": 2, "text": "The order shows here." }],
      "deck": true, "notes": "Speaker notes"
    }]
  }],
  "problems": [{ "problem": "The order is not in stock.", "fix": "Push it again, then reload the page." }],
  "contact": "Help desk, extension 100",
  "labels": { "contents": "Contents", "map": "How the systems connect", "problems": "Common problems", "contact": "Contact" }
}
```

| Field | Rule |
| --- | --- |
| `panels` | 1 or 2. Two panels print side by side. |
| `marks` | At most 5 per panel. Numbers continue across both panels. Each needs a step with the same number, and the other way round. |
| `box` | `[left, top, width, height]` as parts of the picture, 0 to 1. |
| `shot` | A picture path inside the work folder, such as `raw/name.png`. |
| `capture.actions` | In order: `{ "click": selector }`, `{ "fill": { "selector": "", "value": "" } }`, `{ "select": { "selector": "", "value": "" } }`, `{ "press": "Enter" }`, `{ "wait": selector }` |
| `capture.scrollTo` | A selector to scroll into view before the picture. |
| `hide` | Covered with a solid grey box: selectors with `capture`, boxes with `shot`. |
| `deck` | `false` keeps the page in the PDF only. Default `true`. |
| `confirmedTestHost` | Copy the host here only after the user said it is a test system. |
| `replace` | With `capture` only: `[{ "selector": ".name", "text": "Sok Test" }]` swaps real text for fake text. The picture is refused while a real value still shows on the page. Select only the private part: every piece of the old text is checked, labels too. The check cannot read pictures, canvas, text drawn by CSS, a one-letter value or a closed `<template shadowrootmode>`, so open every image. |
| `problems` | Write them from the app's real error messages. |

A selector must match exactly one thing. Saves, WebSockets and web workers are blocked, and a page may not leave its confirmed host.
A page must fit on one PDF page; the build stops when one is too full.
Take the picture before the save, then a second one after, when the result must show.
