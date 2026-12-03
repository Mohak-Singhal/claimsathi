// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";

// OIDC Authorization Code + PKCE uses the maintained openid-client package.
// Sessions are opaque and server-side; roles/tenant values come only from
// explicitly allowlisted, operator-configured OIDC claims.
const crypto = require("node:crypto");
const oidc = require("openid-client");
const { authorize,loadExternalStorageKey } = require("./security-foundation");
const { createSessionStore } = require("./phase7-session-store");
const SESSION_COOKIE = "__Host-claimsathi.sid";
const TX_COOKIE = "__Host-claimsathi.tx";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
function parseCookies(header = "") {
  const result = Object.create(null);
  for (const part of String(header).split(";")) {
    const i = part.indexOf("=");
    if (i > 0) result[part.slice(0,i).trim()] = part.slice(i+1).trim();
  }
  return result;
}
function randomHex(bytes=32) { return crypto.randomBytes(bytes).toString("hex"); }
function safeEqual(a,b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const aa=Buffer.from(a), bb=Buffer.from(b);
  return aa.length===bb.length && crypto.timingSafeEqual(aa,bb);
}
function parseRoleMap(raw) {
  let value;
  try { value=JSON.parse(raw || "{}"); } catch { throw Error("OIDC_ROLE_MAP_INVALID_JSON"); }
  const allowed=new Set(["claimant","reviewer","administrator"]);
  if (!value || typeof value!=="object" || Array.isArray(value) || !Object.keys(value).length ||
      Object.keys(value).some(k=>!allowed.has(k)) || Object.values(value).some(v=>
        !Array.isArray(v) || !v.length || v.some(x=>typeof x!=="string"||!x.trim())))
    throw Error("OIDC_ROLE_MAP_MUST_ALLOWLIST_CLAIM_VALUES_FOR_SUPPORTED_ROLES");
  const seen=new Set();
  for(const values of Object.values(value)) for(const v of values) {
    if(seen.has(v)) throw Error("OIDC_ROLE_MAP_VALUE_MUST_MAP_TO_ONE_ROLE");
    seen.add(v);
  }
  return value;
}
function validateOidcEnvironment(env, { allowHttpIssuerForTests=false }={}) {
  const issuer=new URL(env.OIDC_ISSUER || "");
  const origin=new URL(env.CLAIMSATHI_PUBLIC_ORIGIN || "");
  if (!(issuer.protocol==="https:" || (allowHttpIssuerForTests && issuer.protocol==="http:")))
    throw Error("OIDC_ISSUER_MUST_USE_HTTPS");
  if (origin.protocol!=="https:" || origin.pathname!=="/" || origin.search || origin.hash)
    throw Error("CLAIMSATHI_PUBLIC_ORIGIN_MUST_BE_HTTPS_ORIGIN");
  if(!env.OIDC_CLIENT_ID || !env.OIDC_CLIENT_SECRET || !env.OIDC_ROLE_CLAIM || !env.OIDC_TENANT_CLAIM)
    throw Error("OIDC_CLIENT_AND_EXPLICIT_ROLE_TENANT_CLAIMS_REQUIRED");
  const roleMap=parseRoleMap(env.OIDC_ROLE_MAP);
  return {issuer,origin,roleMap};
}

async function createOidcRuntime(env=process.env, { allowHttpIssuerForTests=false, clock=()=>Date.now() }={}) {
  const validated=validateOidcEnvironment(env,{allowHttpIssuerForTests});
  const clientConfig=await oidc.discovery(validated.issuer,env.OIDC_CLIENT_ID,
    {client_secret:env.OIDC_CLIENT_SECRET},oidc.ClientSecretPost(env.OIDC_CLIENT_SECRET),
    allowHttpIssuerForTests ? {execute:[oidc.allowInsecureRequests]} : undefined);
  const transactions=new Map();
  const diskSessions=env.OIDC_SESSION_STORE_DIR
    ?createSessionStore({directory:env.OIDC_SESSION_STORE_DIR,key:loadExternalStorageKey(env.CLAIMSATHI_STORAGE_KEY_FILE),now:clock})
    :null;
  const inMemorySessions=new Map();
  const sessions=diskSessions||{
    get:id=>inMemorySessions.get(id),set:(id,row)=>inMemorySessions.set(id,row),
    delete:id=>inMemorySessions.delete(id),
    prune:()=>{for(const [id,row] of inMemorySessions)if(row.expiresAt<=clock())inMemorySessions.delete(id);return inMemorySessions.size;},
    count:()=>inMemorySessions.size,
  };
  const maxSessions=Number(env.OIDC_MAX_SESSIONS || 5000);
  const maxTransactions=Number(env.OIDC_MAX_LOGIN_TRANSACTIONS || 2000);
  const sessionTtlMs=Number(env.OIDC_SESSION_TTL_MS || 30*60*1000);
  if(!Number.isSafeInteger(maxSessions)||maxSessions<1||maxSessions>100000 ||
     !Number.isSafeInteger(maxTransactions)||maxTransactions<1||maxTransactions>100000 ||
     !Number.isSafeInteger(sessionTtlMs)||sessionTtlMs<60000||sessionTtlMs>24*60*60*1000)
    throw Error("OIDC_SESSION_OR_TRANSACTION_LIMITS_INVALID");
  const cookieBase="; Path=/; Secure; HttpOnly; SameSite=Lax";
  // An invalid/tampered on-disk session must deny access rather than
  // turn a network request into an uncaught event-loop exception.
  sessions.prune();
  function session(req) {
    const id=parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if(!/^[0-9a-f]{64}$/.test(id||"")) return null;
    try {
      const found=sessions.get(id);
      if(!found || found.expiresAt<=clock()) { sessions.delete(id); return null; }
      return {id,...found};
    }catch { return null; }
  }
  function respond(res,status,body,headers={}) {
    const bytes=Buffer.from(typeof body==="string"?body:JSON.stringify(body));
    res.writeHead(status,{"content-type":typeof body==="string"?"text/plain; charset=utf-8":"application/json; charset=utf-8",
      "content-length":bytes.length,"cache-control":"no-store","pragma":"no-cache",...headers});
    res.end(bytes);
    return true;
  }
  function redirect(res,location,cookies=[]) {
    res.writeHead(302,{location,"cache-control":"no-store","set-cookie":cookies}); res.end(); return true;
  }
  async function handleAuthRequest(req,res) {
    const url=new URL(req.url,validated.origin);
    if(url.pathname==="/auth/login"&&req.method==="GET") {
      for(const [id,item] of transactions) if(item.expiresAt<=clock()) transactions.delete(id);
      if(transactions.size>=maxTransactions)
        return respond(res,429,{error:"OIDC_LOGIN_RATE_LIMITED"},{ "retry-after":"30" });
      const txId=randomHex(), verifier=oidc.randomPKCECodeVerifier(), state=oidc.randomState(), nonce=oidc.randomNonce();
      const challenge=await oidc.calculatePKCECodeChallenge(verifier);
      transactions.set(txId,{verifier,state,nonce,expiresAt:clock()+5*60*1000});
      const target=oidc.buildAuthorizationUrl(clientConfig,{redirect_uri:new URL("/auth/callback",validated.origin).href,
        scope:"openid profile",response_type:"code",code_challenge:challenge,code_challenge_method:"S256",state,nonce});
      return redirect(res,target.href,[`${TX_COOKIE}=${txId}${cookieBase}; Max-Age=300`]);
    }
    if(url.pathname==="/auth/callback"&&req.method==="GET") {
      const txId=parseCookies(req.headers.cookie)[TX_COOKIE],tx=transactions.get(txId);
      if(!tx||tx.expiresAt<=clock()) {
        if(tx)transactions.delete(txId);
        return respond(res,400,{error:"OIDC_TRANSACTION_EXPIRED"});
      }
      transactions.delete(txId);
      const tokens=await oidc.authorizationCodeGrant(clientConfig,url,{pkceCodeVerifier:tx.verifier,expectedState:tx.state,expectedNonce:tx.nonce});
      const claims=tokens.claims();
      const rawRoles=claims[env.OIDC_ROLE_CLAIM];
      const roleValues=Array.isArray(rawRoles)?rawRoles:[rawRoles];
      const roles=Object.entries(validated.roleMap).filter(([,values])=>values.some(v=>roleValues.includes(v))).map(([role])=>role);
      const tenant=claims[env.OIDC_TENANT_CLAIM];
      if(typeof claims.sub!=="string"||claims.sub.length<1||typeof tenant!=="string"||!tenant||roles.length!==1)
        return respond(res,403,{error:"OIDC_IDENTITY_ROLE_OR_TENANT_CLAIM_INVALID"});
      if(sessions.prune()>=maxSessions) return respond(res,503,{error:"OIDC_SESSION_CAPACITY_REACHED"});
      const id=randomHex(),csrf=randomHex();
      const expiresAt=Math.min(clock()+sessionTtlMs,(claims.exp||Infinity)*1000);
      sessions.set(id,{principal:{user_id:claims.sub,tenant_id:tenant,role:roles[0]},csrf,expiresAt});
      return redirect(res,"/",[`${SESSION_COOKIE}=${id}${cookieBase}; Max-Age=${Math.floor((expiresAt-clock())/1000)}`,
        `${TX_COOKIE}=;${cookieBase}; Max-Age=0`]);
    }
    if(url.pathname==="/auth/csrf"&&req.method==="GET") {
      const s=session(req); return s?respond(res,200,{csrf_token:s.csrf,role:s.principal.role,consent_copy_version:env.CLAIMSATHI_CONSENT_COPY_VERSION}):respond(res,401,{error:"AUTHENTICATION_REQUIRED"});
    }
    if(url.pathname==="/auth/logout"&&req.method==="POST") {
      const s=session(req);
      if(!s) return respond(res,401,{error:"AUTHENTICATION_REQUIRED"});
      if(!verifyCsrf(req,s.principal)) return respond(res,403,{error:"CSRF_VALIDATION_FAILED"});
      sessions.delete(s.id);
      return respond(res,200,{status:"signed_out"},{"set-cookie":`${SESSION_COOKIE}=;${cookieBase}; Max-Age=0`});
    }
    return false;
  }
  function authenticate(req) { return session(req)?.principal || null; }
  function verifyCsrf(req) {
    if(SAFE_METHODS.has(req.method)) return true;
    const s=session(req); if(!s) return false;
    const origin=req.headers.origin;
    return origin===validated.origin.origin && safeEqual(req.headers["x-csrf-token"],s.csrf);
  }
  function isAuthorized(actor,claim,permissions) {
    return permissions.some(permission=>authorize({actor,claim,permission}));
  }
  function filterClaims(actor,claims) {
    return claims.filter(c=>isAuthorized(actor,c,["claim:read_own","claim:read_assigned","claim:read_tenant"]));
  }
  return Object.freeze({handleAuthRequest,authenticate,verifyCsrf,isAuthorized,filterClaims,
    close(){if(!diskSessions)inMemorySessions.clear();transactions.clear();},
    sessionCount:()=>sessions.count(),persistentSessions:Boolean(diskSessions)});
}

module.exports={createOidcRuntime,validateOidcEnvironment,parseRoleMap,SESSION_COOKIE,TX_COOKIE};
