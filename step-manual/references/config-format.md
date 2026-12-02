# config.json

What the user told you about their systems. Write it from their answers, then let them check it.

```json
{
  "testData": "ready",
  "systems": {
    "shop":  { "name": "Shop",  "kind": "test", "base": "http://localhost:3000", "confirmedTestHost": "localhost:3000" },
    "stock": { "name": "Stock", "kind": "test", "base": "http://localhost:4000", "confirmedTestHost": "localhost:4000",
               "writes": ["POST ^/api/receive$"], "viewport": { "width": 1280, "height": 800 } },
    "web":   { "name": "Public site", "kind": "public", "base": "https://example.com", "confirmedPublicHost": "example.com" },
    "desk":  { "name": "Desktop program", "kind": "pictures" }
  },
  "links": [{ "from": "shop", "to": "stock", "what": "Paid orders" }]
}
```

| Field | Rule |
| --- | --- |
| `testData` | `"none"`: screens are already filled. `"needed"`: make it first, no picture is taken. `"ready"`: made, and the user saw it. |
| `kind` | `test`: a test system. `public`: a site open to everybody, with no sign-in and no writes. `pictures`: the user gives the pictures. A production system is never a `test` one. |
| `confirmedTestHost`, `confirmedPublicHost` | Copy the host here only after the user said what it is. |
| `links` | Which system sends what to which. Leave it out when they do not connect. It becomes the "How the systems connect" page. |
| `writes` | Requests that may change data, as `METHOD ^path pattern`. Test systems only. Empty blocks them all. Many apps also search or load with POST, so a page that stays empty may need a rule. |
