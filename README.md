# TimeThreads

An interactive graph of historical figures (starting with U.S. senators) and the
connections between them. Signed-in users can explore the graph, propose new
connections, vote on them, discuss them in threads, and star topics to follow.

Built with React + TypeScript (Vite), Cytoscape.js for the graph, and Firebase
(Auth, Firestore, Hosting). Live site: https://timethreads.web.app

## Quick start

Requires Node.js 22+.

```sh
cd timethreads
npm install
cp .env.example .env.local   # then fill in the Firebase web config
npm run dev
```

Full step-by-step setup (Firebase config, deploying, the data pipeline, team
rules) is in [SETUP.txt](SETUP.txt).

## Project layout

| Path | What's there |
|------|--------------|
| `timethreads/src/` | The web app (pages, `components/`, `firebase.ts`) |
| `timethreads/src/schema.ts` | Firestore collections and fields |
| `timethreads/src/actions.ts` | All Firestore writes go through these helpers |
| `timethreads/src/data/`, `src/nodes/` | Graph data (senators, edges) |
| `timethreads/scripts/` | `upload_graph.py` (push graph to Firestore), `seed.ts` |
| `timethreads/tests/` | Security rules tests |
| `firestore.rules` | Firestore security rules |

## Scripts (run in `timethreads/`)

| Command | Does |
|---------|------|
| `npm run dev` | Start the dev server |
| `npm run build` | Type-check and build |
| `npm run lint` | Lint with oxlint |
| `npm run test:rules` | Test security rules on a local emulator (needs Java + Firebase CLI) |
| `npm run emulators` | Run the Firestore emulator |
| `npm run seed` | Seed data |

## Notes

- Free Firebase plan only: don't upgrade to Blaze or add Cloud Functions.
- Never commit `.env.local` or service account keys (both are gitignored).
