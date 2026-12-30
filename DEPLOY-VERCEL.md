# Deploy Barwaaqo Trading to Vercel

This repository has a mobile app and an Express API. Create two Vercel projects from the same Git repository.

## 1. Prepare the database

Vercel cannot connect to the database on your computer. Create a hosted PostgreSQL database and copy its connection URL. Keep the URL private. If you need the existing customer and transaction data online, migrate that data to the hosted database before switching users to the deployment.

## 2. Deploy the API

1. In Vercel, import this Git repository as a new project.
2. Set **Root Directory** to `backend`.
3. Add these environment variables to Production (and Preview if needed):
   - `DATABASE_URL`: hosted PostgreSQL connection URL.
   - `JWT_SECRET`: a new, long, random secret used only for this deployment.
   - `CORS_ORIGINS`: the web app's Vercel origin, such as `https://your-web-project.vercel.app`.
4. Deploy. The `vercel-build` script generates Prisma Client and applies pending migrations.
5. Check `https://your-api-project.vercel.app/api/health`; it should return `status: ok`.

## 3. Deploy the web app

1. Import the same repository again as a second Vercel project.
2. Set **Root Directory** to `mobile`.
3. Use the settings in `mobile/vercel.json`: build command `npx expo export --platform web`, output directory `dist`.
4. Add `EXPO_PUBLIC_API_URL` with the API origin, such as `https://your-api-project.vercel.app` (no `/api` suffix).
5. Deploy and open the web project URL.

The web project is a browser version of the app. Vercel does not publish the Android or iOS app binaries; use EAS Build for those.

## Security and data

Do not commit `.env` files or paste database URLs or secrets into chat. The current local database is separate from the hosted database; its data will not appear online unless you migrate it.
