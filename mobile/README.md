# Crest Mobile

Expo + React Native companion app for Crest. It calls the existing Fastify `GET /api/search` endpoint and shares the backend's `SearchResponse` TypeScript type. Search, refresh, and comparison therefore use the same API and provider pipeline as the web app.

## Run locally

1. Install the mobile dependencies with `cd mobile && npm install`.
2. Copy `.env.example` to `.env`. It targets the deployed Crest API; override `EXPO_PUBLIC_API_URL` only when testing against a local backend.
3. Start the backend from the project root with `npm run dev:backend` (or `cd backend && npm run dev`).
4. Start Expo with `npm run dev:mobile` from the project root, then open the QR code in Expo Go or choose an emulator.

For local testing, an Android emulator uses `http://10.0.2.2:3001`, an iOS simulator uses `http://localhost:3001`, and a physical phone uses the computer's reachable LAN IP. The deployed API is `https://crest-web-data-hackathon.onrender.com`.

Expo's current TypeScript project flow uses `create-expo-app`; this workspace is kept separate from the browser frontend because React Native has its own runtime and native components.
