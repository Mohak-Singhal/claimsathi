#!/usr/bin/env bash
# Synthetic offline-voice, real-browser five-case walkthrough.
# No SIE account key, no real patient files, no new hosted inference.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/work/hackathon-submission-final-20261201"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
[[ -x "$CHROME" ]] || { echo "Chrome required for real-browser capture" >&2; exit 2; }
command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null && command -v say >/dev/null || {
  echo "Local ffmpeg, ffprobe and say commands are required" >&2;exit 2;
}
mkdir -p "$OUT/screenshots"
SESSION="$(mktemp -d)"
PID=""
cleanup(){
  if [[ -n "$PID" ]];then kill "$PID" 2>/dev/null || true;wait "$PID" 2>/dev/null || true;fi
  rm -rf "$SESSION"
}
trap cleanup EXIT
PORT="$(python3 - <<'PY'
import socket
s=socket.socket();s.bind(('127.0.0.1',0));print(s.getsockname()[1]);s.close()
PY
)"
(
 cd "$ROOT"
 env -u SIE_API_KEY -u SIE_API_KEY_FILE -u SIE_BASE_URL \
   NODE_ENV=development CLAIMSATHI_SECURITY_MODE=local-demo \
   DATA_DIR="$SESSION/appdata" PORT="$PORT" node server.js
) > "$OUT/capture-server.log" 2>&1 &
PID="$!"
BASE="http://127.0.0.1:$PORT"
ok=0
for _ in $(seq 1 100);do
 if curl -fsS "$BASE/api/health" >/dev/null 2>&1;then ok=1;break;fi
 sleep 0.12
done
[[ "$ok" -eq 1 ]] || { echo "Synthetic app did not start" >&2;exit 2; }

IDS=("case-01-hindi-complete" "case-02-messy-references" \
  "case-03-policy-ambiguous" "case-04-duplicate-settlement" \
  "case-05-partial-settlement")
SAYINGS=(
 "ClaimSathi prepares Indian medical insurance claims from paper bills, uploaded calls, and text. Here, hosted Superlinked S I E previously read Hindi voice and hospital documents, and produced a source-linked JSON claim draft. A person still has to approve it."
 "This photographed invoice contains a messy reference, R M O V I S C H G. ClaimSathi matches it to resident medical officer visits in the catalogue. That is an exact terminology alias, not a promise that insurance covers the charge."
 "If the correct policy schedule or version is missing, ClaimSathi will not guess. It asks for the missing evidence in Hindi and keeps any coverage decision unknown."
 "Past transactions matter. An invoice that might have been reimbursed before is held for review with its supporting evidence. The agent does not accuse the family of fraud and does not submit a second claim."
 "For a sixty four thousand rupee bill, and fifty eight thousand already reimbursed, ClaimSathi identifies a six thousand rupee difference in exact integer paise. The Hinglish claimant message has a recorded S I E guard verdict. The old insurer query draft is withheld because its own recipient specific guard was not recorded. The result is a human review package, not a payout."
)

LIST="$SESSION/segments.txt"
: > "$LIST"
for i in 0 1 2 3 4;do
 n=$((i+1))
 printf -v number "%02d" "$n"
 image="$OUT/screenshots/recorded-case-$number.png"
 "$CHROME" --headless=new --disable-gpu --disable-extensions \
   --no-first-run --no-default-browser-check --hide-scrollbars \
   --window-size=1600,1150 --virtual-time-budget=2500 \
   --user-data-dir="$SESSION/chrome-$number" \
   --screenshot="$image" "$BASE/hackathon-demo.html?case=${IDS[$i]}#details" \
   > "$SESSION/chrome-$number.log" 2>&1 || {
      echo "Headless Chrome failed on case $n" >&2; exit 2;
    }
 [[ -s "$image" ]] || { echo "Screenshot missing for case $n" >&2;exit 2; }
 voice="$SESSION/voice-$number.aiff"
 say -v Samantha -r 165 -o "$voice" "${SAYINGS[$i]}"
 [[ -s "$voice" ]] || { echo "Narration unavailable for case $n" >&2;exit 2; }
 segment="$SESSION/segment-$number.mp4"
 ffmpeg -hide_banner -loglevel error -y -loop 1 -framerate 25 -i "$image" \
   -i "$voice" -vf "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0xF6F8F7,format=yuv420p" \
   -c:v libx264 -preset veryfast -crf 24 -pix_fmt yuv420p \
   -c:a aac -b:a 112k -shortest "$segment"
 printf "file '%s'\n" "$segment" >> "$LIST"
 echo "REAL_BROWSER_SYNTHETIC_CASE_${n}_CAPTURED"
done
# A sixth panel shows the new connected historical-SIE-to-local-policy
# workflow, explicitly distinguishing recorded hosted OCR from fresh local
# rule execution. It has no network inference or SIE budget impact.
image="$OUT/screenshots/live-fictional-policy.png"
"$CHROME" --headless=new --disable-gpu --disable-extensions \
  --no-first-run --no-default-browser-check --hide-scrollbars \
  --window-size=1600,1150 --virtual-time-budget=3200 \
  --user-data-dir="$SESSION/chrome-fictional-policy" \
  --screenshot="$image" "$BASE/hackathon-demo.html?bridge=complete#sie-policy-bridge" \
  > "$SESSION/chrome-fictional-policy.log" 2>&1
test -s "$image"
voice="$SESSION/voice-fictional-policy.aiff"
say -v Samantha -r 160 -o "$voice" "Finally, a connected end-to-end example. This screenshot shows genuine S I E O C R text from an earlier hosted synthetic image, newly parsed into six typed invoice rows with no retyping. The current local fictional policy engine matches source-linked clauses, applies six caps, a one thousand rupee deductible and ten percent copay to give a nineteen thousand seven hundred ten rupee illustration. It has a human approval lock for local JSON export. The old O C R is recorded, not new inference; actual insurer payable remains unknown. If an abbreviation, policy version or prior settlement is uncertain, the agent holds."
segment="$SESSION/segment-fictional-policy.mp4"
ffmpeg -hide_banner -loglevel error -y -loop 1 -framerate 25 -i "$image" \
  -i "$voice" -vf "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0xF6F8F7,format=yuv420p" \
  -c:v libx264 -preset veryfast -crf 24 -pix_fmt yuv420p \
  -c:a aac -b:a 112k -shortest "$segment"
printf "file '%s'\n" "$segment" >> "$LIST"
echo "LIVE_LOCAL_FICTIONAL_POLICY_BROWSER_CAPTURED"
video="$OUT/claimsathi-five-case-synthetic-walkthrough.mp4"
ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "$LIST" -c copy "$video"
test -s "$video"
ffprobe -v error -show_entries format=duration,size \
  -of default=noprint_wrappers=1 "$video"
echo "HACKATHON_SYNTHETIC_SNAPSHOT_VIDEO_PASS"
echo "VIDEO=$video"
echo "PAID_SIE_CALLS=0"
echo "REAL_MEDICAL_RECORDS_SENT=false"
echo "VIDEO_KIND=Real-browser screenshot narration: 5 historical hosted SIE cases plus fresh LOCAL rules computed from historical SIE OCR; NOT new paid hosted SIE inference"
