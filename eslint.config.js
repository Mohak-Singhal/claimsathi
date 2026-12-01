"use strict";
// Correctness-first lint gate. Style is deliberately not enforced here: the goal
// is to catch undefined names, duplicate declarations and unreachable code —
// the classes of bug that a large refactor can introduce silently.
const nodeGlobals = {
  require: "readonly", module: "writable", exports: "writable", process: "readonly",
  console: "readonly", Buffer: "readonly", __dirname: "readonly", __filename: "readonly",
  URL: "readonly", URLSearchParams: "readonly", fetch: "readonly", crypto: "readonly",
  setTimeout: "readonly", clearTimeout: "readonly", setInterval: "readonly",
  clearInterval: "readonly", structuredClone: "readonly", TextDecoder: "readonly",
  TextEncoder: "readonly", AbortSignal: "readonly", AbortController: "readonly",
  globalThis: "readonly", queueMicrotask: "readonly", performance: "readonly",
  WebSocket: "readonly",
};
const browserGlobals = {
  window: "readonly", document: "readonly", navigator: "readonly",
  localStorage: "readonly", sessionStorage: "readonly", Blob: "readonly",
  File: "readonly", FileReader: "readonly", FormData: "readonly", Image: "readonly",
  SpeechSynthesisUtterance: "readonly", requestAnimationFrame: "readonly",
  cancelAnimationFrame: "readonly", MutationObserver: "readonly",
  HTMLElement: "readonly", CustomEvent: "readonly", Event: "readonly",
  getComputedStyle: "readonly", location: "readonly", history: "readonly",
  MediaRecorder: "readonly", XMLHttpRequest: "readonly",
};

module.exports = [
  {
    ignores: ["node_modules/**", "work/**", "data/**", "coverage/**"],
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "commonjs",
      globals: nodeGlobals,
    },
    rules: {
      "no-undef": "error",
      "no-redeclare": "error",
      "no-dupe-keys": "error",
      "no-dupe-args": "error",
      "no-unreachable": "error",
      "no-self-assign": "error",
      "no-cond-assign": ["error", "except-parens"],
      "no-fallthrough": "error",
      "no-unused-vars": ["warn", { args: "none", caughtErrors: "none" }],
      "no-empty": ["warn", { allowEmptyCatch: true }],
    },
  },
  {
    files: ["public/**/*.js"],
    languageOptions: {
      sourceType: "script",
      globals: browserGlobals,
    },
  },
];
