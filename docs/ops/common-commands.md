# Common commands

Run from `C:\code\shutbox` in PowerShell.

## First time

```powershell
npm install three
npm install -D typescript vite vitest wrangler @types/three @cloudflare/vitest-plugin
npm run types
```

`npm run types` (`wrangler types`) writes `worker-configuration.d.ts`, the Worker's bindings and runtime types. Run it again after any change to `wrangler.jsonc`, and commit the result.

## Inner loop

| Task | Command |
| --- | --- |
| Dev server (hot reload) | `npm run dev` |
| Run all tests once (game and Worker) | `npm test` |
| Run only the Worker and Durable Object tests | `npx vitest run --project worker` |
| Run tests on save | `npm run test:watch` |
| Type check and build to `dist/` | `npm run build` |
| Build, then serve through Wrangler locally | `npm run preview` |
| Test table play locally (Worker and Durable Objects included) | `npm run preview`, then open http://localhost:8787 |
| Test table play from a phone on the same Wi-Fi | `npm run build`, then `npx wrangler dev --ip 0.0.0.0`, then open http://(this PC's IP):8787 on the phone |

`npm run dev` serves the game files only, so solo and pass and play work there but tables don't: starting one fails because the Worker isn't running. Use `npm run preview` for tables. To be a second player on the same computer, use another Chrome profile or an incognito window, so each gets its own seat.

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
