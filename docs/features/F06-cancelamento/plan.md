# F06 — Plano

1. `src/cancel/service.ts`: `cancelEvent(organizerId, eventId)` transacional.
2. `src/cancel/sections.ts`: `registerCancelSection()`.
3. `src/cancel/routes.ts`: `POST /org/events/:id/cancel`.
4. Registrar em `src/features.ts`.
5. `test/f06-cancel.test.ts`.
6. Gates verdes; PR para `main`.
