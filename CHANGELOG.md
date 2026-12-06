# v6.0.6, UNRELEASED

- Errors that can't be structured cloned are now sent to the other side as a plain Error with the same message and stack.

# v6.0.5, 2026-11-21

- In a Shared Worker, `promiseWorker.postMessage(message, hostID)` now rejects if that host closes before responding, or if no host with that ID is connected. The error has `name` set to `"HostClosedError"`. Previously the promise would never settle. Broadcast messages (no hostID) are unchanged.

# v6.0.4, 2026-10-19

- Work around Safari restarting workers in some situations (possibly when suspending/restoring a tab) by emitting a "close" event when a host recieves a duplicate hostID rather than throwing an error.

# v6.0.3, 2026-10-19

- Work around WebKit bug where Error.isError returns false for DOMExceptions.

- Requests that fail with a non-Error value now reject with an Error.

# v6.0.2, 2026-09-25

The "error" event on the host `promiseWorker` now includes unhandled promise rejections.

# v6.0.1, 2026-09-17

When the Web Locks API is not available (insecure contexts) simply do not listen for tab/worker closes rather than erroring.

# v6.0.0, 2026-09-13

## Open tab detection

There's no perfect way to know which tabs are open in a SharedWorker because the API doesn't have any event for when a tab closes. Previously promise-worker-bi was using the "beforeunload" event to detect a closing tab, but that has some false negatives, and also was conflucing with apps that used "beforeunload" for their own purposes.

Instead, it now uses the Web Locks API similar to [this](https://github.com/whatwg/html/issues/1766#issuecomment-633197720) which avoids the problems of "beforeunload"... but possibly brings along new problems, we will see!

## Events

`promiseWorker` is an EventTarget and you can use the normal EventTarget APIs `addEventListener` and `removeEventListener` for these events on `PWBHost`:

### close

This is a new feature in v6.0.0. It uses the Web Locks API to detect when the worker has closed, since there is no real built-in API for this.

```
promiseWorker.addEventListener("close", () => {
  console.log("Something bad happened, worker no longer exists. Reloading...");
  window.location.reload();
});
```

### error

This is a breaking change in v6.0.0.

In the old version:

```
promiseWorker.registerError((error) => {
  console.log(error);
});
```

In the new version:

```
promiseWorker.addEventListener("error", ({ error }) => {
  console.log(error);
});
```

# v5.0.2, 2026-03-11

Don't include tests with npm package, which significantly reduces its size.

# v5.0.1, 2025-05-02

Fix export

# v5.0.0, 2025-05-02

Modernize codebase, require Node.js 20+, drop CommonJS build.

# v4.1.1, 2023-03-15

Fixed the ESM build.

# v4.1.0, 2022-10-09

Added support for transferable objects in messages and responses from both the host and worker. Example:

```
const buffer = new ArrayBuffer(1);
promiseWorker.postMessage(buffer, undefined, [buffer]);

promiseWorker.register(async (buffer) => {
  const processed = await processBuffer(buffer);

  return {
    message: processed,
    _PWB_TRANSFER: [processed.someTransferableProprty],
  };
});
```

# v4.0.3, 2022-01-30

Just a fix to the TypeScript types - the second argument to `PWBWorker.postMessage` is optional. See #5 from @Jazcash

# v4.0.2, 2020-05-14

Upgrade dependencies, fix for TypeScript 3.9 while breaking for any older versions of TypeScript.

# v4.0.1, 2020-01-13

Switched from Flow to TypeScript, cause momentum. Sadly TypeScript sucks at supporting shared workers, so the typings are a bit worse, but promise-worker-bi works the same.

# v4.0.0, 2019-11-06

Split the old PromiseWorker class into two separate classes PWBHost and PWBWorker, so they can be included separately in main and worker bundles, leading to smaller bundle sizes if you use tree shaking and dead code elimination. Savings seems to just be a couple kb of minified JS per bundle, but every byte counts!

# v3.0.2, 2018-07-06

This should obviously print "true":

```js
blob = new Blob(["self.onmessage = function() {};"], {
	type: "text/javascript",
});
worker = new Worker(window.URL.createObjectURL(blob));
console.log(worker instanceof Worker);
```

However in some rare cases, it will print "false" in Safari. This caused bugs in prior versions of promise-worker-bi, but this release includes a workaround.

# v3.0.1, 2018-06-13

Restore `console.error` logging for errors in the worker, because otherwise it can be difficult to debug live since the errors sent back to the window by promise-worker-bi do not have source maps applied.

# v3.0.0, 2018-04-14

v3.0.0 brings better and more consistent error handling!

All errors from workers include the `stack` property, and any others (Firefox has some extra non-standard properties). Since normally stack traces are not sent from the worker to the main thread, instead we capture the stack trace in the worker and manually send it to the main thread.

Additionally, the callback passed to `PromiseWorker.registerError` will now recieve Error objects directly, rather than ErrorEvent objects or weird non-standard things that are kind of like ErrorEvent objects. This is a breaking change to the API, necessitating the new major version.

# v2.2.1, 2017-12-02

Fix race condition where hostID was previously sometimes undefined.

# v2.2.0, 2017-03-28

Cross-browser consistency in error reporting from Shared Workers through PromiseWorker.registerError.

# v2.1.1, 2017-03-25

When using a Shared Worker, if the user closes a tab, we don't need to keep track of that hostID and MessagePort anymore.

# v2.1.0, 2017-03-24

Added support for Shared Workers.

# v2.0.2, 2017-03-14

Fix error reporting in Safari.

# v2.0.1, 2017-03-04

Fix error reporting.

# v2.0.0, 2017-03-02

First release of promise-worker-bi, forked from [promise-worker](https://github.com/nolanlawson/promise-worker) but adding support for sending messages from the worker to the host, rather than just from the host to the worker.
