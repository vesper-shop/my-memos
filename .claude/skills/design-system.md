# Skill: design-system

Load this when writing or reviewing styles, colors, fonts or themes in this project.

1. Read `docs/DESIGN.md`. Values live in `@my-design/ui`: `styles/tokens.css` and `styles/themes/my-memos.css`.
2. Use semantic tokens through Tailwind classes. No raw hex and no `--palette-*` in components.
3. The dark theme is `.dark` on `<html>`. Do not switch colors per element.
4. The accent covers at most 5% of the page.
5. Font weight stays at 600 or below.
6. Style a shared component in the my-design repository, not here.
