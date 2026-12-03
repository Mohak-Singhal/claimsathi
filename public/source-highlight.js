"use strict";
// Display-time coordinates are always derived from source-provenanced geometry.
// Bare OCR bbox arrays do not carry units, frame or source image dimensions and
// therefore can NEVER produce a visual highlight.
(function (root) {
  function sourceHighlightRect(geometry, doc, physicalPage, naturalWidth, naturalHeight, options = {}) {
    const invalid = () => null;
    if (!geometry || !doc || geometry.document_id !== doc.id ||
        geometry.source_sha256 !== doc.sha256 ||
        geometry.physical_page !== physicalPage ||
        !Number.isSafeInteger(physicalPage) || physicalPage < 1 ||
        !["xyxy", "xywh"].includes(geometry.bbox_format) ||
        !["pixels", "normalized"].includes(geometry.units) ||
        !["top-left", "bottom-left"].includes(geometry.origin) ||
        !Array.isArray(geometry.bbox) || geometry.bbox.length !== 4 ||
        !geometry.bbox.every(v => typeof v === "number" && Number.isFinite(v))) return invalid();
    const width = geometry.source_width, height = geometry.source_height;
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
        width < 1 || height < 1) return invalid();
    const exif = options.pdf ? 1 : (geometry.exif_orientation ?? 1);
    if (![1,3,6,8].includes(exif)) return invalid();
    if (options.pdf && (!geometry.pdf_raster_already_rotated ||
        geometry.pdf_rotation_degrees !== options.pdfRotation)) return invalid();
    const rotatedWidth = exif === 6 || exif === 8 ? height : width;
    const rotatedHeight = exif === 6 || exif === 8 ? width : height;
    // In PDF mode these dimensions describe the verified OCR raster, which
    // scales proportionally with the PDF.js rotated viewport (not its DPR).
    if (!options.pdf && (naturalWidth !== rotatedWidth || naturalHeight !== rotatedHeight))
      return invalid();
    if (options.pdf &&
        Math.abs(width / height - naturalWidth / naturalHeight) > 0.015) return invalid();
    let [x0,y0,x1,y1] = geometry.bbox;
    if (geometry.bbox_format === "xywh") { x1 += x0; y1 += y0; }
    if (geometry.units === "normalized") {
      if (geometry.bbox.some(n => n < 0 || n > 1)) return invalid();
      x0 *= width; x1 *= width; y0 *= height; y1 *= height;
    }
    if (geometry.origin === "bottom-left") [y0,y1] = [height-y1,height-y0];
    if (!([x0,y0,x1,y1].every(Number.isFinite)) ||
        x0 < 0 || y0 < 0 || x1 <= x0 || y1 <= y0 || x1 > width || y1 > height)
      return invalid();
    if (exif === 3) [x0,y0,x1,y1] = [width-x1,height-y1,width-x0,height-y0];
    if (exif === 6) [x0,y0,x1,y1] = [height-y1,x0,height-y0,x1];
    if (exif === 8) [x0,y0,x1,y1] = [y0,width-x1,y1,width-x0];
    if (x1 <= x0 || y1 <= y0) return invalid();
    return { left: x0/rotatedWidth, top: y0/rotatedHeight,
      width: (x1-x0)/rotatedWidth, height: (y1-y0)/rotatedHeight };
  }
  function overlay(stage, rect) {
    if (!rect) return false;
    const highlight = document.createElement("div");
    highlight.className = "source-trusted-highlight";
    highlight.setAttribute("aria-hidden", "true");
    highlight.style.left = (rect.left * 100) + "%";
    highlight.style.top = (rect.top * 100) + "%";
    highlight.style.width = (rect.width * 100) + "%";
    highlight.style.height = (rect.height * 100) + "%";
    stage.append(highlight);
    return true;
  }
  async function showSource({ frame, note, doc, claimId, page = 1, zoom = 100, geometry = null }) {
    const base = "/api/claims/" + encodeURIComponent(claimId) +
      "/document-source/" + encodeURIComponent(doc.id);
    const pdf = doc.mime_type === "application/pdf";
    const physicalPage = Number.isInteger(page) && page > 0 ? page : 1;
    const requestedZoom = Math.min(250, Math.max(50, Number(zoom) || 100));
    const stage = document.createElement("div");
    stage.className = "source-page-stage";
    frame.replaceChildren(stage);
    frame.classList.remove("hidden");
    if (note) note.textContent = "Loading original document page " + physicalPage + ".";
    let positioned = false;
    if (pdf) {
      try {
        const pdfjs = await import("/vendor/pdfjs/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = "/vendor/pdfjs/pdf.worker.mjs";
        const loading = pdfjs.getDocument({ url: base, withCredentials: true,
          enableXfa: false, isEvalSupported: false });
        const loaded = await loading.promise;
        if (physicalPage > loaded.numPages) throw Error("SOURCE_PAGE_OUT_OF_BOUNDS");
        const pdfPage = await loaded.getPage(physicalPage);
        const viewport = pdfPage.getViewport({ scale: requestedZoom / 100 });
        const dpr = Math.min(3, window.devicePixelRatio || 1);
        const canvas = document.createElement("canvas");
        canvas.className = "source-canvas";
        canvas.setAttribute("aria-label", "Original PDF page " + physicalPage);
        canvas.width = Math.ceil(viewport.width * dpr);
        canvas.height = Math.ceil(viewport.height * dpr);
        canvas.style.width = viewport.width + "px";
        // The stage's height must follow the responsive canvas, not an
        // unscaled fixed CSS height, otherwise the overlay drifts on mobile.
        stage.style.width = viewport.width + "px";
        stage.append(canvas);
        await pdfPage.render({ canvasContext: canvas.getContext("2d"), canvas,
          viewport, transform: [dpr,0,0,dpr,0,0] }).promise;
        const rect = sourceHighlightRect(geometry, doc, physicalPage,
          viewport.width, viewport.height, { pdf: true, pdfRotation: pdfPage.rotate });
        positioned = overlay(stage, rect);
      } catch (error) {
        stage.replaceChildren();
        const fallback = document.createElement("iframe");
        fallback.className = "source-pdf";
        fallback.title = "Original PDF (native viewer, no exact highlight)";
        fallback.src = base + "#page=" + physicalPage + "&zoom=" + Math.round(requestedZoom);
        stage.className = "source-native-pdf-fallback";
        stage.append(fallback);
      }
    } else {
      const img = document.createElement("img");
      img.alt = "Original uploaded image";
      img.className = "source-image";
      img.src = base;
      await new Promise((resolve,reject) => {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", () => reject(Error("SOURCE_IMAGE_UNAVAILABLE")), { once: true });
      });
      stage.style.width = (img.naturalWidth * requestedZoom / 100) + "px";
      stage.append(img);
      const rect = sourceHighlightRect(geometry, doc, physicalPage,
        img.naturalWidth, img.naturalHeight);
      positioned = overlay(stage, rect);
    }
    if (note) note.textContent = positioned
      ? "Outlined source location is derived from verified OCR geometry. Read the original characters before confirming."
      : "Original page shown. Precise highlight unavailable: the OCR location or its coordinate mapping is not verified. Check the source quotation manually.";
    return { highlighted: positioned };
  }
  root.claimsathiSource = { sourceHighlightRect, showSource };
  if (typeof module !== "undefined" && module.exports)
    module.exports = { sourceHighlightRect };
})(typeof window === "undefined" ? globalThis : window);
