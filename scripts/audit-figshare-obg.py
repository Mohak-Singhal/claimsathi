#!/usr/bin/env python3
"""Non-sensitive, streaming integrity/structure audit of the licensed Indian
OOPE workbook. This is NOT an OCR invoice benchmark. No medical-row values,
names or patient details are exported; only population and metadata counts.
Unbounded XML expansion is avoided. Never dispatch hosted inference.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from zipfile import ZipFile, BadZipFile
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DIR = ROOT / "work" / "ocr-upgrade" / "figshare-27080365-v3"
FILE = DIR / "OOPE_OBG.xlsx"
OUTPUT = DIR / "source-audit-v1.json"
EXPECTED_BYTES = 114988227
EXPECTED_MD5 = "f57ac541c70535049024ab0d7d4a4c2c"
BLOCK = 4 * 1024 * 1024
TOKEN_RE = re.compile(rb'<row\s+r="([0-9]+)"|<v>')
NAMESPACE = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RELATIONSHIP_NS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"

def file_hashes():
    md5 = hashlib.md5()
    sha256 = hashlib.sha256()
    with FILE.open("rb") as stream:
        while chunk := stream.read(BLOCK):
            md5.update(chunk)
            sha256.update(chunk)
    return md5.hexdigest(), sha256.hexdigest()

def sheet_metrics(archive, name):
    # Match only document-defined row markers and occupied-value elements.
    # style-only empty rows are not patients.
    occupied = 0
    active_row = None
    occupied_rows = 0
    last_occupied_row = 0
    processed = 0
    dangling = b""
    with archive.open(name) as data:
        while chunk := data.read(BLOCK):
            processed += len(chunk)
            segment = dangling + chunk
            # Preserve up to 128 bytes for tag boundary, without recounting.
            ending = len(segment) - 128
            if ending <= 0:
                dangling = segment
                continue
            for match in TOKEN_RE.finditer(segment, 0, ending):
                if match.group(1):
                    active_row = int(match.group(1))
                elif active_row is not None:
                    occupied += 1
                    if active_row != last_occupied_row:
                        occupied_rows += 1
                        last_occupied_row = active_row
            dangling = segment[ending:]
        for match in TOKEN_RE.finditer(dangling):
            if match.group(1):
                active_row = int(match.group(1))
            elif active_row is not None:
                occupied += 1
                if active_row != last_occupied_row:
                    occupied_rows += 1
                    last_occupied_row = active_row
    # Treat as structure stats, not proof of independently verified patient count.
    return {"xml_bytes": processed, "nonempty_v_elements": occupied,
            "rows_with_value_elements": occupied_rows,
            "last_row_with_value": last_occupied_row}

def main():
    if OUTPUT.exists():
        raise RuntimeError("REFUSE_EXISTING_AUDIT_FILE")
    size = FILE.stat().st_size
    if size != EXPECTED_BYTES:
        raise RuntimeError("FIGSHARE_FILE_SIZE_MISMATCH")
    md5, sha256 = file_hashes()
    if md5 != EXPECTED_MD5:
        raise RuntimeError("FIGSHARE_CHECKSUM_MISMATCH")
    with ZipFile(FILE, "r") as archive:
        names = archive.namelist()
        if len(names) > 60 or len(names) != len(set(names)):
            raise RuntimeError("UNEXPECTED_OOXML_ENTRY_LAYOUT")
        total_uncompressed = sum(z.file_size for z in archive.infolist())
        if total_uncompressed > 1_400_000_000:
            raise RuntimeError("UNEXPECTED_UNCOMPRESSED_WORKBOOK_SIZE")
        media = [s for s in names if s.startswith(("xl/media/", "xl/embeddings/"))]
        wb = ET.fromstring(archive.read("xl/workbook.xml"))
        sheets = [s.attrib["name"] for s in wb.findall(f".//{NAMESPACE}sheet")]
        sheet_files = sorted(
            (n for n in names if re.fullmatch(r"xl/worksheets/sheet\d+\.xml", n)),
            key=lambda n: int(re.search(r"sheet(\d+)\.xml", n).group(1))
        )
        if len(sheet_files) != len(sheets):
            raise RuntimeError("WORKBOOK_SHEET_COUNT_DISAGREES")
        # Workbook relation ordering matches these indexed sheet file names.
        summary = []
        for index, file in enumerate(sheet_files):
            data = sheet_metrics(archive, file)
            summary.append({"sheet": sheets[index], "xml_name": file, **data})
    report = {
        "schema_version": "1.0",
        "status": "PUBLIC_ANONYMISED_FINANCIAL_WORKBOOK_INSPECTED_NOT_OCR_SOURCE",
        "doi": "10.6084/m9.figshare.27080365.v3",
        "figshare_file_id": 49340929,
        "license": "CC BY 4.0",
        "published_anonymised_per_article": True,
        "source_md5_matches_figshare": True,
        "original_file_size_bytes": size,
        "source_sha256": sha256,
        "xlsx_sheet_count": len(sheets),
        "embedded_media_or_documents": len(media),
        "spreadsheet_cells_are_not_original_bill_images": True,
        "uncompressed_xml_bytes": total_uncompressed,
        "approximate_population_not_verified_from_row_counts": True,
        "no_patient_data_exported": True,
        "production_invoice_ocr_acceptance_supported": False,
        "sheet_metrics": summary,
        "limitations": [
            "Value-bearing cells can contain headers and multiple rows per encounter",
            "OOXML rows are spreadsheet data, not original hospital invoice images",
            "Published sample size must not be inferred directly from XML row count",
            "The 15 sheets are stratified by surgery and insurance category",
        ],
    }
    fd = os.open(OUTPUT, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as sink:
        json.dump(report, sink, indent=2)
        sink.write("\n")
    print(json.dumps({
        "status": report["status"],
        "sheets": report["xlsx_sheet_count"],
        "embedded_media": report["embedded_media_or_documents"],
        "source_md5_matches": report["source_md5_matches_figshare"],
        "total_value_rows": sum(x["rows_with_value_elements"] for x in summary),
        "source_sha256": sha256,
        "report_path": str(OUTPUT),
    }))

if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print("FIGSHARE_AUDIT_FAILED", str(e) if str(e).isupper() else type(e).__name__, file=sys.stderr)
        sys.exit(1)
