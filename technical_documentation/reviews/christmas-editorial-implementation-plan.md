# Christmas costume — implementation and handoff

Date: 2026-12-04. Status: implemented and verified locally.

## Approved appearance

- Deep forest green #1c3225 with gold #d0ac65 and cream reading surfaces throughout customer-facing pages. Admin pages retain their existing design.
- The same compact header on every page, including home: white Atelier Marie, the supplied hat centered over A, larger controls, and tighter centered navigation links. All six original page destinations remain present.
- Hero M: static soft white, 165px wide on desktop, 120px on mobile, 108px on narrow mobile. Its drawing animation was removed at the user's request. The separate Santa entrance remains enabled.
- “Christmas at the atelier · 2026” shares the M's row, aligns with its bottom, and ends at the headline's right edge. Desktop top padding was reduced from 80px to 56px.
- Approved Christmas headline/description in English and Bulgarian. “Small treasures.” is white; “Warm Christmas moments.” is gold. The duplicate hero name was removed.
- Shop Collection retains its configured label and destination. The adjacent Christmas Collection button links to /products?labels=christmas, explicitly selected by the user.
- The hero photo blends into green through a broad gradient, with the photo's left boundary hidden under the opaque region. Three bold gold hanging ornaments remain at the upper right.
- Product bookmarks are on the left; the green corner garland stays at the upper right, clear of the saved-item control in grid, compact and list views.
- Original homepage information/category cards have champagne-gold backgrounds. The language trigger uses a simple gold-text hover with a clear keyboard focus underline, without the glowing box.
- The closing bow and seasonal message are gold. All original footer information and links remain below them.
- No discarded promotional slogan, prototype navigation, old product ribbons, or “Explore the pieces below” button was introduced.

## Integration and preservation

The costume extends existing frontend components, rather than replacing the homepage with the static prototype. A single flag in frontend/lib/christmas.ts controls scoped styles and decorative components.

LocaleChrome marks public pages with a CSS-module class. Scoped semantic color overrides cover customer pages and body-level overlays; admin routes bypass the marker. Header/Footer keep their original navigation and controls. The seasonal stylesheet accounts for the existing isolated shop filter drawer so the sticky header cannot cover its close control.

Preserved: CMS section order and content outside the approved temporary hero wording, product imagery sources, metadata, search/filter/sort controls, gallery behavior, featured carousel, stock notes, prices, saved products, cart, checkout/account/order flows, mobile menu focus behavior, locale switching, managed announcement campaigns, all footer/legal links and cookie settings.

The Christmas hero text is a presentation override only. Original hero wording remains in the CMS and returns automatically when the flag is disabled. No database, API, authentication, commerce, admin architecture, or dependency changes were needed.

## Santa entrance

Uses the supplied Santa-and-sleigh artwork, optimized to a transparent WebP of approximately 96 KB. The sleigh moves from lower left to upper right over 6.4 seconds, shrinks, becomes a brief star, then disappears.

It plays once per browser-tab session, shared across locales. Refreshing the same tab does not replay it; a fresh tab does. It checks reduced-motion preference before starting, decodes the asset first, skips safely if storage is unavailable, and cleans up on completion, navigation, hidden tab, resize, scrolling away or a motion-preference change. The overlay is decorative, non-focusable, non-interactive and below navigation/cart/consent overlays.

## Validation

- 71 targeted frontend tests covering seasonal lifecycle, reversible hero wording, public/admin scope, header/auth/locale navigation, footer link preservation, featured carousel, homepage and cart behavior.
- Frontend TypeScript check.
- English/Bulgarian homepage at seven widths from 320px to 1728px; final copy, both CTAs, header consistency, decorations and overflow checks.
- Eleven customer route types in both locales at desktop/mobile sizes; admin scope exclusion.
- Browser checks for grid/compact/list views, saved-item toggling, filters, cart and the existing login redirect. Actual OAuth completion/payment submission was not attempted.
- Actual local storefront checks with the real local API: gold cards, quiet language hover, bookmark/garland geometry and working filters. Commerce interaction tests also used isolated mock data.
- Desktop/mobile sleigh path, shrinking, star, cleanup, session suppression and blocked storage.

Captures and JSON reports are in design-previews/christmas/review. Earlier comparison previews are retained. The working local storefront is http://localhost:3000/en. A separate mock QA instance uses port 3001 with NEXT_DIST_DIR=.next-dev/christmas-qa; it must not share the main dev server's build directory. Photography aliases under design-previews/christmas/static are local QA fixtures only.

## Removal

Set CHRISTMAS_ENABLED to false in frontend/lib/christmas.ts and rebuild/redeploy. This removes public seasonal colors, header hat, hero override and ornaments, card garlands, seasonal closing and Santa entrance. The original hero wording and ordinary storefront styles return; no CMS rollback is required. There is no automatic calendar scheduling. The existing original content remains authoritative when the flag is off.
