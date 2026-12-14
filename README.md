# Frost

[![CI](https://github.com/karan4/FrostJS/actions/workflows/ci.yml/badge.svg)](https://github.com/karan4/FrostJS/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@karan4/frostjs.svg)](https://www.npmjs.com/package/@karan4/frostjs)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Loading masks that never get stuck and never double up.**

Frost puts a frosted-glass loading overlay on any element or the whole page and
ties it to the work it is waiting for. One mask per element stays up until the
last operation finishes, even if requests complete out of order, fail, or get
canceled. It has no dependencies and works with plain JavaScript, React, Vue,
and Angular.

![Two requests share one mask until both finish](docs/demo.gif)

[Try the live demo](https://karan4.github.io/FrostJS/)

```ts
import { mask } from '@karan4/frostjs';

mask('#results', fetch('/api/search')); // removed on success, error, or abort
```

It is useful when independent operations share a loading region and a global
progress indicator or a single `isLoading` boolean isn't enough.

| Alternative | When it fits |
| --- | --- |
| Pace.js | A page-level progress indicator that automatically tracks activity. |
| NProgress | An explicitly controlled, top-of-page progress bar. |
| jQuery BlockUI | Blocking a page or element in a jQuery application. |
| ng-block-ui | Application or element overlays in Angular. |
| vue-loading-overlay | Declarative loading overlays in Vue. |
| Frost | Per-target concurrency and opt-in request tracking across frameworks. |

## Getting started

```sh
npm install @karan4/frostjs
```

```ts
import { mask, show } from '@karan4/frostjs';

// Returns the same promise; its success, error, and cancellation still belong to you.
const response = await mask('#results', fetch('/api/search'), {
  text: 'Searching…',
  delay: 150,
  minDuration: 250,
});

// Manual usage, including non-network work:
const release = show(document.querySelector<HTMLElement>('#editor') ?? undefined);
try {
  await saveDraft();
} finally {
  release();
}
```

Use a container that can host an overlay (not a void element such as an
`<input>`). Frost sets `aria-busy`, makes child content inert, and adds an
overlay to catch pointer input. A section with static positioning gets temporary
relative positioning; Frost restores the styles, attributes, and keyboard focus
it changed. The overlay follows the target's rounded corners, stays on the
visible area of a scrolled container, and gives an empty target enough height
to show the indicator. Mask a table or its wrapper rather than a `<tbody>` or
`<tr>`. Targets inside an open shadow root work when you pass the element (not
a selector).

For full-page masks, pass `'body'` or `document`. An unresolved selector, empty
framework ref, `null`, or `undefined` is a no-op, so a lookup that finds nothing
never blocks the whole page.

## Opt-in request adapters

No network APIs are modified on import. Install only the adapters your app
needs. Install each once at app startup and call its uninstall function during
teardown. Passing `frost` metadata opts in; it is never sent to the server.

### Fetch and XHR

```ts
import { installFetch, installXHR } from '@karan4/frostjs';

const uninstallFetch = installFetch();
const uninstallXHR = installXHR();

await fetch('/api/search', {
  frost: { target: '#results', theme: 'dots', text: 'Searching…' },
});

const xhr = new XMLHttpRequest();
xhr.open('GET', '/api/search');
xhr.frost = 'xpath://section[@id="results"]';
xhr.send();
```

Fetch tracks the fetch promise, which resolves once the response is available,
not after a streamed body has been consumed. Use `mask(target, work())` instead
if you also need to cover body parsing or downstream processing.

Use `installXHR()` for clients that actually use XMLHttpRequest. It wraps
`XMLHttpRequest.prototype.send`, not the constructor. Fetch is a separate browser
API and does not go through XHR. Axios and Angular can use either transport,
depending on configuration; their own adapters avoid patching browser globals.

### Axios

Pass the public `axios.getAdapter` resolver (Axios 1.x with `getAdapter`). The
request interceptor wraps only opted-in adapters and releases even if an error
doesn't have an Axios request config attached.

```ts
import axios from 'axios';
import { installAxios, type RequestMask } from '@karan4/frostjs';

declare module 'axios' {
  interface AxiosRequestConfig {
    frost?: RequestMask;
  }
}

const api = axios.create();
const uninstallAxios = installAxios(api, axios.getAdapter);
await api.get('/api/search', { frost: '#results' });
```

### Angular

`HttpContext` is local request metadata: it doesn't travel as a header or a
query parameter. Register either interceptor, not both.

```ts
import { HttpContext, provideHttpClient, withInterceptors } from '@angular/common/http';
import { FROST, frostInterceptor } from '@karan4/frostjs/angular';

// In application providers:
provideHttpClient(withInterceptors([frostInterceptor]));

// In a component or service (results can be an ElementRef<HTMLElement>):
this.http.get('/api/search', {
  context: new HttpContext().set(FROST, { target: this.results, theme: 'bar' }),
}).subscribe({ next: renderResults, error: reportError });
```

In a module-based app, use the same `provideHttpClient(withInterceptors([frostInterceptor]))`
call in the module's `providers`.

### React

```tsx
import { useRef } from 'react';
import { Frost, useFrost } from '@karan4/frostjs/react';

const options = { theme: 'dots', text: 'Loading…' } as const;

function Results({ loading }: { loading: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useFrost(ref, loading, options);
  return <section ref={ref}>Search results</section>;
}

// Or render a wrapper div:
// <Frost loading={loading} options={options}>Search results</Frost>
```

Options are read when loading starts, so an inline options object is fine.

### Vue

Use `vFrost` as a local directive in `<script setup>`, or register it
globally with `app.directive('frost', vFrost)`.

```vue
<script setup>
import { ref } from 'vue'
import { vFrost } from '@karan4/frostjs/vue'

const loading = ref(false)
</script>

<template>
  <section v-frost="{ loading, theme: 'pulse' }">Search results</section>
</template>
```

## API

| Function | What it does |
| --- | --- |
| `show(target, options?)` | Acquires one mask reference; returns an idempotent release callback. |
| `hide(target)` | Releases the oldest active reference. Prefer the callback when pairing with a specific operation. |
| `clear(target)` | Force-clears every reference and timer immediately. Old release callbacks cannot affect a new mask. |
| `mask(target, promise, options?)` | Acquires a mask until the promise settles and returns that same promise. |
| `resolveTarget(target)` | Resolves independently of showing a mask. |
| `configure(options)` | Merges defaults for subsequent calls; pass an option as `undefined` to reset it. |

Targets may be an `HTMLElement`, a CSS selector, an XPath prefixed with
`xpath:`, or a ref exposing `.nativeElement` (Angular), `.current` (React),
`.value` or `.$el` (Vue). For manual control with a dynamic selector or ref,
use the release callback returned by `show`; it remains tied to the original
element even if the selector or ref changes.

Options are optional. The first acquisition determines the overlay's
appearance and display timing for its whole lifetime; `timeout` is per
acquisition.

| Option | Meaning |
| --- | --- |
| `glass` | Frosted glass surface: `frost` (default), `aurora`, `fluted`, `crystal`, `mist`, or `smoked`. |
| `theme` | `material-circular` (default), `material-linear`, `skeleton`, `spinner`, `dots`, `bar`, or `pulse`. |
| `text`, `label` | Visible text and accessible label. If unset the accessible label is “Loading”. |
| `size` | `small`, `medium` (default), or `large`. |
| `minHeight` | Temporary minimum height for section targets, as pixels (number) or a CSS value. |
| `delay` | Milliseconds to wait before showing. Work that finishes sooner won't flash a mask. |
| `minDuration` | Minimum milliseconds the mask remains visible once shown. |
| `timeout` | Safety timeout in milliseconds for this reference. Does not cancel the operation. |
| `scrollIntoView` | Scrolls a section into view when it does not intersect the visible viewport or its scroll container. |
| `className` | Extra CSS classes for the wrapper. |
| `render` | Function returning a DOM element or trusted HTML string to replace built-in contents. |
| `injectStyles` | Set to `false` to supply your own CSS. Configure this before showing the first mask. |
| `nonce` | CSP nonce for the injected stylesheet. Set it before the first mask appears. |

The `glass` option chooses the frosted-glass surface independently of the
indicator (`theme`): crisp frosted glass (`frost`), drifting iridescent glow
(`aurora`), architectural reeded ribs (`fluted`), ice-prism glint (`crystal`),
deep diffused blur (`mist`), or dark obsidian glass (`smoked`).

The Material circular indicator uses a growing and shrinking arc. The Material
linear indicator runs along the top edge, and the skeleton shows three
shimmering placeholder lines.

Styles are injected on first display by default and respect reduced-motion
preferences. Colours follow the page's own `color-scheme`, so a light page stays
light on a device set to dark mode (`smoked` stays dark on purpose). To avoid
inline style injection, import or serve `@karan4/frostjs/style.css` and call
`configure({ injectStyles: false })`. Override `--frost-color` (or
`--frost-smoked-color`), `--frost-backdrop`, `--frost-blur`, or
`--frost-z-index` on the target or a parent. Browsers without backdrop filters
get a solid backdrop.

```ts
const release = show('#results', {
  label: 'Preparing the report',
  className: 'report-mask',
  render: (target) => {
    const message = target.ownerDocument.createElement('strong');
    message.textContent = 'Preparing the report…';
    return message;
  },
});
```

Prefer returning a DOM element and setting `textContent` for dynamic text.
Never use untrusted data as renderer HTML.

## Security

- **Opt in to interception.** Importing the library does not change browser APIs.
  Use `mask(target, promise)` or a client-specific interceptor if you don't
  want a global patch. Frost is UI, not a network security control.
- **Metadata stays local.** Fetch strips `frost` and its legacy alias from the
  options passed downstream; Axios removes both from its config. XHR keeps it as a property of
  the request object, and Angular uses `HttpContext`. No metadata is added to
  the URL, headers, or body, so it does not trigger a CORS preflight. The
  adapters do not read or rewrite request or response bodies. The core has no
  runtime dependencies.
- **Global wrappers still share the page.** Fetch and XHR call the implementation
  installed when their adapter was enabled, including existing wrappers.
  Uninstall restores the prior implementation if Frost is still outermost;
  otherwise it disables its own wrapper without overwriting a newer patch.
  Installation order matters, and code that saved the original function can
  bypass the wrapper. Install each adapter once.
- **Content Security Policy.** Before the first mask, use
  `configure({ nonce: pageStyleNonce })` with the server-generated nonce
  permitted by the page's CSP. It is applied to the injected `<style>` element
  before insertion; styles are injected only once per document. Alternatively,
  import `@karan4/frostjs/style.css` from a CSP-allowed source and use
  `configure({ injectStyles: false })`.
- **Renderer trust.** Built-in text and accessible labels are treated as plain
  strings. HTML from custom renderers is inserted as-is, not sanitized. Never
  pass user input or network content as renderer HTML. For dynamic text or under
  Trusted Types enforcement, return a DOM element and use `textContent`.

## Demo and development

```sh
npm ci
npm run lint
npm test
npm run build
npm run demo
```

Open `/demo/` at the local URL Vite prints. The demo uses a deterministic
simulated transport, so success, failure, and concurrent completion don't
depend on a public API.

## Roadmap

Frost stays small: one job, no runtime dependencies. Planned, in order:

1. **Releases from CI** with npm provenance.
2. **`onShow` / `onHide` hooks** for analytics and logging.
3. **Determinate progress** when the caller can measure it.
4. **Svelte action and Solid directive**, each a few lines over `show()`.
5. **1.0** once the API has been stable through real use.

Out of scope: error UI, retries, response parsing, a global "any request"
progress bar, and state-library integrations. These belong to the application
or to tools such as NProgress.
