#!/usr/bin/env python3
"""Create a minimal, source-preserving, reviewed synthetic-only public GitHub
snapshot. NEVER copy original .git or private patient/secret material.

The source repository, its history and private ignored files are untouched.
"""
from pathlib import Path
import json, shutil, re, hashlib, os
ROOT=Path(__file__).resolve().parents[1]
DEST=ROOT/"work"/"hackathon-public-release-20261201"
if DEST.exists():
    raise SystemExit("PUBLIC_EXPORT_DIRECTORY_EXISTS_REFUSE_OVERWRITE")
DEST.mkdir(parents=True,mode=0o700)
def copy_file(src_rel,dst_rel=None):
    source=ROOT/src_rel
    target=DEST/(dst_rel or src_rel)
    if not source.is_file() or source.is_symlink():
        raise RuntimeError(f"PUBLIC_EXPORT_MISSING_OR_SYMLINK: {src_rel}")
    target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(source,target)
def directory(source_rel, permitted=None):
    source=ROOT/source_rel
    for child in source.rglob("*"):
        if not child.is_file(): continue
        rel=child.relative_to(source)
        if child.is_symlink(): raise RuntimeError("PUBLIC_EXPORT_SYMLINK_REFUSED")
        if permitted and not permitted(rel):continue
        copy_file(child.relative_to(ROOT))
for f in ("LICENSE","Dockerfile","docker-compose.yml",".gitignore",".dockerignore",
          "eslint.config.js","package-lock.json"):
    copy_file(f)
for src in ROOT.glob("*.js"):
    copy_file(src.relative_to(ROOT))
directory("public")
# Private clinical excerpt staging scripts contain local source paths and are
# never part of the public hackathon app.
PRIVATE_SCRIPTS={"stage-ocr-real-financial-excerpts.py",
 "preflight-ocr-real-excerpts.py","prepare-hackathon-public-release.py"}
directory("scripts",lambda rel:rel.suffix in {".js",".py",".sh"} and
          rel.name not in PRIVATE_SCRIPTS)
directory("data/policies",lambda rel:rel.suffix==".json")
directory("data/expense-catalog",lambda rel:rel.suffix==".json")
directory("data/hackathon-fictional",lambda rel:rel.suffix==".json")
directory("data/evals/m2")
directory("data/evals/insurance-intelligence",lambda rel:rel.suffix==".json")
copy_file("data/evals/financial-scenario-oracles.json")
directory("docs/hackathon-submission",lambda rel:rel.suffix in {".md",".json"})
# Include ONLY an explicitly synthetic, locally narrated/video asset.
copy_file("work/hackathon-submission-final-20261201/claimsathi-five-case-synthetic-walkthrough.mp4",
          "docs/hackathon-submission/claimsathi-five-case-demo.mp4")
pkg=json.loads((ROOT/"package.json").read_text())
pkg["scripts"]["check"]=" && ".join([
    "node --check server.js",
    "node --check fictional-policy-demo.js",
    "node --check public/fictional-policy-demo.js",
    "node --check public/hackathon-demo.js",
    "node --check scripts/prepare-hackathon-submission.js",
    "node --check scripts/hackathon-ablation.js",
    "node --check test-fictional-policy-demo.js",
])
pkg["scripts"]["test"]="node --test "+" ".join([
    "test-fictional-policy-demo.js",
    "test-hackathon-outgoing-coverage.js",
    "test-hackathon-guard-live-routes.js",
    "test-outgoing-message-guard.js",
    "test-e2e.js",
    "test-workflow.js",
    "test-expense-selection.js",
    "test-financial-scenario.js",
    "test-policy-rules.js",
    "test-policy-clause-retrieval.js"
])
pkg["scripts"]["verify"]="npm run check && npm test && npm run hackathon:package && npm run hackathon:ablation"
(DEST/"package.json").write_text(json.dumps(pkg,indent=2)+"\n")
README="""Workflow: Indian families and claim advisors prepare health-insurance reimbursement requests from paper bills, voice notes and WhatsApp-style text.
Input: Synthetic TXT, WAV, PDF and PNG in Hindi, English and Hinglish, plus fictional policy and payment histories.
Action: Hosted Superlinked SIE extraction, speech/OCR, embeddings and guard are demonstrated by recorded evidence; an executable fictional rule engine creates a line-linked JSON review package.
Proof: Five historical hosted synthetic SIE cases (47/47 recorded acceptance checks); 42-case SIE-vs-lexical benchmark; new clause/cap/deductible/coplay HTTP cases and guard tests.

# ClaimSathi — Superlinked × GeekRoom Infer-a-Thon, Track 1

Superlinked has permission to republish this project as an example.

A multilingual, multimodal insurance-claim *preparation* assistant. **Not an insurer or TPA. No real policy coverage, claim approval, payment or real-patient processing.**

## Run from a clean checkout

```sh
npm ci
npm start
# http://localhost:3000/hackathon-demo.html
npm run verify
```

The app starts in a local, synthetic-only mode without any SIE key.
The page presents **5 frozen, genuine historical hosted SIE case outcomes** (4 formats, 3 language modes, 47/47 recorded checks). These are clearly labeled *historical* and do not call the SIE provider again. A separate panel performs **fresh live executable LOCAL fictional-policy rule calculations** on source-hashed example files. It does not pretend this is new SIE inference.

## What is new in the live fictional downstream decision

Use the demo page or `/api/demo/fictional-policy?variant=complete&locale=hi`.

The fictional invoice is INR 24,600 across five charges. Invented, locally versioned policy clauses:
- Room cap INR 3,000/day × 2 days; consultation, diagnostics and medicine caps.
- Attendant meals excluded in the synthetic plan.
- INR 1,000 deductible and 10% copay after caps/exclusion.

The exact-paise illustrative result is **INR 16,740**, with per-line wording, original source SHA-256, clause identity and calculation trail. **Real insurer payable remains null.** Select *unmatched*, *unclear* or *duplicate* to see fail-closed human-review holds. Localized draft previews are **not externally sent**, since no fresh live SIE guard has checked them.

## Measured SIE value, not just an API wrapper

On the **same frozen, previously inspected synthetic 42-case held-out set**, lexical top-one correctly matched 25/42 (59.5%), while SIE reranking matched 37/42 (88.1%). This is a **28.6 percentage-point lift**, but 5/42 remain wrong. This is NOT independent production accuracy, calibrated confidence or an insurer decision. Inspect `docs/hackathon-submission/matching-ablation.json` for all negative examples; `npm run hackathon:ablation` regenerates the comparison offline, without billed calls.

## Historical hosted SIE integration

Recorded providers included SIE image/document OCR, Whisper audio transcription, typed extraction, embeddings/reranking and Qwen3Guard. Five historical synthetic cases are in `public/hackathon-recorded-evidence.json` and `docs/hackathon-submission/verified-recorded-demo-sample.json`. The original ignored runtime evidence stays private. The package verifier checks the pinned snapshot SHA-256 and all 15 tracked fictional source hashes on a clean checkout.

**An important limitation:** the historical run guards the claimant message but did not separately guard one insurer-directed draft. That draft is withheld. The latest application code checks both recipients, but this was validated with synthetic, mocked provider failure tests rather than a freshly billable SIE run.

To re-run paid hosted inference from new fictional uploads, configure an account key only in an untracked local .env file, obtain a **separate explicit SIE credit budget**, and use the existing `npm run demo:hackathon` runner. Do not reuse the previous conditional real-patient two-crop pilot budget or upload real medical files.

## Closest product and the differentiation

**[ClaimBuddy](https://www.claimbuddy.in/)** publicly offers hospital/patient insurance-claim assistance. **[Medi Assist](https://www.mediassist.in/benefits-administration/)** offers reimbursement upload, settlement initiation and claim support through its member service. We do **not** claim either lacks OCR, WhatsApp support or AI internally.

What we *publicly demonstrate*: a reproducible SIE multimodal pipeline, traceable SHA-256/typed output, measured multilingual guard behavior, exact-alias/semantic matching with fail-closed disagreements, historical duplicate holds, and executable clearly fictional source-linked policy arithmetic with human review. Neither this demo nor our comparison establishes an actual claim-approval capability.

## Documentation and evidence

- [Full submission text](docs/hackathon-submission/CLAIMSATHI-SUBMISSION.md)
- [Five-case JSON and guard evidence](docs/hackathon-submission/verified-recorded-demo-sample.json)
- [Measured matching ablation with failures](docs/hackathon-submission/matching-ablation.json)
- [Narrated screenshot preview video](docs/hackathon-submission/claimsathi-five-case-demo.mp4)
- [Demo-script and walkthrough instructions](docs/hackathon-submission/DEMO-SCRIPT.md)

## Licensing

MIT — see [LICENSE](LICENSE). The published repository contains original synthetic fixtures and code, not the locally held medical records or unauthorized insurer PDF originals.
"""
# Replace escaped markdown fences in Python text with actual backticks.
(DEST/"README.md").write_text(README.replace("\\`","`"))
# CI with explicit public checks, not enterprise/private evidence requirements.
ci=DEST/".github/workflows/ci.yml"
ci.parent.mkdir(parents=True,exist_ok=True)
ci.write_text("""name: Public Synthetic Hackathon Verification
on:
  push:
  pull_request:
jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run verify
""")
# Refuse known private data patterns, original Git history and key values.
for prohibited in (".env.local",".git","work","outputs","external-eval",
                   "assets","data/Screenshot 2026"):
    if (DEST/prohibited).exists():
        raise RuntimeError("PUBLIC_EXPORT_FORBIDDEN_PATH: "+prohibited)
secrets=[]
env=ROOT/".env.local"
if env.exists():
    for line in env.read_text().splitlines():
        if line.startswith("SIE_API_KEY="):
            val=line.split("=",1)[1].strip().strip("'\"")
            if len(val)>=8:secrets.append(val.encode())
secure=ROOT/"work/production-sie-secrets/sie-api-key"
if secure.exists():
    key=secure.read_bytes().strip()
    if len(key)>=8:secrets.append(key)
scanned=0
for f in DEST.rglob("*"):
    if not f.is_file():continue
    if f.is_symlink() or f.name.startswith(".env") and f.name!=".env.example":
        raise RuntimeError("PUBLIC_EXPORT_UNSAFE_SYMLINK_OR_ENV")
    data=f.read_bytes()
    if any(s in data for s in secrets):
        raise RuntimeError("PUBLIC_EXPORT_CONTAINS_PROTECTED_KEY")
    if re.search(rb"gho_[A-Za-z0-9]{25,}",data):
        raise RuntimeError("PUBLIC_EXPORT_POSSIBLE_GITHUB_TOKEN")
    if b"/Users/mohaksinghal/" in data:
        raise RuntimeError("PUBLIC_EXPORT_LOCAL_USER_PATH")
    scanned+=1
print(json.dumps({"status":"PUBLIC_SYNTHETIC_SOURCE_STAGED_NOT_PUBLISHED",
 "source_git_history_copied":False,"has_private_env":False,
 "files_checked":scanned,"release_path":str(DEST),
 "license":"MIT","original_repo_unmodified_by_export":True}))
