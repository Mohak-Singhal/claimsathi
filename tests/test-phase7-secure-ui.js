"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const html=fs.readFileSync(path.join(PROJECT_ROOT,"public/index.html"),"utf8");
const app=fs.readFileSync(path.join(PROJECT_ROOT,"public/app.js"),"utf8");
const server=fs.readFileSync(path.join(PROJECT_ROOT,"server.js"),"utf8")+
  // Claim action handlers live in claim-routes.js since the router split.
  fs.readFileSync(path.join(PROJECT_ROOT,"src/claim-routes.js"),"utf8");

test("secure browser bootstraps a real session and a CSRF token before protected requests",()=>{
  assert.match(html,/id="auth-action"/);
  assert.match(app,/fetch\("\/auth\/csrf",\{credentials:"same-origin"\}\)/);
  assert.match(app,/session\.status===401/);
  assert.match(app,/window\.location\.assign\("\/auth\/login"\)/);
  assert.match(app,/state\.csrfToken=data\.csrf_token/);
  assert.match(app,/headers\["x-csrf-token"\]=state\.csrfToken/);
  assert.match(app,/credentials:"same-origin"/);
});
test("logout uses browser-authored origin, checks server result, and clears local session token",()=>{
  assert.match(app,/fetch\("\/auth\/logout",\{method:"POST",credentials:"same-origin",headers:\{"x-csrf-token":state\.csrfToken\}\}\)/);
  assert.doesNotMatch(app,/headers:\{"x-csrf-token":state\.csrfToken,"origin":/);
  assert.match(app,/if\(!response\.ok\)throw Error/);
  assert.match(app,/state\.csrfToken=null/);
});
test("secure mode shows account role, removes synthetic sample actions and gates processing consent",()=>{
  assert.match(html,/id="account-label"/);
  assert.match(html,/id="account-detail"/);
  assert.match(app,/account-label"\)\.textContent="Signed-in account"/);
  assert.match(app,/sample-claim"\)\.classList\.add\("hidden"\)/);
  assert.match(app,/empty-sample"\)\.classList\.add\("hidden"\)/);
  assert.match(app,/state\.authMode==="oidc"/);
  assert.match(app,/copy_version:state\.consentCopyVersion/);
  assert.match(server,/hasPurposeConsent\(c,"third_party_document_processing",securityConfig\.consentCopyVersion\)/);
});
test("actual secure server routes auth separately, stops after response and limits attempts",()=>{
  assert.match(server,/const authRateLimiter = createRateLimiter/);
  assert.match(server,/if \(await authRuntime\.handleAuthRequest\(req,res\)\) return;/);
  assert.match(server,/AUTH_RATE_LIMITED/);
  assert.match(server,/https\.createServer/);
  assert.match(server,/secureApiAuthorization\(req,requestPath\)/);
});
