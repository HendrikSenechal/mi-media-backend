# Content planner: connecting the photo pipeline

The photo pipeline on the NAS (bachelor's project *Automatische categorisering
en gepersonaliseerde esthetische beoordeling van nachtlevenfoto's*) categorises
and scores each album's photos. The content planner that builds on it reads the
planning context from this backend and puts suggested posts in the social media
planner, where the team approves them. This page is the contract between the two.

```
NAS (Python, PostgreSQL + pgvector)            Backend (NestJS, MySQL)
  album → categories + scores ──┐
                                ├─ GET  /api/context/planning?from&to
  content planner ──────────────┤
                                └─ PUT  /api/social-posts/suggestions
                                                      ↓
                                     Webapp: Sociale media (status "Voorstel")
                                     → the team changes, takes over or deletes it
```

## Access

- Set `PLANNER_API_KEY` in the backend's env (a long random string) and the same
  value on the NAS. Without it the planner has no access.
- Send it in the `X-Api-Key` header. No account and no JWT are needed.
- The key only works on these routes; any other route answers 403:
  - `GET /api/context/planning`
  - `GET /api/context/items`
  - `GET /api/context/calendar`
  - `GET /api/reference-posts`
  - `GET /api/social-posts`
  - `GET /api/social-posts/:id`
  - `PUT /api/social-posts/suggestions`
- The full schemas are in Swagger (`/docs` on the backend), so a typed
  Python client can be generated from it.

## 1. Read the context

`GET /api/context/planning?from=2027-07-01&to=2027-07-31` returns:

| Field | What |
| --- | --- |
| `profile` | Who we are (`business`, a prompt-ready text), `timezone` (Europe/Brussels), `language` (nl), `niches`, `nicheOfCategory`, `platforms`, `contentTypes`, `captionLimits`, `maxPhotos` (20), `usefulFrom` (40). |
| `items` | Context that is still usable in that period and useful (relevance ≥ 40) or pinned. Pinned items come first, then by relevance. Each item has `relevance` (0-100), `reason`, `niches`, `platforms`, `eventDate`, `relevantUntil`, `url`. Hidden items are left out. |
| `calendar` | Holidays, theme days, seasons and the team's own dated items in the period. |
| `references` | Per platform the newest active reference posts (at most 15), from the webapp's Referentieposts tab: texts in the tone we want. Give them to the AI as examples when it writes a caption for that platform. Each has `caption`, `contentType`, `niches`, `own` (ours or another account's) and `notes` (what's good about it). |
| `posts` | What is planned already, plus the 30 days before `from`: plan around it and don't reuse its photos (`photoRefs`). `replaceable: true` marks the planner's own untouched suggestions, which the next run replaces. |

Niches line up with a commission's category, and an album is a commission:
`nicheOfCategory` maps `event`, `corporate`, `nightlife` and `wedding` to
themselves and `other` to `general`.

## 2. Put the suggestions

`PUT /api/social-posts/suggestions`

```json
{
  "from": "2027-07-01",
  "to": "2027-07-31",
  "modelVersion": "siglip2-base@2027-04-02/heads-v3/planner-0.2",
  "posts": [
    {
      "title": "Gentse Feesten: de beste nachten",
      "caption": "Tien dagen feest in onze stad 🎉 …",
      "platforms": ["instagram", "facebook"],
      "contentType": "carousel",
      "plannedAt": "2027-07-16T19:00",
      "commissionId": 92,
      "contextItemIds": [14, 31],
      "reason": "Gentse Feesten (relevantie 90); de 6 hoogst gescoorde dansvloerfoto's.",
      "photos": [
        { "ref": "2027-07-volta/IMG_0412", "thumbnailUrl": "https://nas.example/thumbs/IMG_0412.jpg", "category": "dansvloer", "score": 1.82 }
      ]
    }
  ]
}
```

- **Repeatable.** The planner's earlier suggestions in `from`–`to` that nobody
  touched (still "Voorstel", never changed) are removed first. Suggestions the
  team edited or took over always stay. The answer is `{ removed, added, ids }`.
- **Times** (`plannedAt`) are local Belgian time.
- **Unknown references are dropped.** A `commissionId` or `contextItemIds`
  entry that doesn't exist is left out without an error.
- **Model version.** `modelVersion` is stored with every post, as the
  proposal's deployment phase asks.
- **Limits.** At most 200 posts per call and 20 photos per post. Captions
  longer than a platform's limit are allowed, but the webapp warns about them.

## Photos and the GDPR

- Only references leave the NAS: `ref`, `category`, `score` and an optional
  `thumbnailUrl`.
- The backend never receives or stores the photo itself. The webapp shows the
  thumbnail straight from the NAS, so serve small thumbnails over HTTPS to
  signed-in users only.
- Don't send photos of people to the cloud AI models for captions. Write
  captions from the context and the photo's category instead.
- The context agents only search public web pages; no photos are involved.

## Measuring use (evaluation)

- Suggestions keep `origin: "planner"`, also after the team changes the status.
- Taken over: `origin = 'planner'` and status `draft` or `confirmed`.
- Ignored: still `suggested` after their date.
- Rejected suggestions are deleted, so count them on the NAS side (what was
  sent minus what is still there).

## Python sketch

```python
import requests

API = "https://api.mircophoto.be/api"
HEADERS = {"X-Api-Key": PLANNER_API_KEY}

context = requests.get(f"{API}/context/planning",
                       params={"from": "2027-07-01", "to": "2027-07-31"},
                       headers=HEADERS, timeout=30).json()
used = {ref for post in context["posts"] for ref in post["photoRefs"]}
posts = plan(context, photos_from_pgvector(exclude=used))  # the planner
result = requests.put(f"{API}/social-posts/suggestions", headers=HEADERS, timeout=60, json={
    "from": "2027-07-01", "to": "2027-07-31",
    "modelVersion": MODEL_VERSION, "posts": posts,
}).json()
```
