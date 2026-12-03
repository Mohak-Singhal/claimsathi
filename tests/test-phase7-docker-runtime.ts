// @ts-nocheck -- legacy JavaScript migration; strict typing pending explicit types
"use strict";
// Test fixtures and subprocesses resolve from the application repository root.
const PROJECT_ROOT = require("node:path").resolve(__dirname, "..");
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=PROJECT_ROOT;
const docker=fs.readFileSync(path.join(root,"Dockerfile"),"utf8");
// Dockerfile continuation lines form one logical COPY instruction.
const dockerInstructions = docker.replace(/\\\r?\n[ \t]*/g, " ");
const copies = [...dockerInstructions.matchAll(/^COPY\s+(.+)$/gm)]
  .flatMap(match => match[1].trim().split(/\s+/).slice(0, -1));
const copied=new Set(copies);
test("container packages every local Node module transitively required at startup",()=>{
  const visited=new Set();
  function visit(file){
    if(visited.has(file))return;
    visited.add(file);
    assert.ok(fs.existsSync(path.join(root,file)),"Missing required source file: "+file);
    const source=fs.readFileSync(path.join(root,file),"utf8");
    for(const match of source.matchAll(/require\(\s*["'](\.\/[^"'\s]+)["']\s*\)/g)){
      const relative=match[1];
      const resolved=path.posix.normalize(path.posix.join(path.posix.dirname(file),relative));
      const candidate=fs.existsSync(path.join(root,resolved+".js"))?resolved+".js":resolved;
      assert.ok(copied.has(candidate)||copied.has(path.posix.dirname(candidate))||
        [...copied].some(p=>candidate.startsWith(p.replace(/\/$/,"")+"/")),
      "Dockerfile omits runtime dependency: "+file+" -> "+candidate);
      if(candidate.endsWith(".js"))visit(candidate);
    }
  }
  visit("server.js");
  assert.ok(visited.has("src/oidc-auth.js"));
  assert.ok(visited.has("src/security-foundation.js"));
  assert.ok(visited.has("src/bill-review.js"));
  assert.ok(visited.has("src/document-intelligence.js"));
});
test("synthetic Docker compose exposes only the Mac loopback port while binding internally",()=>{
  const compose=fs.readFileSync(path.join(root,"docker-compose.yml"),"utf8");
  assert.match(compose,/127\.0\.0\.1:\$\{CLAIMSATHI_HOST_PORT:-3000\}:3000/);
  assert.match(compose,/CLAIMSATHI_ALLOW_NETWORK_DEMO:\s*["\x27]true["\x27]/);
  assert.match(compose,/DATA_DIR:\s*\/app\/runtime/);
});
