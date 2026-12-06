import { assert, describe, it } from "vitest";
import { commands } from "vitest/browser";
import { isError } from "../src/errors.ts";
import { PWBHost } from "../src/PWBHost.ts";

describe("host -> worker", () => {
	it("sends a message back and forth", () => {
		const worker = new Worker(new URL("./fixtures/worker-pong.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("ping").then((res) => {
			assert.equal(res, "pong");
		});
	});

	it("echoes a message", () => {
		const worker = new Worker(new URL("./fixtures/worker-echo.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("ping").then((res) => {
			assert.equal(res, "ping");
		});
	});

	it("pongs a message with a promise", () => {
		const worker = new Worker(new URL("./fixtures/worker-pong-promise.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("ping").then((res) => {
			assert.equal(res, "pong");
		});
	});

	it("pongs a message with a promise, again", () => {
		const worker = new Worker(new URL("./fixtures/worker-pong-promise.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("ping").then((res) => {
			assert.equal(res, "pong");
		});
	});

	it("echoes a message multiple times", () => {
		const worker = new Worker(new URL("./fixtures/worker-echo.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		const words = [
			"foo",
			"bar",
			"baz",
			"quux",
			"toto",
			"bongo",
			"haha",
			"flim",
			"foob",
			"foobar",
			"bazzy",
			"fifi",
			"kiki",
		];

		return Promise.all(
			words.map((word) => {
				return promiseWorker.postMessage(word).then((res) => {
					assert.equal(res, word);
				});
			}),
		);
	});

	it("can have multiple PromiseWorkers", () => {
		const worker = new Worker(new URL("./fixtures/worker-echo.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker1 = new PWBHost(worker);
		const promiseWorker2 = new PWBHost(worker);

		return promiseWorker1
			.postMessage("foo")
			.then((res) => {
				assert.equal(res, "foo");
			})
			.then(() => {
				return promiseWorker2.postMessage("bar");
			})
			.then((res) => {
				assert.equal(res, "bar");
			});
	});

	it("can have multiple PromiseWorkers 2", () => {
		const worker = new Worker(new URL("./fixtures/worker-echo.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorkers = [
			new PWBHost(worker),
			new PWBHost(worker),
			new PWBHost(worker),
			new PWBHost(worker),
			new PWBHost(worker),
		];

		return Promise.all(
			promiseWorkers.map((promiseWorker, i) => {
				return promiseWorker
					.postMessage(`foo${i}`)
					.then((res) => {
						assert.equal(res, `foo${i}`);
					})
					.then(() => {
						return promiseWorker.postMessage(`bar${i}`);
					})
					.then((res) => {
						assert.equal(res, `bar${i}`);
					});
			}),
		);
	});

	it("handles synchronous errors", () => {
		const worker = new Worker(new URL("./fixtures/worker-error-sync.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("foo").then(
			() => {
				throw new Error("expected an error here");
			},
			(err) => {
				assert.equal(err.message, "busted!");

				// Either have the file name or error message in the stack. Chrome has both, Firefox has just the file name, Node has just the error message.
				assert(err.stack.includes("worker-error-sync") || err.stack.includes("busted!"));
			},
		);
	});

	it("handles asynchronous errors", () => {
		const worker = new Worker(new URL("./fixtures/worker-error-async.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("foo").then(
			() => {
				throw new Error("expected an error here");
			},
			(err) => {
				assert.equal(err.message, "oh noes");
				// Chrome puts it in the stack, but other browsers don't
				//assert(err.stack.includes("oh noes"));
			},
		);
	});

	it("handles DOMException errors", () => {
		const worker = new Worker(
			new URL("./fixtures/worker-error-dom-exception.ts", import.meta.url),
			{ type: "module" },
		);
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("foo").then(
			() => {
				throw new Error("expected an error here");
			},
			(err) => {
				assert.instanceOf(err, DOMException);
				assert.equal(err.name, "NotFoundError");
				assert.equal(err.message, "dom busted");
			},
		);
	});

	it("handles errors that can't be structured cloned", () => {
		const worker = new Worker(new URL("./fixtures/worker-error-uncloneable.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("foo").then(
			() => {
				throw new Error("expected an error here");
			},
			(err) => {
				assert.instanceOf(err, Error);
				assert.equal(err.message, "uncloneable busted");
			},
		);
	});

	it("handles non-Error errors", async () => {
		const worker = new Worker(new URL("./fixtures/worker-error-non-error.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		const expected = {
			string: "string busted",
			object: '{"code":"object busted"}',
			undefined: "undefined",
			sync: "sync string busted",
		};

		for (const [query, message] of Object.entries(expected)) {
			const err = await promiseWorker.postMessage(query).then(
				() => {
					throw new Error(`expected an error here for ${query}`);
				},
				(err) => err,
			);
			assert.instanceOf(err, Error);
			assert.equal(err.message, message);
		}
	});

	it("handles unregistered callbacks", () => {
		const worker = new Worker(new URL("./fixtures/worker-empty.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("ping").then(
			() => {
				throw new Error("expected an error here");
			},
			(err) => {
				assert(err);
			},
		);
	});

	it("rejects when no handler is registered", () => {
		const worker = new Worker(new URL("./fixtures/worker-no-handler.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker.postMessage("ping").then(
			() => {
				throw new Error("expected an error here");
			},
			(err) => {
				assert.equal(err.message, "No handler registered to receive this message");
			},
		);
	});

	it("allows custom additional behavior", () => {
		const worker = new Worker(new URL("./fixtures/worker-echo-custom.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);
		return Promise.all([
			promiseWorker.postMessage("ping"),
			new Promise((resolve, reject) => {
				function cleanup() {
					worker.removeEventListener("message", onMessage);
					worker.removeEventListener("error", onError);
				}
				function onMessage(e: MessageEvent) {
					if (Array.isArray(e.data)) {
						return;
					}
					cleanup();
					resolve(e.data);
				}
				function onError(e: unknown) {
					cleanup();
					reject(e);
				}
				worker.addEventListener("error", onError);
				worker.addEventListener("message", onMessage);
				worker.postMessage({ hello: "world" });
			}).then((data: any) => {
				assert.equal(data.hello, "world");
			}),
		]);
	});

	it("allows custom additional behavior 2", () => {
		const worker = new Worker(new URL("./fixtures/worker-echo-custom-2.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);
		return Promise.all([
			promiseWorker.postMessage("ping"),
			new Promise((resolve, reject) => {
				function cleanup() {
					worker.removeEventListener("message", onMessage);
					worker.removeEventListener("error", onError);
				}
				function onMessage(e: MessageEvent) {
					if (e.data !== "[2]") {
						return;
					}
					cleanup();
					resolve(e.data);
				}
				function onError(e: unknown) {
					cleanup();
					reject(e);
				}
				worker.addEventListener("error", onError);
				worker.addEventListener("message", onMessage);
				worker.postMessage("[2]");
			}).then((data) => {
				assert.equal(data, "[2]");
			}),
		]);
	});

	it("makes hostID immediately available", () => {
		const worker = new Worker(new URL("./fixtures/worker-hostid.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		return promiseWorker
			.postMessage("ping")
			.then((res) => {
				assert.equal(res, 0);
			})
			.then(() => {
				return new Promise<void>((resolve, reject) => {
					setTimeout(() => {
						return promiseWorker
							.postMessage("ping")
							.then((res) => {
								assert.equal(res, 0);
								resolve();
							})
							.catch(reject);
					}, 500);
				});
			});
	});
});

describe("worker -> host", () => {
	it("sends a message from worker to host", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-ping.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker = new PWBHost(worker);

			let i = 0;
			promiseWorker.register((msg) => {
				if (i === 0) {
					assert.equal(msg, "ping");
				} else if (i === 1) {
					assert.equal(msg, "pong");
					resolve();
				} else {
					throw new Error("Extra message");
				}

				i += 1;
				return "pong";
			});
		});
	});

	it("echoes a message", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-echo.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker = new PWBHost(worker);

			let i = 0;
			promiseWorker.register((msg) => {
				if (i === 0) {
					assert.equal(msg, "ping");
				} else if (i === 1) {
					assert.equal(msg, "ping");
					resolve();
				} else {
					throw new Error("Extra message");
				}

				i += 1;
				return msg;
			});
		});
	});

	it("pongs a message with a promise", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-ping.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker = new PWBHost(worker);

			let i = 0;
			promiseWorker.register((msg) => {
				if (i === 0) {
					assert.equal(msg, "ping");
				} else if (i === 1) {
					assert.equal(msg, "pong");
					resolve();
				} else {
					throw new Error("Extra message");
				}

				i += 1;
				return Promise.resolve("pong");
			});
		});
	});

	it("pongs a message with a promise, again", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-ping.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker = new PWBHost(worker);

			let i = 0;
			promiseWorker.register((msg) => {
				if (i === 0) {
					assert.equal(msg, "ping");
				} else if (i === 1) {
					assert.equal(msg, "pong");
					resolve();
				} else {
					throw new Error("Extra message");
				}

				i += 1;
				return Promise.resolve("pong");
			});
		});
	});

	it("echoes a message multiple times", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(
				new URL("./fixtures/worker-host-echo-multiple.ts", import.meta.url),
				{
					type: "module",
				},
			);
			const promiseWorker = new PWBHost(worker);

			const words = [
				"foo",
				"bar",
				"baz",
				"quux",
				"toto",
				"bongo",
				"haha",
				"flim",
				"foob",
				"foobar",
				"bazzy",
				"fifi",
				"kiki",
			];

			let i = 0;
			promiseWorker.register((msg) => {
				assert.equal(msg, words[i % words.length]);
				i += 1;

				if (i === words.length * 2) {
					resolve();
				}

				return msg;
			});
		});
	});

	it("can have multiple PromiseWorkers", () => {
		new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-echo.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker1 = new PWBHost(worker);
			const promiseWorker2 = new PWBHost(worker);

			let i = 0;
			let j = 0;

			promiseWorker1.register((msg) => {
				if (i === 0) {
					assert.equal(msg, "ping");
				} else if (i === 1) {
					assert.equal(msg, "ping");
				} else {
					throw new Error("Extra message");
				}

				if (i === 1 && j === 1) {
					resolve();
				}

				i += 1;
				return msg;
			});

			promiseWorker2.register((msg) => {
				if (j === 0) {
					assert.equal(msg, "ping");
				} else if (j === 1) {
					assert.equal(msg, "ping");
				} else {
					throw new Error("Extra message");
				}

				if (i === 1 && j === 1) {
					resolve();
				}

				j += 1;
				return msg;
			});
		});
	});

	it("handles synchronous errors", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-error-sync.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker = new PWBHost(worker);

			let i = 0;
			promiseWorker.register((msg) => {
				if (i === 0) {
					i += 1;
					throw new Error("busted!");
				} else if (i === 1) {
					i += 1;
					assert.equal(msg, "done");
					resolve();
				} else {
					throw new Error("Extra message");
				}
			});
		});
	});

	it("handles asynchronous errors", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-error-async.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker = new PWBHost(worker);

			let i = 0;
			promiseWorker.register((msg) => {
				if (i === 0) {
					i += 1;
					return Promise.resolve().then(() => {
						throw new Error("oh noes");
					});
				}

				if (i === 1) {
					i += 1;
					assert.equal(msg, "done");
					resolve();
				} else {
					throw new Error("Extra message");
				}
			});
		});
	});

	it("handles errors outside of responses", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(
				new URL("./fixtures/worker-host-error-outside-response.ts", import.meta.url),
				{ type: "module" },
			);
			const promiseWorker = new PWBHost(worker);

			promiseWorker.addEventListener("error", ({ error }) => {
				assert(error.message.includes("error-outside-response"));
				assert(error.stack.includes("error-outside-response"));
				resolve();
			});
		});
	});

	it("handles unhandled rejections", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(
				new URL("./fixtures/worker-host-unhandled-rejection.ts", import.meta.url),
				{ type: "module" },
			);
			const promiseWorker = new PWBHost(worker);

			promiseWorker.addEventListener("error", ({ error }) => {
				assert.equal(error.message, "unhandled-rejection");
				resolve();
			});
		});
	});

	it("handles unhandled rejections of non-Error values", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(
				new URL("./fixtures/worker-host-unhandled-rejection-non-error.ts", import.meta.url),
				{ type: "module" },
			);
			const promiseWorker = new PWBHost(worker);

			promiseWorker.addEventListener("error", ({ error }) => {
				assert.instanceOf(error, Error);
				assert.include(error.message, "unhandled-rejection-non-error");
				resolve();
			});
		});
	});

	it("handles unhandled rejections of DOMException values", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(
				new URL("./fixtures/worker-host-unhandled-rejection-dom-exception.ts", import.meta.url),
				{ type: "module" },
			);
			const promiseWorker = new PWBHost(worker);

			promiseWorker.addEventListener("error", ({ error }) => {
				assert.instanceOf(error, DOMException);
				assert.equal(error.name, "NotFoundError");
				assert.equal(error.message, "unhandled-rejection-dom-exception");
				resolve();
			});
		});
	});

	it("handles unhandled rejections of values that can't be structured cloned", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(
				new URL("./fixtures/worker-host-unhandled-rejection-uncloneable.ts", import.meta.url),
				{ type: "module" },
			);
			const promiseWorker = new PWBHost(worker);

			promiseWorker.addEventListener("error", ({ error }) => {
				assert.instanceOf(error, Error);
				assert.equal(error.message, "unhandled-rejection-uncloneable");
				resolve();
			});
		});
	});

	// This test is a little dicey, relies on setTimeout timing across host and worker
	it("handles unregistered callbacks", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-empty.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker = new PWBHost(worker);

			promiseWorker.register("mistake!" as any);

			setTimeout(() => {
				promiseWorker.register((msg) => {
					assert.equal(msg, "done");
					resolve();
				});
			}, 50);
		});
	});

	it("rejects when no handler is registered", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-no-handler.ts", import.meta.url), {
				type: "module",
			});
			new PWBHost(worker);

			worker.addEventListener("message", (e) => {
				if (Array.isArray(e.data)) {
					return;
				}
				assert.equal(e.data.error, "No handler registered to receive this message");
				resolve();
			});
		});
	});

	it("allows custom additional behavior", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-host-echo-custom.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker = new PWBHost(worker);

			let i = 0;
			promiseWorker.register((msg) => {
				if (i === 0) {
					assert.equal(msg, "ping");
				} else if (i === 1) {
					assert.equal(msg, "done");
					resolve();
				} else {
					throw new Error("Extra message");
				}

				i += 1;
				return msg;
			});

			worker.addEventListener("message", (e) => {
				if (!Array.isArray(e.data)) {
					// custom message
					worker.postMessage(e.data);
				}
			});
		});
	});
});

describe("bidirectional communication", () => {
	it("echoes a message", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(
				new URL("./fixtures/worker-bidirectional-echo.ts", import.meta.url),
				{
					type: "module",
				},
			);
			const promiseWorker = new PWBHost(worker);

			let i = 0;
			promiseWorker.register((msg) => {
				if (i === 0) {
					assert.equal(msg, "ping");
				} else if (i === 1) {
					assert.equal(msg, "ping");

					promiseWorker.postMessage("pong").then((res) => {
						assert.equal(res, "pong");
						resolve();
					});
				} else {
					throw new Error("Extra message");
				}

				i += 1;
				return msg;
			});
		});
	});
});

// This is a shitty test, not sure how to simulate a real multi-tab test
describe("Shared Worker", () => {
	it("works", () => {
		return new Promise<void>((resolve) => {
			const worker = new SharedWorker(new URL("./fixtures/worker-shared.ts", import.meta.url), {
				type: "module",
			});

			const promiseWorker = new PWBHost(worker);

			let i = 0;
			const NUM_MESSAGES = 4; // 2 from broadcast, 1 from non-broadcast, and 2 from individual message responses
			function gotMessage() {
				i += 1;
				if (i === NUM_MESSAGES) {
					resolve();
				}
			}

			const expected = ["to all hosts", "to just one host"];
			promiseWorker.register((msg) => {
				const expectedMsg = expected.shift();
				assert.equal(msg, expectedMsg);
				gotMessage();
			});

			promiseWorker
				.postMessage("broadcast")
				.then((res) => {
					assert.equal(res, "broadcast");
					gotMessage();
				})
				.then(() => {
					return promiseWorker.postMessage("foo").then((res) => {
						assert.equal(res, "foo");
						gotMessage();
					});
				});
		});
	});

	it("handles errors outside of responses", () => {
		return new Promise<void>((resolve) => {
			const worker = new SharedWorker(
				new URL("./fixtures/worker-host-error-outside-response.ts", import.meta.url),
				{ type: "module" },
			);
			const promiseWorker = new PWBHost(worker);

			promiseWorker.addEventListener("error", ({ error }) => {
				assert.equal(error.name, "Error");
				assert.equal(error.message, "error-outside-response");
				assert(error.stack.includes("error-outside-response"));
				resolve();
			});
		});
	});

	it("handles unhandled rejections", () => {
		return new Promise<void>((resolve) => {
			const worker = new SharedWorker(
				new URL("./fixtures/worker-host-unhandled-rejection.ts", import.meta.url),
				{ type: "module" },
			);
			const promiseWorker = new PWBHost(worker);

			promiseWorker.addEventListener("error", ({ error }) => {
				assert.equal(error.message, "unhandled-rejection");
				assert.equal(error.name, "Error");
				resolve();
			});
		});
	});

	it("handles unhandled rejections of non-Error values", () => {
		return new Promise<void>((resolve) => {
			const worker = new SharedWorker(
				new URL("./fixtures/worker-host-unhandled-rejection-non-error.ts", import.meta.url),
				{ type: "module" },
			);
			const promiseWorker = new PWBHost(worker);

			promiseWorker.addEventListener("error", ({ error }) => {
				assert.instanceOf(error, Error);
				assert.include(error.message, "unhandled-rejection-non-error");
				resolve();
			});
		});
	});

	it("handles errors outside of responses with two tabs (only report to first tab)", async () => {
		const { error1, error2 } = await commands.testSharedWorkerErrorOutsideResponse();
		assert.equal(error2, undefined);
		assert.equal(error1?.name, "Error");
		assert.equal(error1?.message, "error-outside-response");
		assert(error1?.stack?.includes("error-outside-response"));
	});

	it("worker sees tab close", async () => {
		const { numHosts1, numHosts2, numHostsAfterClose } = await commands.testSharedWorkerTabClose();
		assert.equal(numHosts1, 1);
		assert.equal(numHosts2, 2);
		assert.equal(numHostsAfterClose, 1);
	});

	it("rejects pending queries to a host when that host closes", async () => {
		const { after, before } = await commands.testSharedWorkerHostCloseWithPendingQuery();
		assert.equal(before, "pending");
		assert.match(String(after), /^rejected: HostClosedError: Host \d+ closed before responding$/);
	});

	it("rejects queries to a host that is not connected", async () => {
		const worker = new SharedWorker(
			new URL("./fixtures/shared-worker-host-close.ts", import.meta.url),
			{ type: "module" },
		);
		const promiseWorker = new PWBHost(worker);

		const result = await promiseWorker.postMessage("queryUnknownHost");
		assert.equal(result, "rejected: HostClosedError: Host 999 closed before responding");
	});
});

describe("transferable", () => {
	it("from host to worker", async () => {
		const worker = new Worker(new URL("./fixtures/worker-transferable.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);

		const buffer = new ArrayBuffer(1);
		const response1 = (await promiseWorker.postMessage(buffer)) as any;
		assert.equal(buffer.byteLength, 1);
		assert.equal(response1.byteLength, 1);

		// byteLength goes to 0 when transfered https://developer.chrome.com/blog/transferable-objects-lightning-fast/
		const response2 = (await promiseWorker.postMessage(buffer, undefined, [buffer])) as any;
		assert.equal(buffer.byteLength, 0);
		assert.equal(response2.byteLength, 1);

		// Wait for async errors in worker to happen
		await new Promise<void>((resolve) => {
			setTimeout(() => {
				resolve();
			}, 500);
		});
	});

	it("from worker to host", async () => {
		const worker = new Worker(new URL("./fixtures/worker-host-transferable.ts", import.meta.url), {
			type: "module",
		});
		const promiseWorker = new PWBHost(worker);
		promiseWorker.register((buffer) => {
			return buffer;
		});

		const buffers: ArrayBuffer[] = [];
		promiseWorker.register((buffer: unknown) => {
			if (!(buffer instanceof ArrayBuffer)) {
				throw new Error("Unexpected message");
			}
			assert.equal(buffer.byteLength, 1);
			buffers.push(buffer);
			return {
				message: buffer,
				_PWB_TRANSFER: [buffer],
			};
		});

		await new Promise<void>((resolve) => {
			setTimeout(() => {
				assert.equal(buffers.length, 2);
				for (const buffer of buffers) {
					assert.equal(buffer.byteLength, 0);
				}
				resolve();
			}, 500);
		});
	});
});

describe("close event", () => {
	it("Web Worker", () => {
		return new Promise<void>((resolve) => {
			const worker = new Worker(new URL("./fixtures/worker-echo.ts", import.meta.url), {
				type: "module",
			});
			const promiseWorker = new PWBHost(worker);
			promiseWorker.addEventListener("close", () => {
				resolve();
			});

			// Wait a bit to make sure communication between host and worker is established
			setTimeout(() => {
				worker.terminate();
			}, 100);
		});
	});

	it("Shared Worker", async () => {
		const { after1, after2, before1, before2 } = await commands.testSharedWorkerClose();
		assert.equal(before1, false);
		assert.equal(before2, false);
		assert.equal(after1, true);
		assert.equal(after2, true);
	});
});

describe("isError", () => {
	const check = () => {
		assert.isTrue(isError(new Error("x")));
		assert.isTrue(isError(new TypeError("x")));
		assert.isTrue(isError(new DOMException("x", "NotFoundError")));
		assert.isFalse(isError("x"));
		assert.isFalse(isError(undefined));
		assert.isFalse(isError(null));
		assert.isFalse(isError({ message: "x" }));
	};

	it("works with Error.isError", () => {
		check();
		assert.isFalse(isError(Object.create(Error.prototype)));
	});

	it("works without Error.isError", () => {
		const original = Error.isError;
		// @ts-expect-error
		delete Error.isError;
		try {
			check();
		} finally {
			Error.isError = original;
		}
	});
});
