# F05 — Plano

1. `src/checkin/service.ts`: `checkIn(eventId, eventStatus, code)` → mensagem; `getPanel(eventId)`.
2. `src/checkin/sections.ts`: `registerCheckinSections()` — seções `checkin` e `panel`.
3. `src/checkin/routes.ts`: `POST /org/events/:id/checkin`.
4. Registrar seções e router em `src/features.ts`.
5. `test/f05-checkin-panel.test.ts`.
6. Gates verdes; PR para `main`.
