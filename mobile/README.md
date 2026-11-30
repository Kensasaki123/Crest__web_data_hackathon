# Crest Mobile

Expo + React Native companion app for Crest. It calls the existing Fastify `GET /api/search` endpoint and shares the backend's `SearchResponse` TypeScript type. Search, refresh, and comparison therefore use the same API and provider pipeline as the web app.

## Run locally

1. Install the mobile dependencies with `cd mobile && npm install`.
2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` for the device or simulator.
3. Start the backend from the project root with `npm run dev:backend` (or `cd backend && npm run dev`).
4. Start Expo with `npm run dev:mobile` from the project root, then open the QR code in Expo Go or choose an emulator.

For an Android emulator, use `http://10.0.2.2:3001`. For an iOS simulator, use `http://localhost:3001`. A physical phone needs the computer's reachable LAN IP and both devices on the same network. A deployed backend should use HTTPS.

Expo's current TypeScript project flow uses `create-expo-app`; this workspace is kept separate from the browser frontend because React Native has its own runtime and native components.
