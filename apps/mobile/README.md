# @gym/mobile (stub)

The future iOS/Android member app. Today it holds only the app's launch logic
(`src/launch.ts`: forced-update check, sign-in state, gym picker), written
against the shared `@gym/api` client and tested in Node. There is **no Expo
dependency yet** on purpose: Expo pulls in hundreds of packages, and we only
want that weight (and its audit surface) once Phase 2 starts.

See the plan doc for when that is (after 3 Lions bills one clean cycle).

## Turning this into the Expo app (Phase 2)

1. In this folder, add Expo with the current SDK's pinned versions:
   `pnpm dlx create-expo-app@<exact version> . --template blank-typescript`
   then pin every dependency exactly (no `^`) and run `pnpm audit`.
2. Add `expo-secure-store` and implement `TokenStore` with it.
3. Server side: enable Better Auth's `bearer` plugin and accept
   `Authorization: Bearer` in `requireApiUser` (apps/web/src/lib/api/v1.ts).
   Keep cookies-only for the browser.
4. Call `launch()` from the root layout and route on its `screen`.
5. EAS: `eas.json` with `preview` and `production` channels, `runtimeVersion`
   policy `fingerprint`, then `eas build` / `eas update` (release steps in
   docs/mobile.md).

Rules: talk to the server only through `@gym/api` (`/api/v1`), never import
`@gym/db` or anything server-only.
