"use strict";

function postJsonWithProgress({ url, body, headers = {}, onProgress, xhrFactory }) {
  const makeXhr = xhrFactory || (() => new XMLHttpRequest());
  return new Promise((resolve, reject) => {
    const xhr = makeXhr();
    xhr.open("POST", url, true);
    xhr.setRequestHeader("content-type", "application/json");
    for (const [name,value] of Object.entries(headers)) xhr.setRequestHeader(name,value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0 && typeof onProgress === "function") {
        const loaded = Math.max(0, Math.min(event.loaded, event.total));
        onProgress({ loaded, total: event.total, percent: Math.min(100, Math.floor((loaded / event.total) * 100)) });
      }
    };
    xhr.onload = () => {
      let data;
      try { data = JSON.parse(xhr.responseText); }
      catch { reject(Error("The local app returned an unreadable response.")); return; }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(Error(data?.error?.message || data?.reason || data?.code || "Upload failed. Try again."));
        return;
      }
      resolve(data);
    };
    xhr.onerror = () => reject(Error("Upload connection failed. Check your connection and try again."));
    xhr.onabort = () => reject(Error("Upload was cancelled."));
    xhr.send(JSON.stringify(body));
  });
}

if (typeof module !== "undefined" && module.exports) module.exports = { postJsonWithProgress };
else if (typeof window !== "undefined") window.ClaimSathiUpload = { postJsonWithProgress };
