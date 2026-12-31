---
name: read-memos
description: Search and read public memos on memos.kawa.ee. Use when asked what was noted on a topic, tag or day.
---

# Read the memos

`GET https://memos.kawa.ee/api/memos` returns `{ memos, nextCursor }` and needs no credential for
public memos.

- Filter with `search`, `tags` (comma-separated, any match) or `date` (`YYYY-MM-DD`, UTC).
- Page with `limit` (up to 100) and `cursor`, using the returned `nextCursor` until it is null.
- Read one memo as Markdown at `https://memos.kawa.ee/memo/<id>.md` and cite
  `https://memos.kawa.ee/memo/<id>`.

Parameters and response shapes are in `https://memos.kawa.ee/api/openapi.json`. Writing needs the
owner's token: see `https://memos.kawa.ee/auth.md`.
