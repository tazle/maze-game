# 003 Mac and iOS app

Status: open

One SwiftUI multiplatform target with a WKWebView loading the bundled `dist/maze.html`.

- Web view must take keyboard focus at launch.
- Check gamepad input, sound and saved progress inside WKWebView.
- Needs Xcode access outside the current sandbox, and a signing team for iOS devices.
