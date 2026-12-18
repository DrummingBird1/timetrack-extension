# Store screenshots

The Chrome Web Store needs 1–5 screenshots (1280×800, JPEG or 24-bit PNG) that show
the extension's **actual** UI. These are captured from the real, loaded extension in a
browser with deterministic synthetic browsing data — nothing is mocked up by hand.

| File | Shows |
|------|-------|
| `01-overview.jpg` | Dashboard → Overview: summary cards, insights, trend chart, categories, budget |
| `02-site-detail.jpg` | Dashboard → Sites: a site's drill-down with the visit-length distribution |
| `03-insights.jpg` | Dashboard → Insights: heatmap, focus-score trend, focus history |
| `04-popup.jpg` | The toolbar popup (live counter, focus mode, top sites) |
| `05-time-limit.jpg` | The page that replaces a site when its limit for the day is used up |

There is a full set for every interface language, in a folder by language code (`he`, `en`, `ar`,
`ru`, `es`, `fr`), each captured with the interface and the sample data in that language and in its
direction (right to left in Hebrew and Arabic). Each language's listing gets its own folder's pictures,
and the matching promo tile and marquee from `store-assets/promo/<lang>/`; a picture is never replaced
by another language's.

## Regenerate

After any UI change, or a version bump (the sidebar shows the version):

```bash
cd dist
pnpm install
pnpm exec puppeteer browsers install chrome     # once; Chrome for Testing
node tools/screenshots.mjs --langs all          # all six languages
node tools/promo-tiles.mjs                      # promo tile + marquee per language, from <lang>/*.jpg
```

Dashboard shots use a 1600×1000 layout rendered at 0.8× so a 1280×800 frame holds the
charts below the summary cards. The popup (380 px wide) is centred on a 1280×800 canvas.

Look at the output before uploading — the generator can't tell you a screenshot looks
wrong, only that it rendered.
