# Contributing to ClaimSathi

Thank you for helping improve the project. **This is a synthetic-data-first repository and not an authorized live medical-data service.**

## Before opening a change

1. Create a feature branch from an agreed integration base. Do not rewrite published history or combine unrelated local changes into a release commit.
2. Describe the user problem, changes, and limitations. For changes to policy interpretation or OCR, state the exact source/fixture and whether the evidence is synthetic, recorded, or independently validated.
3. Never add real bills, patient names, recordings, access tokens, `.env` files, or unlicensed insurer PDFs. Use invented fixtures and redact logs.
4. Keep unknown insurance coverage or payable amounts **unknown**. Do not bypass consent, provider billing limits, reviewer confirmation, authentication, or audit controls.

## Local development

Use Node.js 22+ and `npm ci`, then `npm start`. Before a pull request, run:

```sh
npm run check
npm run lint
npm run test:portable
npm run security:verify
npm run compose:check
```

Run focused tests for any logic you modify. Browser and Docker acceptance checks are separate and require local dependencies. Do not trigger metered hosted AI calls in a routine PR.

## Pull request expectations

Include a clear description, affected paths, test commands and their results, and documentation or tests for behavior changes. Explicitly identify any unverified clinical, insurance, privacy, or production assumption. Keep changes small enough to review. CI success is not external production approval.

For private security reports, see [SECURITY.md](SECURITY.md).

## TypeScript development

Run `npm ci`, `npm run build`, `npm run typecheck`, and `npm run lint` before
committing. Edit `.ts` source rather than compiler-generated `.js` files.
Existing `@ts-nocheck` annotations identify legacy files requiring true
TypeScript annotations; avoid adding suppressions to new code.
