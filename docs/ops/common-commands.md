# Common commands

Run from `C:\code\shutbox` in PowerShell.

## First time

```powershell
npm install three
npm install -D typescript vite vitest wrangler @types/three
```

## Inner loop

| Task | Command |
| --- | --- |
| Dev server (hot reload) | `npm run dev` |
| Run tests once | `npm test` |
| Run tests on save | `npm run test:watch` |
| Type check and build to `dist/` | `npm run build` |
| Build, then serve through Wrangler locally | `npm run preview` |

## Deploy

| Task | Command |
| --- | --- |
| Sign in to Cloudflare (once per machine) | `npx wrangler login` |
| Build and deploy to shutbox.99credits.games | `npm run deploy` |
