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

Pushing to `main` deploys. Cloudflare Workers Builds watches the repo and, on every push to `main`, runs `npm test && npm run build`, then `npx wrangler deploy`. A failing test stops the deploy. Check progress under the Worker's **Deployments** and **Builds** in the Cloudflare dashboard.

Work in progress goes on a branch, which pushes without deploying:

```powershell
git switch -c <branch>          # start a piece of work
git push -u github <branch>     # push as often as you like
git switch main
git merge <branch>
git push github main            # deploys
```

Manual deploy, if ever needed:

| Task | Command |
| --- | --- |
| Sign in to Cloudflare (once per machine) | `npx wrangler login` |
| Build and deploy to shutbox.99credits.games | `npm run deploy` |
