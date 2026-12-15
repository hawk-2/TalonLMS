# TalonLMS

## Web

From the repository root with Node 24, run `npm ci` and `npm run dev`. Open http://localhost:5173.

The [Figma Overview](https://www.figma.com/design/HSWu8sOPm58Si27e2Wajfc/?node-id=19-1210) uses demo assignments. Search by course, review the suggested Algebra II block and save it in this browser. Classroom, Planner, Intelligence and Settings are partial views. Live adapters are currently available through the mobile gateway only.

Run `npm run build` to check TypeScript and build web/dist. Run `npx playwright install chromium` once before `npm test`.

## Mobile

[Expo app and local gateway](mobile/README.md) — run the mobile commands from `mobile/`.
