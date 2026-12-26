# `features/media`

Images of the topics. Everything happens in the browser.

- `images.ts` — reads a file (chooser, paste, drop), shrinks it if needed and stores it; gives the URL of a stored picture.
- `TopicPicture.tsx` — the image of a topic in the editor, with its resize handle.
- `portable.ts` — images as data URLs inside JSON files, validated by their first bytes on import.

The bytes are in the `assets` store of IndexedDB (`services/assets.ts`); topics only refer to them (`model/media.ts`).
