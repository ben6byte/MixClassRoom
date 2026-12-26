// Only the loopback model service uses this helper. Account identifiers are opaque and
// scoped to the installation and API address. No secrets in argv, files or diagnostics.
import Foundation
import Security

struct Request: Decodable {
    let op: String
    let account: String
    let value: String?
}

func run(_ request: Request) -> Int32 {
    guard request.account.range(of: "^[a-f0-9]{64}$", options: .regularExpression) != nil else { return 1 }
    let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "MixClassRoom.local.model.v1",
        kSecAttrAccount as String: request.account,
        kSecAttrSynchronizable as String: false
    ]
    var query = item
    switch request.op {
    case "put":
        guard let value = request.value, !value.isEmpty, value.utf8.count <= 2048 else { return 1 }
        let data = Data(value.utf8)
        query[kSecValueData as String] = data
        query[kSecAttrLabel as String] = "弥帧上课 · 模型 API"
        let status = SecItemAdd(query as CFDictionary, nil)
        if status == errSecDuplicateItem {
            return SecItemUpdate(item as CFDictionary, [kSecValueData as String: data] as CFDictionary) == errSecSuccess ? 0 : 1
        }
        return status == errSecSuccess ? 0 : 1
    case "get":
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data, !data.isEmpty, data.count <= 2048 else { return 1 }
        FileHandle.standardOutput.write(data)
        return 0
    case "remove":
        let status = SecItemDelete(item as CFDictionary)
        return status == errSecSuccess || status == errSecItemNotFound ? 0 : 1
    default:
        return 1
    }
}

do {
    let input = FileHandle.standardInput.readDataToEndOfFile()
    guard input.count <= 4096 else { exit(1) }
    exit(run(try JSONDecoder().decode(Request.self, from: input)))
} catch {
    exit(1)
}
