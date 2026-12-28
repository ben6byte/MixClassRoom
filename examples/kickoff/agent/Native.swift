// Optional local recognizers. Never ask the OS to install speech assets.
import Foundation
import Vision
import PDFKit
import CoreMedia
import NaturalLanguage
#if canImport(Speech)
import Speech
import AVFoundation
#endif

// Only use an installed language model. Do not request or download any assets.
@available(macOS 14.0, *)
func model() -> NLContextualEmbedding? {
    guard let m = NLContextualEmbedding(language: .simplifiedChinese), m.hasAvailableAssets else { return nil }
    do { try m.load(); return m } catch { return nil }
}

func similarities(_ batch: [[String]]) throws -> [[Double]] {
    guard #available(macOS 14.0, *), batch.count == 2, let m = model() else { return [] }
    func vector(_ text: String) throws -> [Double] {
        let result = try m.embeddingResult(for: text, language: .simplifiedChinese)
        var v = Array(repeating: 0.0, count: m.dimension)
        result.enumerateTokenVectors(in: text.startIndex..<text.endIndex) { token, _ in
            for j in token.indices { v[j] += token[j] }
            return true
        }
        let norm = sqrt(v.reduce(0.0) { $0 + $1 * $1 })
        return norm > 0 ? v.map { $0 / norm } : []
    }
    let nodes = try batch[1].map(vector)
    return try batch[0].map { text in
        let query = try vector(text)
        return nodes.map { node in zip(query, node).reduce(0.0) { $0 + $1.0 * $1.1 } }
    }
}

struct Line: Encodable {
    let text: String
    var start: Double?
    var end: Double?
}
func emit<T: Encodable>(_ value: T) throws {
    FileHandle.standardOutput.write(try JSONEncoder().encode(value))
}

func readImage(_ name: String) throws -> String {
    let data = try Data(contentsOf: URL(fileURLWithPath: name))
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages = ["zh-Hans", "en-US"]
    request.usesLanguageCorrection = true
    try VNImageRequestHandler(data: data).perform([request])
    let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    return String(lines.joined(separator: "\n").prefix(12000))
}
#if compiler(>=6.2) && canImport(Speech)
@available(macOS 26.0, *)
func installed() async -> [Locale] {
    guard SpeechTranscriber.isAvailable else { return [] }
    return await SpeechTranscriber.installedLocales
}
@available(macOS 26.0, *)
func speech(_ file: String, _ lang: String) async throws -> [Line] {
    let locales = await installed()
    guard let locale = locales.first(where: { $0.identifier.replacingOccurrences(of: "_", with: "-").lowercased() == lang.lowercased() }) ??
            locales.first(where: { $0.identifier.hasPrefix(String(lang.prefix(2))) }) else { return [] }
    let transcriber = SpeechTranscriber(locale: locale, preset: .timeIndexedTranscriptionWithAlternatives)
    let analyzer = SpeechAnalyzer(modules: [transcriber])
    let src = try AVAudioFile(forReading: URL(fileURLWithPath: file))
    let reading = Task { () throws -> [Line] in
        var entries = [Line]()
        for try await result in transcriber.results {
            let raw=String(result.text.characters)
            let simplified = lang == "zh-CN" ? (raw.applyingTransform(StringTransform("Traditional-Simplified"), reverse: false) ?? raw) : raw
            entries.append(Line(text: simplified, start: result.range.start.seconds,
                                end: result.range.end.seconds))
        }
        return entries
    }
    try await analyzer.start(inputAudioFile: src, finishAfterFile: true)
    return try await reading.value
}
#endif
@main struct LocalEvidence {
    static func main() async {
        do {
            let a = CommandLine.arguments
            if a.count < 2 { exit(2) }
            switch a[1] {
            case "embedding":
                if #available(macOS 14.0, *) { try emit(model() != nil) }
                else { try emit(false) }
            case "match":
                guard a.count == 3 else { exit(2) }
                let input = try Data(contentsOf: URL(fileURLWithPath: a[2]))
                try emit(similarities(JSONDecoder().decode([[String]].self, from: input)))
            case "pdf":
                guard a.count == 3, let pdf = PDFDocument(url: URL(fileURLWithPath:a[2])), !pdf.isLocked else { exit(2) }
                try emit((0..<min(60, pdf.pageCount)).map { String((pdf.page(at: $0)?.string ?? "").prefix(3200)) })
            case "ocr":
                try emit(a.dropFirst(2).map { path in autoreleasepool { (try? readImage(path)) ?? "" } })
            case "languages":
                #if compiler(>=6.2) && canImport(Speech)
                if #available(macOS 26.0, *) {
                    try emit(await installed().map { $0.identifier })
                    return
                }
                #endif
                try emit([String]())
            case "speech":
                #if compiler(>=6.2) && canImport(Speech)
                if #available(macOS 26.0, *), a.count == 4 {
                    try emit(await speech(a[2], a[3]))
                    return
                }
                #endif
                try emit([Line]())
            default: exit(2)
            }
        } catch { exit(1) }
    }
}
