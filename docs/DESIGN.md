# Design System

Warm earth light, warm charcoal dark. One theme, two modes, no brand noise.

## Where Values Live

Colors, radii, shadows, fonts and component styles come from `@my-design/ui`. This site uses its `my-memos` look, set by `data-theme` on `<html>` in `apps/memos/void.config.ts`. `apps/memos/src/app.css` imports the tokens, the look, and the styles of the components in use.

Application UI uses the semantic tokens only, through Tailwind classes such as `bg-muted`, `text-muted-foreground` and `rounded-lg`. Generated OG images, sandboxed visual documents and official brand artwork cannot inherit CSS and may hold their own colors.

Headings stop at weight 600: browsers fake heavier weights for Chinese and Japanese and spoil the strokes.

## Brand Accent — 蘇芳色 Suou-iro

蘇芳色（すおういろ）is the color of dye extracted from the heartwood of the sappan tree (_Caesalpinia sappan_), used in Heian-era court robes and noble garments. A deep, subdued rose-crimson with low saturation — stately without being loud, warm without being bright. The name carries the weight of classical refinement: beauty that asserts itself through depth, not through display.

It is `#963c5a` on paper and `#d8a0b2` on charcoal, both above 6 : 1.

## Theme Switching

The dark theme is the `.dark` class on `<html>`. An inline script in the `head` field of `apps/memos/void.config.ts` sets it before first paint, from `my-memos:theme` in `localStorage` or the system preference. `Masthead` owns the toggle and uses `revealTheme` from `@my-design/ui/theme`.

## Avatars

`UserAvatar` always needs a meaningful `name`. Do not use `?` as a placeholder: it hides whether identity data is absent or the viewer is anonymous.

## Principles

1. **Warm light, warm dark** — both modes use warm palettes; the accent is the only element with strong chromatic identity.
2. **Semantic tokens in application UI** — standalone renderers and official brand artwork are explicit boundary exceptions.
3. **Accent is restrained** — covers ≤ 5 % of visible area. CTA buttons, focus rings, links only.
4. **Low saturation always** — if a new color feels vivid, it is wrong for this system.
5. **Breathing room** — generous whitespace is a feature, not a gap to fill.
6. **One-off dimming uses `color-mix`** — for example `color-mix(in srgb, var(--color-foreground) 60%, transparent)`, not a new token.
7. **Owner controls stay with the owner** — memo cards render pin, favorite, edit, archive and delete only for the signed-in owner; visitors see tags and Share.

## Open Graph Images

Generated memo cards use the light warm-earth palette as an explicit standalone-renderer boundary. The layout pairs a paper card on an oat field with a compact Suou-iro identity mark, large serif memo text, restrained tag badges, and a fixed source bar. The accent remains below 5% of the image area; gradients, texture patterns, decorative slogans, and borrowed third-party brand colors are intentionally excluded.
