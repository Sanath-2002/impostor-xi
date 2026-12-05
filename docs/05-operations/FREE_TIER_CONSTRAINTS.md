# Free-tier constraints

Use Vercel Hobby for personal, non-commercial static hosting and one Render Free web service in a Render Hobby workspace. Verify the selected Render workspace has no payment method before deployment. Quotas and eligibility were reviewed on 2026-12-05. [Vercel terms](https://vercel.com/legal/terms) · [Render Free](https://render.com/docs/free)

| Service | Published limits relevant to this game |
| --- | --- |
| Vercel Hobby | 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer and 1 million CDN requests in included usage. [Hobby limits](https://vercel.com/docs/plans/hobby) |
| Render Hobby | 750 running Free instance hours per workspace per calendar month, 5 GB monthly outbound bandwidth and 500 Starter build minutes. [Free hours](https://render.com/docs/free#free-instance-hours) · [Bandwidth](https://render.com/docs/outbound-bandwidth) · [Build pipeline](https://render.com/docs/build-pipeline) |
| Render Free compute | One instance with 0.1 CPU and 512 MB RAM. The service can spin down after 15 minutes without inbound traffic, take around a minute to wake, or restart. [Compute plans](https://render.com/docs/compute-plans) · [Free service limitations](https://render.com/docs/free#free-web-services) |

With no payment method, exhausting Render bandwidth can suspend free services for the rest of the month. Exhausting the build quota can disable new builds. Use manual deploys, monitor usage in the dashboards and preserve the ₹0 ceiling. Keep the Socket.IO service in memory. Use static assets only on Vercel and keep the same hosting architecture if quotas run low.

Rooms may disappear after a restart. Pass & Play remains available after the required static assets load, including when the backend is unreachable. No database, Redis, workers, paid APIs, analytics, artificial keep-alive or mandatory accounts are part of this release.
