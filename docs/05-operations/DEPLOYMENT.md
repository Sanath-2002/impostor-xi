# Deployment

Use one static Vercel Hobby project and one Render Hobby workspace with a Free web service. Use the provider subdomains. Confirm the account plans, repository access, remaining quotas and the absence of a payment method on Render before deploying. Deployment requires authorization. [Free-tier limits](FREE_TIER_CONSTRAINTS.md)

## Build and deploy

1. Confirm a personal GitHub repository and link Vercel Hobby using the project owner's Git identity. Run GitHub Actions against the release commit and keep the successful run URL. [Vercel Git eligibility](https://vercel.com/docs/git)
2. In Render, create the Blueprint from the repository root. [render.yaml](../../render.yaml) declares exactly one Node Free web service in Singapore with manual deploys and `/healthz` as the health endpoint. Use the Starter build pipeline. Enter the exact intended Vercel production origin for `ALLOWED_ORIGINS`. Use the provider-injected `PORT`. Confirm Node 24.18.0 and npm 11.16.0 in the logs. If the final Vercel origin differs, update the allowlist and redeploy before the live smoke test. [Render Blueprint fields](https://render.com/docs/blueprint-spec)
3. Create or link the Vercel project in the personal Hobby scope. Use the repository root and select Node.js 24.x. Vercel chooses its own patch version. [vercel.json](../../vercel.json) installs from the lockfile, builds the shared packages and frontend, and publishes `apps/web/dist` as static assets. Set `VITE_SERVER_URL` to the exact Render HTTPS origin before the production build. The hosted build requires this value and emits a Content Security Policy for the corresponding HTTPS and WebSocket origins. [Vercel Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)
4. Deploy the verified revision manually on each provider. Automatic Git deploys are disabled to conserve build quota and make backend restarts deliberate. An origin or `VITE_SERVER_URL` change takes effect after rebuilding or redeploying the corresponding service. Keep the Render origin list limited to the stable production frontend.

Local development and GitHub Actions use the exact `.node-version` and bundled npm. Render also reads this file. Keep the dashboard's `NODE_VERSION` override unset so the repository pin takes effect. [Render Node version precedence](https://render.com/docs/node-version)

Render terminates TLS at its ingress. Keep `TRUSTED_PROXY_CIDRS` unset unless the actual ingress peers and trusted suffix of `X-Forwarded-For` have been verified for both polling and WebSockets. With the setting unset, clients seen on the same transport peer share the admission window. Use normal multi-device smoke traffic for deployment verification and keep the capacity benchmark local. [Render ingress documentation](https://render.com/articles/how-render-handles-ddos-attacks)

## Live smoke checklist

- Confirm the recorded Vercel scope is Hobby, the Render compute plan is Free, and Render billing has no payment method. Record the remaining balance of the included quotas.
- Open the production homepage and check that a direct `/join?code=…` load and a `/room` refresh return the frontend. Confirm the Render `/healthz` endpoint and review the browser console for HTTPS, Content Security Policy or WebSocket errors.
- Create a room and join from at least two devices using three independent browser sessions. Verify role privacy, play a complete round, confirm scoring, then rematch. Refresh a participant during a round and verify that the same role resumes.
- After normal idle spin-down, try Create room once. Record time to a usable lobby and the connecting behavior. Suspend and resume only during a maintenance window because restarting the instance clears rooms. Verify the recovery state using an expired room tab.
- Complete a Pass & Play round with backend requests blocked after the static assets load. Record actual URLs, build versions, test results and any pending checks in [TASKS.md](TASKS.md).

Roll back from the provider dashboard to a previously verified revision when needed. Render restarts clear active rooms. Use [provider limits](FREE_TIER_CONSTRAINTS.md) to interpret a cold start or a suspended service.
