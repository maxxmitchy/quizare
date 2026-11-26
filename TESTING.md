# QUIZARE — Testing & Verification Guide

## Test layers

1. **Frontend TypeScript and unit tests**
   - `npm run lint`
   - `npm test`
2. **Firestore security rules**
   - `npm run lint:rules`
   - `npm run test:rules` (local Firestore emulator; isolated `demo-quizare` project)
3. **Trusted backend**
   - `cd backend && npm run typecheck && npm test`
4. **Auth and authorization integration**
   - `npm run test:authz` starts local Auth and Firestore emulators with the isolated `demo-quizare` project.
5. **Browser and responsive end-to-end tests**
   - Playwright Chromium, driven by `playwright.config.ts`.
   - The web server runs inside Firebase Auth and Firestore emulators.
   - E2E mode is explicitly enabled and accepts only the `demo-quizare` project.
   - No service-account secret or production credentials are used.
   - Responsive checks cover 320, 360, 390, 768, 1024, 1280, and 1440 CSS pixels.
   - Browser diagnostics (trace, screenshot, video and HTML report) are retained for failed runs/CI artifacts.

## Local setup

Requirements: Node.js 22+, npm, Java 21+ (Firebase emulators), and the repository dependencies.

```bash
npm ci
cd backend && npm ci && cd ..

# Install Playwright as an ephemeral development tool.
# This deliberately does not modify package.json or package-lock.json.
npm run test:e2e:install
npm run test:e2e:browser

# Standard verification
npm run lint
npm test
npm run lint:rules
npm run test:rules
npm run test:authz
cd backend && npm run typecheck && npm test && cd ..

# Browser journeys and responsive viewport suite
npm run test:e2e
```

The Playwright package is currently installed ephemerally because the repository lockfile has not yet been regenerated for a permanent dependency. CI installs the pinned runner with `--no-save --package-lock=false`; once a network-enabled dependency-lock update is available, promote it to a normal devDependency and remove the ephemeral install step.

## Emulator safety boundary

The browser suite launches:

- Auth Emulator: `127.0.0.1:9099`
- Firestore Emulator: `127.0.0.1:8080`
- App/API: `127.0.0.1:3000`

The test server requires both `QUIZARE_E2E=true` and `FIREBASE_PROJECT_ID=demo-quizare`. The frontend requires `VITE_QUIZARE_E2E=true` and `VITE_FIREBASE_PROJECT_ID=demo-quizare`. The frontend config rejects the emulator project unless the explicit E2E flag is present; it also rejects emulator mode in production builds. The backend rejects E2E mode unless both emulator hosts are configured and the project is exactly `demo-quizare`.

Do not point E2E variables at `quizare-prod`. Never place production service-account credentials in browser-test environment variables. The suite does not deploy Firebase rules, indexes, hosting, or backend services.

## Current browser coverage

The saved-draft edit browser journey seeds an isolated Auth/Firestore emulator fixture, signs in as its creator, opens My quizzes, edits and saves the question set, reloads the application, then reopens the saved revision. The Auth/Firestore API emulator suite also exercises a complete free competition lifecycle from draft creation through independent review, moderation, registration, live attempt, scoring, result review and final publication. These tests do not verify the external production domain or production Firebase configuration.

- Homepage loads with its real empty-state counts and primary CTA.
- Primary CTA opens the discovery lobby.
- Mobile navigation opens, navigates to Discover, and closes.
- Homepage and discovery are checked for horizontal overflow at seven viewport widths.

The full creator/reviewer/moderator/participant lifecycle is covered at the trusted API + Auth/Firestore emulator layer. The browser suite directly exercises saved-draft editing and reload, navigation and responsive layouts; separate browser contexts for every participant role remain additional UX acceptance, not a substitute for API boundary tests.

## CI

GitHub Actions runs TypeScript, frontend/backend unit tests, Firestore rules checks, Auth/Firestore authorization integration, production build, and Playwright Chromium tests. The Playwright report and failure diagnostics are uploaded as workflow artifacts.
