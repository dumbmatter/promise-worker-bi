import {
	isDOMException,
	MSGTYPE_QUERY,
	MSGTYPE_RESPONSE,
	parseMessage,
	type Message,
	type QueryMessage,
} from "./message.ts";

type QueryCallback = (a: unknown, b: number | undefined) => unknown;

// Inlined from https://github.com/then/is-promise
const isPromise = (obj: unknown): obj is PromiseLike<unknown> =>
	!!obj &&
	(typeof obj === "object" || typeof obj === "function") &&
	typeof (obj as any).then === "function";

export const logError = (err: Error) => {
	// Logging in the console makes debugging in the worker easier
	console.error("Error in worker:");
	console.error(err); // Safari needs it on new line
};

// Sending an error to the other side fails if it can't be structured cloned, such as if it contains an uncloneable value (like a symbol in `cause`) or if the browser can't clone that error type (like QuotaExceededError in Chrome 142). In that case, send a plain Error with the same message and stack instead. (The name is not worth copying, since structured clone replaces non-standard error names with "Error".)
const toCloneableError = (error: Error): Error => {
	try {
		structuredClone(error);
		return error;
	} catch {
		const copy = new Error(error.message);
		if (error.stack !== undefined) {
			copy.stack = error.stack;
		}
		return copy;
	}
};

// Convert any thrown/rejected value into an Error, so it can be sent to the other side
export const toError = (value: unknown): Error => {
	if (Error.isError ? Error.isError(value) || isDOMException(value) : value instanceof Error) {
		return toCloneableError(value as Error);
	}

	let message;
	if (typeof value === "string") {
		message = value;
	} else {
		try {
			message = JSON.stringify(value) ?? String(value);
		} catch {
			message = String(value);
		}
	}

	return new Error(message);
};

// This used to be `worker instanceof Worker` but I have recieved reports that in some weird cases, Safari will
// inappropriately return false for that, even in obvious cases like:
//
//     blob = new Blob(["self.onmessage = function() {};"], { type: "text/javascript" });
//     worker = new Worker(window.URL.createObjectURL(blob));
//     console.log(worker instanceof Worker);
//
// So instead, let's do this test for worker.port which only exists on shared workers.
export const isSharedWorker = (worker: SharedWorker | Worker): worker is SharedWorker => {
	return (worker as SharedWorker).port !== undefined;
};

type EventMap = Record<string, Event>;

export abstract class PWBBase<Events extends EventMap> extends EventTarget {
	protected _callbacks: Map<number, (a: Error | null, b: unknown) => void>;
	protected _queryCallback: QueryCallback | undefined;

	constructor() {
		super();

		// console.log('constructor', worker);
		this._callbacks = new Map();

		// @ts-expect-error
		this._onMessage = this._onMessage.bind(this);
	}

	override addEventListener<K extends keyof Events>(
		type: K,
		listener:
			| ((event: Events[K]) => void)
			| {
					handleEvent(object: Events[K]): void;
			  }
			| null,
		options?: AddEventListenerOptions | boolean,
	) {
		super.addEventListener(type as string, listener as EventListener, options);
	}

	override dispatchEvent<K extends keyof Events>(event: Events[K]) {
		return super.dispatchEvent(event);
	}

	override removeEventListener<K extends keyof Events>(
		type: K,
		listener:
			| ((event: Events[K]) => void)
			| {
					handleEvent(object: Events[K]): void;
			  }
			| null,
		options?: EventListenerOptions | boolean,
	) {
		super.removeEventListener(type as string, listener as EventListener, options);
	}

	register(cb: QueryCallback) {
		// console.log('register', cb);
		this._queryCallback = cb;
	}

	// From worker, 2nd param could be hostID if sending to specific host. From either, 3rd param could be an array of transferable objects
	protected abstract _postMessage(
		obj: Message,
		hostID?: number | undefined,
		transfer?: Transferable[] | undefined,
	): void;

	private _postResponse(
		messageID: number,
		error: Error | null,
		result?: unknown,
		hostID?: number | undefined,
	) {
		// console.log('_postResponse', messageID, error, result);
		if (error) {
			logError(error);

			this._postMessage([MSGTYPE_RESPONSE, messageID, error], hostID);
		} else {
			// Hackily identify when message contains transferable objects
			if (
				typeof result === "object" &&
				result !== null &&
				Object.hasOwn(result, "message") &&
				Object.hasOwn(result, "_PWB_TRANSFER")
			) {
				this._postMessage(
					[MSGTYPE_RESPONSE, messageID, null, (result as any).message],
					hostID,
					(result as any)._PWB_TRANSFER,
				);
			} else {
				this._postMessage([MSGTYPE_RESPONSE, messageID, null, result], hostID);
			}
		}
	}

	private _handleQuery(message: QueryMessage) {
		const messageID = message[1];
		const query = message[2];
		const hostID = message[3];

		if (this._queryCallback === undefined) {
			this._postResponse(
				messageID,
				new Error("No handler registered to receive this message"),
				undefined,
				hostID,
			);
			return;
		}

		try {
			const result = this._queryCallback(query, hostID);

			if (!isPromise(result)) {
				this._postResponse(messageID, null, result, hostID);
			} else {
				result.then(
					(finalResult) => {
						this._postResponse(messageID, null, finalResult, hostID);
					},
					(finalError) => {
						this._postResponse(messageID, toError(finalError), undefined, hostID);
					},
				);
			}
		} catch (err) {
			this._postResponse(messageID, toError(err), undefined, hostID);
		}
	}

	protected _onMessageCommon(e: MessageEvent) {
		// console.log('_onMessageCommon', e.data);
		const message = parseMessage(e.data);
		if (!message) {
			return; // Ignore - this message is not for us
		}

		if (message[0] === MSGTYPE_QUERY) {
			this._handleQuery(message);
			return;
		}
		if (message[0] === MSGTYPE_RESPONSE) {
			const messageID = message[1];
			const error: Error | null = message[2] === null ? null : message[2];

			const callback = this._callbacks.get(messageID);

			if (callback === undefined) {
				// Ignore - user might have created multiple PromiseWorkers.
				// This message is not for us.
				return;
			}

			this._callbacks.delete(messageID);
			callback(error, message[3]);
			return;
		}

		return message;
	}
}
