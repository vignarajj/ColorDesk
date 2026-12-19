cask "colordesk-manager" do
  version "0.2.5"
  sha256 "95d82d58e7ab170f295c68fd461a1691f9d217baec229a0d7b02a2dfa3b470a2"

  url "https://github.com/vignarajj/ColorDesk/releases/download/v#{version}/ColorDesk.Manager_#{version}_universal.dmg"
  name "ColorDesk Manager"
  desc "Menu bar color picker, gradient builder, and AI palette studio"
  homepage "https://github.com/vignarajj/ColorDesk"

  depends_on macos: :ventura

  app "ColorDesk Manager.app"

  # Everything the app writes: its database and backups, its web view data and caches, and its log.
  zap trash: [
    "~/Library/Application Support/com.vignarajj.colordeskmanager",
    "~/Library/Caches/com.vignarajj.colordeskmanager",
    "~/Library/Logs/com.vignarajj.colordeskmanager",
    "~/Library/WebKit/com.vignarajj.colordeskmanager",
  ]

  caveats <<~EOS
    ColorDesk Manager is not signed or notarized by Apple. macOS may block first launch.
    Only if you trust this download, review it in System Settings > Privacy & Security.
    See https://support.apple.com/en-us/102445 for Apple's instructions.

    The app lives in the menu bar. Right-click its icon to quit it.

    `brew uninstall --zap` also deletes your saved swatches and settings.
  EOS
end
