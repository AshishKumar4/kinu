import ExpoModulesCore
import QuickLook
import UIKit

public final class KinuNativeModule: Module {
  private var dictation: AnyObject?
  private var shown: ShownFile?

  public func definition() -> ModuleDefinition {
    Name("KinuNative")

    Events("heard", "dictation")

    /// Whether this iPhone can write down what is said by itself.
    Constant("canDictate") { () -> Bool in
      if #available(iOS 27.0, *) { true } else { false }
    }

    AsyncFunction("startDictation") { @MainActor [self] (names: [String]) async in
      guard #available(iOS 27.0, *) else { return }
      let dictation = (self.dictation as? Dictation) ?? Dictation()
      self.dictation = dictation
      dictation.heard = { [weak self] text in self?.sendEvent("heard", ["text": text]) }
      dictation.changed = { [weak self] phase, problem in self?.sendEvent("dictation", ["phase": phase.rawValue, "problem": problem as Any]) }
      dictation.start(names: names)
    }

    AsyncFunction("stopDictation") { @MainActor in
      guard #available(iOS 27.0, *), let dictation = self.dictation as? Dictation else { return }
      await dictation.stop()
    }

    /// Opens a file on the phone in the system's own viewer: pictures, PDF, documents, sheets, sound, film.
    AsyncFunction("lookAt") { @MainActor [self] (file: URL, title: String) async throws in
      guard let top = self.appContext?.utilities?.currentViewController() else { throw Exception(name: "NoScreen", description: "There is no screen to show this on.") }
      let shown = ShownFile(file: file, title: title)
      let viewer = QLPreviewController()
      self.shown = shown
      viewer.dataSource = shown
      top.present(viewer, animated: true)
    }
  }
}

private final class ShownFile: NSObject, QLPreviewControllerDataSource, QLPreviewItem {
  let previewItemURL: URL?
  let previewItemTitle: String?

  init(file: URL, title: String) { (previewItemURL, previewItemTitle) = (file, title) }

  func numberOfPreviewItems(in _: QLPreviewController) -> Int { 1 }
  func previewController(_: QLPreviewController, previewItemAt _: Int) -> any QLPreviewItem { self }
}
