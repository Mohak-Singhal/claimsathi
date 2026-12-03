# Publish only the fictional ClaimSathi judge evidence (optional)

**Current status:** static bundle prepared and browser-tested locally; **no public URL deployed**. No access to a public hosting project, DNS or organizer upload portal was assumed. This is not the full ClaimSathi backend and does not accept live insurance claims.

## Package available

The standalone static artifact lives in the repo's ignored private work directory:

`work/judge-static-https-ready-2026-12-02T09-49-11-767Z.zip`

The ZIP has a minimal `index.html`, CSS, JS, a verified five-case historical synthetic SIE snapshot, a newly recorded 26-scene local Chrome MP4, a README and SHA-256 manifest. It has **no runtime backend, no SIE credentials, no actual patient uploads, no real insurer submission, no policy-benefit eligibility claims**. Video SHA-256: `ec670b2f0649fad564e675f72a16a20cfd7405472c0298c22449bb5ed2c1fa95`.

## To publish the recorded-evidence fallback on a static HTTPS host

1. Create a static site on a host you control, such as GitHub Pages, Cloudflare Pages, Netlify or equivalent, following that provider's current documentation and security settings.
2. Unzip the prepared artifact and upload **only the files inside the extracted folder**, so `index.html` is at the site root. Do not upload the parent repository, `.env.local`, `work/` raw SIE inference logs, session keys, credentials or real hospital records.
3. Confirm the host serves HTTPS and correct `.mp4`, `.js`, `.json` and `.css` content types. If deployed at a subpath, the bundle's asset references use `./` paths; no URL rewriting is expected.
4. Open the URL in Chrome on desktop and mobile. Confirm all five recorded tabs load, the four uncertainty challenge buttons update the six-checkpoint timeline, the insurer draft remains withheld, and the MP4 plays. The banner must clearly say **historical hosted SIE evidence**, not real-time new inference.
5. Verify the SHA-256 checksums from `manifest.json` on local source assets before upload. Confirm developer tools show no `/api/` requests and no external domains; the static page should request only its own host's six assets.
6. Share that URL in the organizer portal only after checking eligibility, copyright/third-party source rights and the final submission requirements. Static evidence is **not** a working hosted intake app.

## Local verification commands

```sh
npm run hackathon:judge:preflight
npm run hackathon:judge:static:browser
npm run hackathon:video:v5:preflight
npm run browser:acceptance
# Only when explicitly creating another local package:
npm run hackathon:judge:static:package
```

The static-browser test starts a temporary local file-only HTTP server, uses Chrome to click the historical demo, confirms 390px layout and **zero backend API/off-site requests**, then closes the server. It is **not** proof that a chosen external host is reachable.

## For a true live SIE-backed hosted demo

Do not simply expose `npm start` or the local Compose port publicly. The original Compose file intentionally binds **127.0.0.1** only. A safe internet-facing version needs a separate synthetic-demo deployment design, HTTPS, user authentication or effective isolation, CSRF/cookie policy, SIE provider secret injection, rate limits and account credit controls, request-scoped consent, privacy review, no patient inputs, and incident response/observability. The existing production preflight still blocks true live release.

If no secure public backend can be completed before submission, the static historical evidence page plus a **locally run live synthetic app during a supervised judge call** is a safer honest alternative.

## Submission-day smoke checklist

- ☐ Organizer confirms the final upload cutoff and allows prior self-authored development (registration has already been completed by the team).
- ☐ Static HTTPS site responds and video plays (if choosing to publish).
- ☐ Captured recorded SIE evidence is labeled historical; **48/48 latest live checks** remain separate private tested proof.
- ☐ 390px mobile, desktop tab selection, original insurer-draft hold and document source references render.
- ☐ No API key or uploaded actual patient data appears in any public artifact or browser network log.
- ☐ 2–3 minute video link, clean code/synthetic artifact link, README, team/architecture description and limitations are present.
- ☐ Confirm submission portal success manually and save a screenshot/receipt locally.

**No checkbox above has been claimed completed by this document.**
