# Atelier Marie — Christmas design previews

Open `index.html` in a browser, or open either option directly:

- `option-01-winter-atelier.html` — Winter Atelier: ivory, fine line art, baubles, delicate ribbons.
- `option-02-velvet-christmas.html` — Velvet Christmas: cranberry, warm gold, fuller bows.
- `option-03-forest-christmas.html` — Revised direction: deeper forest green, three bold Winter Atelier hanging ornaments in warm gold, the reference Santa hat, and Santa's sleigh flying upward and right, shrinking into a fading star.

Option 4 (option-04-deep-forest-christmas.html) is a separate, deeper-green comparison using deep-forest-preview.css. Option 3 retains its existing colors and decoration. Both keep the three golden ornaments and the same sleigh animation.

The third direction uses local cutouts from `.codex/photos/Image (5).jpeg` (hat) and `.codex/photos/Image (4).jpeg` (sleigh). Its separate `forest-preview.css` and `forest-preview.js` leave the first two options intact. Use **Replay sleigh** to repeat its entrance.

Both include the logo hat, a walking reindeer, local navigation, a comparison switcher, and an EN/BG copy toggle. The Replay reindeer button reruns the entrance; reduced-motion preferences suppress it. Mobile places the crossing within the opening photograph so it is visible without scrolling.

These are independent design concepts, not integrated storefront changes. Product photography comes from existing repository assets. Captions, selection, and seasonal copy are illustrative. There are no checkout actions, live content writes, analytics, external assets, or package dependencies.

The entrance automatically plays once per page opening in these previews to make comparison easy. Production session frequency, final artwork, copy, and content selection remain subject to approval under the implementation plan.

All resources are local; keep this folder together when copying it. To serve it over HTTP from the repository root:

```sh
python3 -m http.server 8766 --bind 127.0.0.1 --directory design-previews/christmas
```

Then open http://127.0.0.1:8766/.

Browser review captures and the validation report are in `review/`.

Option 5 (option-05-editorial-header.html) is the separate header comparison: full-width deep green, a gold wordmark, ivory navigation, gold active link, a fine gold bottom divider, and alignment with the hero text. It snapshots the latest option 4 changes, including the removed collection link and the larger gold closing ribbon. Option 4 retains its pale header.

Option 6 (option-06-centered-header.html) places the large white brand name beside the existing M in the hero, with balanced, larger navigation in the header. Product images use the fine gold corner bow, curling ribbon, and stars requested in .codex/photos/img_4.png. The announcement strip remains removed; the closing gold ribbon remains. Earlier options are preserved for comparison.
