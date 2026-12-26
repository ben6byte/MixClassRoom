// Optional local recognizers. Never ask the OS to install speech assets.
import Foundation
import Vision
import PDFKit
import CoreMedia
#if canImport(Speech)
import Speech
import AVFoundation
#endif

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
