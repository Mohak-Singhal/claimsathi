// macOS-native Vision OCR. Run locally only, on explicitly authorized
// screenshots; it never uses network services or writes recognized text.
// The caller consumes stdout in process memory and must not log PHI.
import Foundation
import Vision
import CoreGraphics

struct Fragment {
    let string: String
    let centerY: CGFloat
    let leftX: CGFloat
    let height: CGFloat
}

func main() throws {
    guard CommandLine.arguments.count == 2 else {
        throw NSError(domain: "LocalVisionOCR", code: 1)
    }
    let source = URL(fileURLWithPath: CommandLine.arguments[1])
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.minimumTextHeight = 0.004
    request.recognitionLanguages = ["en-US"]
    let handler = VNImageRequestHandler(url: source, options: [:])
    try handler.perform([request])
    let fragments: [Fragment] = (request.results ?? []).compactMap { result in
        guard let candidate = result.topCandidates(1).first else { return nil }
        let box = result.boundingBox
        return Fragment(string: candidate.string,
                        centerY: box.midY,
                        leftX: box.minX,
                        height: box.height)
    }
    // Vision text fragments may be individual cells. Position-based row
    // ordering preserves left-to-right hospital billing table columns. This
    // is a review-only OCR rendering; its row membership is not verified.
    var rows: [[Fragment]] = []
    let sorted = fragments.sorted {
        if abs($0.centerY - $1.centerY) < 0.001 {
            return $0.leftX < $1.leftX
        }
        return $0.centerY > $1.centerY
    }
    for fragment in sorted {
        let delta = max(0.005, min(0.011, fragment.height * 0.40))
        if let last = rows.indices.last,
           let base = rows[last].first,
           abs(base.centerY - fragment.centerY) <= delta {
            rows[last].append(fragment)
        } else {
            rows.append([fragment])
        }
    }
    for row in rows {
        let result = row.sorted { $0.leftX < $1.leftX }
            .map { $0.string }
            .joined(separator: "  ")
        FileHandle.standardOutput.write(Data((result + "\n").utf8))
    }
}
do {
    try main()
} catch {
    FileHandle.standardError.write(Data("LOCAL_VISION_OCR_FAILED\n".utf8))
    exit(1)
}
