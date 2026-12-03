// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
// Synthetic-only end-to-end secure-mode test with an ephemeral TLS identity
// provider. No real claimant data, persistent keys, or external IdP required.
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const https=require("node:https");
const net=require("node:net");
const crypto=require("node:crypto");
const {spawn,execFileSync}=require("node:child_process");
const {SignJWT,exportJWK}=require("jose");
const {verifyAuditChain}=require("../src/security-foundation");
function json(res,status,body){
  const payload=JSON.stringify(body);
  res.writeHead(status,{"content-type":"application/json","content-length":Buffer.byteLength(payload)});
  res.end(payload);
}
async function freePort(){
  const s=net.createServer();await new Promise(r=>s.listen(0,"127.0.0.1",r));
  const p=s.address().port;await new Promise(r=>s.close(r));return p;
}
function request(port,ca,url,method="GET",body=null,headers={}){
  return new Promise((resolve,reject)=>{
    const payload=body===null?null:JSON.stringify(body);
    const req=https.request({hostname:"localhost",port,path:url,method,ca,
      headers:{...(payload?{"content-type":"application/json","content-length":Buffer.byteLength(payload)}:{}),...headers},
      timeout:7000},res=>{
        const chunks=[];res.on("data",x=>chunks.push(x));res.on("end",()=>{
          const text=Buffer.concat(chunks).toString("utf8");
          let data;try{data=JSON.parse(text);}catch{data=text;}
          resolve({status:res.statusCode,headers:res.headers,data});
        });
      });
    req.on("error",reject);req.on("timeout",()=>req.destroy(Error("HTTPS test request timed out")));
    req.end(payload);
  });
}
async function verifyActualChromeOidc({port,tmp}) {
  const chrome=process.env.CLAIMSATHI_CHROME ||
    (process.platform==="darwin"?"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome":"/usr/bin/google-chrome");
  if(!fs.existsSync(chrome)||typeof WebSocket!=="function") {
    console.log("SECURE_BROWSER_OIDC_SKIP: Chrome or native WebSocket unavailable");
    return;
  }
  const debugPort=await freePort();
  // This ephemeral browser only visits synthetic loopback test services.
  // Hosted Linux runners often disable Chrome user namespaces and have a
  // small /dev/shm, so use the CI-specific headless launch flags there.
  const linuxCiFlags = process.platform==="linux" && process.env.CI==="true" ?
    ["--no-sandbox","--disable-dev-shm-usage"] : [];
  const browser=spawn(chrome,["--headless=new","--no-first-run","--no-default-browser-check",
    "--disable-background-networking","--disable-extensions","--ignore-certificate-errors",
    ...linuxCiFlags,
    "--remote-allow-origins=*","--remote-debugging-port="+debugPort,
    "--user-data-dir="+path.join(tmp,"chrome-profile"),"about:blank"],
    {stdio:"ignore"});
  let ws;
  try {
    let page;
    for(let i=0;i<200;i++){
      try {
        const list=await fetch("http://127.0.0.1:"+debugPort+"/json/list").then(r=>r.json());
        page=list.find(item=>item.type==="page"&&item.webSocketDebuggerUrl);
        if(page)break;
      }catch{}
      await new Promise(r=>setTimeout(r,100));
    }
    assert.ok(page,"Chrome DevTools page did not become available");
    const debuggerUrl=new URL(page.webSocketDebuggerUrl);
    // Chrome binds its debugging endpoint to loopback. Pin the WebSocket host
    // to IPv4 so Node does not stall on an IPv6 localhost resolution attempt.
    debuggerUrl.hostname="127.0.0.1";
    ws=new WebSocket(debuggerUrl.href);
    await Promise.race([
      new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true});}),
      new Promise((_,reject)=>setTimeout(()=>reject(Error("Chrome DevTools WebSocket connection timed out")),5000))
    ]);
    let id=0;const pending=new Map();
    ws.addEventListener("message",e=>{
      let value;try{value=JSON.parse(String(e.data));}catch{return;}
      const current=pending.get(value.id);if(!current)return;pending.delete(value.id);
      if(value.error)current.reject(Error(value.error.message));
      else current.resolve(value.result);
    });
    const send=(method,params={})=>new Promise((resolve,reject)=>{
      const current=++id;pending.set(current,{resolve,reject});
      ws.send(JSON.stringify({id:current,method,params}));
    });
    const evaluate=async(expression)=>{
      const x=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});
      if(x.exceptionDetails)throw Error("Chrome JavaScript evaluation failed");
      return x.result?.value;
    };
    await send("Page.enable");await send("Runtime.enable");
    await send("Page.navigate",{url:"https://localhost:"+port+"/"});
    let ok=false;
    for(let i=0;i<160;i++){
      try{
        ok=await evaluate('typeof state!=="undefined"&&state.authMode==="oidc"&&Boolean(state.csrfToken)&&document.querySelector("#account-label")?.textContent==="Signed-in account"&&document.querySelector("#sample-claim")?.classList.contains("hidden")');
        if(ok)break;
      }catch{}
      await new Promise(r=>setTimeout(r,100));
    }
    assert.equal(ok,true,"Chrome did not complete automatic OIDC login and secure UI bootstrap");
    assert.equal(await evaluate('fetch("/api/claims",{credentials:"same-origin"}).then(r=>r.status)'),200);
    console.log("SECURE_BROWSER_OIDC_PASS: actual Chrome followed login, established CSRF session, and loaded authorized claims");
  }finally{
    if(ws){
      try{
        const closed=new Promise(resolve=>{ws.addEventListener("close",resolve,{once:true});setTimeout(resolve,1000);});
        ws.close();await closed;
      }catch{}
    }
    const exited=new Promise(resolve=>browser.once("exit",resolve));
    browser.kill("SIGTERM");
    await Promise.race([exited,new Promise(resolve=>setTimeout(resolve,2500))]);
    if(browser.exitCode===null)browser.kill("SIGKILL");
  }
}
test("real HTTPS app authenticates an OIDC account, enforces tenant, CSRF and encrypted deletion",{timeout:120000},async t=>{
  if(process.platform==="win32"){t.skip("OpenSSL integration fixture requires macOS/Linux");return;}
  try{execFileSync("openssl",["version"],{stdio:"ignore"});}
  catch{t.skip("OpenSSL binary unavailable for ephemeral test certificate");return;}
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"claimsathi-phase7-"));
  t.after(()=>fs.rmSync(tmp,{force:true,recursive:true,maxRetries:15,retryDelay:100}));
  const cert=path.join(tmp,"certificate.pem"),tlsKey=path.join(tmp,"tls-private.pem");
  execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes",
    "-keyout",tlsKey,"-out",cert,"-days","1","-subj","/CN=localhost",
    "-addext","subjectAltName=DNS:localhost,IP:127.0.0.1"],{stdio:"ignore"});
  fs.chmodSync(tlsKey,0o600);
  const ca=fs.readFileSync(cert);
  const keyFile=(name,bytes=crypto.randomBytes(32))=>{
    const f=path.join(tmp,name);fs.writeFileSync(f,bytes.toString("base64")+"\n",{mode:0o600});return f;
  };
  const storageKeyBytes=crypto.randomBytes(32),auditKeyBytes=crypto.randomBytes(32);
  const storageKey=keyFile("storage.key",storageKeyBytes),auditKey=keyFile("audit.key",auditKeyBytes);
  const clientSecret=path.join(tmp,"client-secret");
  fs.writeFileSync(clientSecret,"test-client-secret\n",{mode:0o600});
  const {privateKey,publicKey}=crypto.generateKeyPairSync("rsa",{modulusLength:2048});
  const jwk=await exportJWK(publicKey);Object.assign(jwk,{kid:"synthetic-key",alg:"RS256",use:"sig"});
  const codes=new Map(),idpPort=await freePort(),port=await freePort();
  const issuer="https://localhost:"+idpPort,publicOrigin="https://localhost:"+port;
  const identity=https.createServer({key:fs.readFileSync(tlsKey),cert:ca},async(req,res)=>{
    const u=new URL(req.url,issuer);
    if(u.pathname==="/.well-known/openid-configuration")
      return json(res,200,{issuer,authorization_endpoint:issuer+"/authorize",
        token_endpoint:issuer+"/token",jwks_uri:issuer+"/jwks",
        response_types_supported:["code"],subject_types_supported:["public"],
        id_token_signing_alg_values_supported:["RS256"],
        grant_types_supported:["authorization_code"],
        token_endpoint_auth_methods_supported:["client_secret_post"]});
    if(u.pathname==="/jwks")return json(res,200,{keys:[jwk]});
    if(u.pathname==="/authorize"){
      if(u.searchParams.get("redirect_uri")!==publicOrigin+"/auth/callback" ||
         u.searchParams.get("response_type")!=="code" ||
         u.searchParams.get("code_challenge_method")!=="S256")
        return json(res,400,{error:"invalid_authorization_request"});
      const code=crypto.randomBytes(16).toString("hex");
      codes.set(code,{sub:"synthetic-browser-user",role:"claimant",tenant:"browser-tenant",nonce:u.searchParams.get("nonce")});
      const redirect=new URL(publicOrigin+"/auth/callback");
      redirect.searchParams.set("code",code);
      redirect.searchParams.set("state",u.searchParams.get("state"));
      res.writeHead(302,{location:redirect.href,"cache-control":"no-store"});res.end();return;
    }
    if(u.pathname==="/token"){
      let raw="";for await (const x of req)raw+=x;
      const form=new URLSearchParams(raw);
      const claim=codes.get(form.get("code"));
      if(!claim||form.get("client_id")!=="phase7-client"||!form.get("code_verifier"))
        return json(res,400,{error:"invalid_grant"});
      codes.delete(form.get("code"));
      const token=await new SignJWT({sub:claim.sub,roles:[claim.role],tenant:claim.tenant,
        nonce:claim.nonce,iss:issuer,aud:"phase7-client",iat:Math.floor(Date.now()/1000),
        exp:Math.floor(Date.now()/1000)+300})
        .setProtectedHeader({alg:"RS256",kid:"synthetic-key"}).sign(privateKey);
      return json(res,200,{access_token:"synthetic",id_token:token,token_type:"Bearer",expires_in:300});
    }
    json(res,404,{error:"not_found"});
  });
  await new Promise(r=>identity.listen(idpPort,"127.0.0.1",r));
  t.after(()=>new Promise(r=>{identity.closeAllConnections();identity.close(r);}));
  const dataDir=path.join(tmp,"appdata");
  const env={...process.env,PORT:String(port),DATA_DIR:dataDir,
    AUTH_MODE:"oidc",CLAIMSATHI_STORAGE_KEY_FILE:storageKey,
    CLAIMSATHI_AUDIT_KEY_FILE:auditKey,
    CLAIMSATHI_RETENTION_DAYS:"7",
    CLAIMSATHI_RETENTION_POLICY_ID:"synthetic-test-policy",
    CLAIMSATHI_RETENTION_REVIEWED:"true",
    CLAIMSATHI_CONSENT_COPY_VERSION:"synthetic-test-notice",
    CLAIMSATHI_CONSENT_COPY_REVIEWED:"true",
    CLAIMSATHI_TLS_CERT_FILE:cert,CLAIMSATHI_TLS_KEY_FILE:tlsKey,
    CLAIMSATHI_PUBLIC_ORIGIN:publicOrigin,OIDC_ISSUER:issuer,
    OIDC_CLIENT_ID:"phase7-client",OIDC_CLIENT_SECRET_FILE:clientSecret,
    OIDC_ROLE_CLAIM:"roles",OIDC_TENANT_CLAIM:"tenant",
    OIDC_ROLE_MAP:JSON.stringify({claimant:["claimant"],reviewer:["reviewer"],administrator:["administrator"]}),
    NODE_EXTRA_CA_CERTS:cert,SIE_API_KEY:"",SIE_BASE_URL:"",
  };
  const app=spawn(process.execPath,["server.js"],{cwd:PROJECT_ROOT,env,stdio:["ignore","pipe","pipe"]});
  let logs="";app.stdout.on("data",x=>logs+=x.toString());app.stderr.on("data",x=>logs+=x.toString());
  t.after(()=>{app.kill("SIGTERM");});
  let ready=false;
  for(let attempt=0;attempt<240;attempt++){
    if(app.exitCode!==null)break;
    try{
      const response=await request(port,ca,"/api/health");
      if(response.status===200){assert.equal(response.data.mode,"oidc");ready=true;break;}
    }catch{}
    await new Promise(r=>setTimeout(r,100));
  }
  assert.equal(ready,true,"App must start with ephemeral HTTPS IdP; logs: "+logs.slice(-500));
  const health=await request(port,ca,"/api/health");
  assert.equal(health.headers["strict-transport-security"]!==undefined,true);
  assert.equal(health.headers["x-frame-options"],"DENY");
  assert.equal((await request(port,ca,"/api/claims")).status,401);
  assert.equal((await request(port,ca,"/auth/csrf")).status,401);
  const login=async(sub,tenant,role="claimant")=>{
    const start=await request(port,ca,"/auth/login");
    assert.equal(start.status,302);
    const authorization=new URL(start.headers.location);
    assert.equal(authorization.searchParams.get("code_challenge_method"),"S256");
    const code=crypto.randomBytes(10).toString("hex");
    codes.set(code,{sub,tenant,role,nonce:authorization.searchParams.get("nonce")});
    const cookie=start.headers["set-cookie"][0].split(";")[0];
    const callback=await request(port,ca,"/auth/callback?code="+code+"&state="+authorization.searchParams.get("state"),"GET",null,{cookie});
    assert.equal(callback.status,302);
    const sessionCookie=callback.headers["set-cookie"].find(s=>s.startsWith("__Host-claimsathi.sid=")).split(";")[0];
    const csrf=await request(port,ca,"/auth/csrf","GET",null,{cookie:sessionCookie});
    assert.equal(csrf.status,200);
    assert.match(csrf.data.csrf_token,/^[a-f0-9]{64}$/);
    return {cookie:sessionCookie,csrf:csrf.data.csrf_token};
  };
  const alice=await login("synthetic-user-a","tenant-a");
  const b=await login("synthetic-user-b","tenant-b");
  const reviewer=await login("synthetic-reviewer","tenant-a","reviewer");
  const admin=await login("synthetic-admin","tenant-a","administrator");
  const aliceHeaders={cookie:alice.cookie,origin:publicOrigin,"x-csrf-token":alice.csrf};
  assert.equal((await request(port,ca,"/api/claims","POST",{}, {cookie:alice.cookie})).status,403);
  assert.equal((await request(port,ca,"/api/claims","POST",{}, {cookie:alice.cookie,origin:"https://evil.invalid","x-csrf-token":alice.csrf})).status,403);
  const created=await request(port,ca,"/api/claims","POST",{locale:"en"},aliceHeaders);
  assert.equal(created.status,201);
  assert.equal(created.data.tenant_id,"tenant-a");
  const id=created.data.id;
  const initialConsent=await request(port,ca,"/api/privacy/consent?claim_id="+id,"GET",null,{cookie:alice.cookie});
  assert.equal(initialConsent.status,200);assert.deepEqual(initialConsent.data.consents,[]);
  const consentBody={claim_id:id,purpose:"third_party_document_processing",consented:true,copy_version:"synthetic-test-notice"};
  assert.equal((await request(port,ca,"/api/privacy/consent","POST",{...consentBody,copy_version:"wrong-version"},aliceHeaders)).status,409);
  assert.equal((await request(port,ca,"/api/privacy/consent","POST",consentBody,aliceHeaders)).status,200);
  assert.equal((await request(port,ca,"/api/privacy/consent","POST",{...consentBody,consented:false},aliceHeaders)).status,200);
  const consentHistory=await request(port,ca,"/api/privacy/consent?claim_id="+id,"GET",null,{cookie:alice.cookie});
  assert.equal(consentHistory.data.consents.length,2);
  assert.equal(consentHistory.data.consents[0].consented,true);
  assert.equal(consentHistory.data.consents[1].consented,false);
  const saved=fs.readFileSync(path.join(dataDir,"cases",id+".json"));
  assert.equal(saved.subarray(0,7).toString("ascii"),"CSGCM1\0");
  assert.equal(saved.includes(Buffer.from("tenant-a")),false);
  assert.equal((await request(port,ca,"/api/claims/"+id,"GET",null,{cookie:b.cookie})).status,403);
  assert.equal((await request(port,ca,"/api/claims/"+id,"GET",null,{cookie:reviewer.cookie})).status,403);
  assert.equal((await request(port,ca,"/api/claims/"+id,"GET",null,{cookie:admin.cookie})).status,200);
  assert.equal((await request(port,ca,"/api/claims","POST",{}, {cookie:reviewer.cookie,origin:publicOrigin,"x-csrf-token":reviewer.csrf})).status,403);
  assert.equal((await request(port,ca,"/api/privacy/export?claim_id="+id,"GET",null,{cookie:admin.cookie})).status,403);
  const bList=await request(port,ca,"/api/claims","GET",null,{cookie:b.cookie});
  assert.equal(bList.status,200);assert.deepEqual(bList.data.items,[]);
  const privateExport=await request(port,ca,"/api/privacy/export?claim_id="+id,"GET",null,{cookie:alice.cookie});
  assert.equal(privateExport.status,200);
  assert.equal(privateExport.data.claim.id,id);
  assert.equal((await request(port,ca,"/api/privacy/export?claim_id="+id,"GET",null,{cookie:b.cookie})).status,403);
  const deleted=await request(port,ca,"/api/privacy/data","DELETE",{claim_id:id},aliceHeaders);
  assert.equal(deleted.status,200);
  assert.equal(deleted.data.status,"deleted");
  assert.equal(fs.existsSync(path.join(dataDir,"cases",id+".json")),false);
  const auditRows=fs.readFileSync(path.join(dataDir,"audit-chain.jsonl"),"utf8").trim().split("\n").map(JSON.parse);
  assert.equal(verifyAuditChain(auditRows,auditKeyBytes),true);
  const logout=await request(port,ca,"/auth/logout","POST",null,aliceHeaders);
  assert.equal(logout.status,200);
  assert.equal((await request(port,ca,"/api/claims","GET",null,{cookie:alice.cookie})).status,401);
  await verifyActualChromeOidc({port,tmp});
});
