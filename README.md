# QB Sense for iPhone

The iPhone app of [QB Sense](https://qbsense.com). Its pages are inside the app (folder `www`, made by a script, not edited here), so it
opens and runs without internet. `QBSense/` is the iPhone side: it shows the pages, turns the phone for a drill, and answers what
the pages ask of the phone (buying with Apple, reminders, sharing, the age range from the Apple Account).

The Xcode project is made from `project.yml` with [XcodeGen](https://github.com/yonaskolb/XcodeGen): `xcodegen generate`.
Every push builds the app on GitHub and puts pictures of it on the branch `build-result`.
