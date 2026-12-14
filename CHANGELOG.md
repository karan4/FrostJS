# Changelog

## 0.2.0

- Lightened the default overlay tint and reduced its blur to 5 px. A compact, contrasting status badge keeps the indicator and text readable; the linear indicator stays at the top edge.
- Scroll-to-mask now eases into position in about 350 ms across nested scroll containers and the window, or scrolls immediately when reduced motion is preferred.
- Added a before/after mask switch to the demo.

## 0.1.0

First release.

- `show`, `hide`, `clear`, `mask` and `configure`, with per-element reference counting.
- Seven themes, custom renderers, delay, minimum duration, timeout and scroll into view.
- Opt-in adapters for fetch, XHR, Axios and Angular `HttpClient`; React hook and component; Vue directive.
