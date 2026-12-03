// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const http=require("node:http");
const crypto=require("node:crypto");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {SignJWT,exportJWK}=require("jose");
const {createOidcRuntime,SESSION_COOKIE,TX_COOKIE}=require("../src/oidc-auth");

function response(){return {headers:{},writeHead(status,headers={}){this.status=status;this.headers=headers;},end(body){this.body=body;}};}
function request(url,method="GET",cookie="",headers={}){return {url,method,headers:{cookie,...headers}};}
test("OIDC discovery, PKCE callback, opaque session, CSRF and role/tenant authorization",async(t)=>{
  const {privateKey,publicKey}=crypto.generateKeyPairSync("rsa",{modulusLength:2048});
  const jwk=await exportJWK(publicKey);Object.assign(jwk,{kid:"test-key",alg:"RS256",use:"sig"});
  const codes=new Map();let issuer;
  const server=http.createServer(async(req,res)=>{
    const url=new URL(req.url,issuer);
    if(url.pathname==="/.well-known/openid-configuration") return json(res,{issuer,authorization_endpoint:issuer+"/authorize",token_endpoint:issuer+"/token",jwks_uri:issuer+"/jwks",response_types_supported:["code"],subject_types_supported:["public"],id_token_signing_alg_values_supported:["RS256"],grant_types_supported:["authorization_code"],token_endpoint_auth_methods_supported:["client_secret_post"]});
    if(url.pathname==="/jwks") return json(res,{keys:[jwk]});
    if(url.pathname==="/token"){
      let raw="";for await(const chunk of req)raw+=chunk;const form=new URLSearchParams(raw),entry=codes.get(form.get("code"));
      if(!entry||form.get("client_id")!=="test-client"||!form.get("code_verifier"))return json(res,{error:"invalid_grant"},400);
      const claims={iss:issuer,sub:"user-1",aud:"test-client",iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+300,nonce:entry.nonce,roles:["claimant"],tenant:"tenant-1"};
      const id_token=await new SignJWT(claims).setProtectedHeader({alg:"RS256",kid:"test-key"}).sign(privateKey);
      return json(res,{access_token:"access",token_type:"Bearer",expires_in:300,id_token});
    }
    res.writeHead(404).end();
  });
  await new Promise(r=>server.listen(0,"127.0.0.1",r));t.after(()=>server.close());
  issuer=`http://127.0.0.1:${server.address().port}`;
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-oidc-restart-"));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const keyFile=path.join(temp,"storage.key");
  fs.writeFileSync(keyFile,crypto.randomBytes(32).toString("base64")+"\n",{mode:0o600});
  const env={OIDC_ISSUER:issuer,OIDC_CLIENT_ID:"test-client",OIDC_CLIENT_SECRET:"test-secret",OIDC_ROLE_CLAIM:"roles",OIDC_TENANT_CLAIM:"tenant",OIDC_ROLE_MAP:JSON.stringify({claimant:["claimant"],reviewer:["reviewer"]}),CLAIMSATHI_PUBLIC_ORIGIN:"https://claims.example",OIDC_MAX_LOGIN_TRANSACTIONS:"1",
    CLAIMSATHI_STORAGE_KEY_FILE:keyFile,OIDC_SESSION_STORE_DIR:path.join(temp,"sessions")};
  const runtime=await createOidcRuntime(env,{allowHttpIssuerForTests:true});t.after(()=>runtime.close());
  const loginRes=response();assert.equal(await runtime.handleAuthRequest(request("/auth/login"),loginRes),true);
  assert.equal(loginRes.status,302);const authUrl=new URL(loginRes.headers.location);
  const busyRes=response();assert.equal(await runtime.handleAuthRequest(request("/auth/login"),busyRes),true);
  assert.equal(busyRes.status,429);assert.equal(JSON.parse(busyRes.body).error,"OIDC_LOGIN_RATE_LIMITED");
  assert.equal(authUrl.searchParams.get("code_challenge_method"),"S256");
  const txCookie=loginRes.headers["set-cookie"][0].split(";")[0];
  codes.set("one-time-code",{nonce:authUrl.searchParams.get("nonce")});
  const callbackRes=response();assert.equal(await runtime.handleAuthRequest(request(`/auth/callback?code=one-time-code&state=${authUrl.searchParams.get("state")}`,"GET",txCookie),callbackRes),true);
  assert.equal(callbackRes.status,302);const cookie=callbackRes.headers["set-cookie"].find(x=>x.startsWith(SESSION_COOKIE+"=")).split(";")[0];
  assert.match(cookie,/^[^=]+=([a-f0-9]{64})$/);assert.match(cookie, /./);
  const actor=runtime.authenticate(request("/api/claims","GET",cookie));assert.deepEqual(actor,{user_id:"user-1",tenant_id:"tenant-1",role:"claimant"});
  const csrfRes=response();assert.equal(await runtime.handleAuthRequest(request("/auth/csrf","GET",cookie),csrfRes),true);const csrf=JSON.parse(csrfRes.body).csrf_token;
  const unauthCsrf=response();assert.equal(await runtime.handleAuthRequest(request("/auth/csrf"),unauthCsrf),true);
  assert.equal(unauthCsrf.status,401);
  assert.equal(runtime.verifyCsrf(request("/api/claims","POST",cookie,{origin:"https://claims.example","x-csrf-token":csrf})),true);
  assert.equal(runtime.verifyCsrf(request("/api/claims","POST",cookie,{origin:"https://evil.example","x-csrf-token":csrf})),false);
  assert.equal(runtime.isAuthorized(actor,{owner_id:"user-1",tenant_id:"tenant-1"},["claim:read_own"]),true);
  assert.equal(runtime.isAuthorized(actor,{owner_id:"user-2",tenant_id:"tenant-1"},["claim:read_own"]),false);
  assert.equal(runtime.isAuthorized(actor,{owner_id:"user-1",tenant_id:"tenant-2"},["claim:read_own"]),false);
  assert.equal(runtime.isAuthorized(actor,{owner_id:"user-1",tenant_id:"tenant-1"},["claim:approve_own"]),true);
  assert.equal(runtime.sessionCount(),1);
  const restarted=await createOidcRuntime(env,{allowHttpIssuerForTests:true});
  t.after(()=>restarted.close());
  assert.equal(restarted.persistentSessions,true);
  assert.deepEqual(restarted.authenticate(request("/api/claims","GET",cookie)),actor);
  assert.ok(callbackRes.headers["set-cookie"].some(x=>x.includes("HttpOnly")&&x.includes("SameSite=Lax")&&x.includes("Secure")));
  assert.equal(TX_COOKIE,"__Host-claimsathi.tx");
  const noCsrfLogout=response();assert.equal(await runtime.handleAuthRequest(request("/auth/logout","POST",cookie,{origin:"https://claims.example"}),noCsrfLogout),true);
  assert.equal(noCsrfLogout.status,403);
  assert.ok(runtime.authenticate(request("/api/claims","GET",cookie)));
  const logoutRes=response();assert.equal(await runtime.handleAuthRequest(request("/auth/logout","POST",cookie,{origin:"https://claims.example","x-csrf-token":csrf}),logoutRes),true);
  assert.equal(logoutRes.status,200);assert.equal(runtime.sessionCount(),0);
  assert.equal(runtime.authenticate(request("/api/claims","GET",cookie)),null);
  assert.equal(restarted.authenticate(request("/api/claims","GET",cookie)),null,
    "Logout revocation must persist across runtime instances");
  const expiredRes=response();assert.equal(await runtime.handleAuthRequest(request("/auth/callback","GET",txCookie),expiredRes),true);
  assert.equal(expiredRes.status,400);
  assert.equal(await runtime.handleAuthRequest(request("/auth/nonexistent"),response()),false);
});
function json(res,value,status=200){const body=JSON.stringify(value);res.writeHead(status,{"content-type":"application/json","content-length":Buffer.byteLength(body)});res.end(body);}
