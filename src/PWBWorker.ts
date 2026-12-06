/// <reference lib="webworker" />

import { toError } from "./errors.ts";
import {
	MSGTYPE_HOST_ID,
	MSGTYPE_HOST_LOCK,
	MSGTYPE_QUERY,
	MSGTYPE_WORKER_ERROR,
	MSGTYPE_WORKER_LOCK,
	type HostIdMessage,
	type QueryMessage,
	type ResponseMessage,
	type WorkerErrorMessage,
	type WorkerLockMessage,
} from "./message.ts";
import { logError, PWBBase } from "./PWBBase.ts";

let nextMessageID = 0;

type HostInfo = {
	port: MessagePort;

	// Queries sent from the worker to this host which have not yet received a response
	pendingMessageIDs: Set<number>;
};

const hostClosedError = (hostID: number) => {
	const error = new Error(`Host ${hostID} closed before responding`);
	error.name = "HostClosedError";
	return error;
};

// PWBWorker does not currently dispatch any events
type WorkerEvents = Record<never, never>;

export class PWBWorker extends PWBBase<WorkerEvents> {
	private _hosts = new Map<number, HostInfo>();
	private _maxHostID = -1;
	private _sharedWorker: boolean;
	private _workerLockAcquired = false;

	constructor() {
		super();

		const workerLockId = `pwb-worker-${Math.random()}`;

		navigator.locks?.request(workerLockId, async () => {
			// console.log(`Lock ${workerLockId} acquired on worker`);

			this._workerLockAcquired = true;

			// Any hosts that exist at the time the lock is acquired need to be told about it, so they can start listening
			this._postMessage([MSGTYPE_WORKER_LOCK, workerLockId]);

			// Hold this lock until this worker closes
			return new Promise(() => {});
		});

		if (typeof SharedWorkerGlobalScope !== "undefined" && self instanceof SharedWorkerGlobalScope) {
			this._sharedWorker = true;
			const _self = self as SharedWorkerGlobalScope;

			_self.addEventListener("connect", (e) => {
				const port = e.ports[0]!;
				port.addEventListener("message", (e2: MessageEvent) => this._onMessage(e2));
				port.start();

				this._maxHostID += 1;
				const hostID = this._maxHostID;
				this._hosts.set(hostID, { port, pendingMessageIDs: new Set() });

				// Send back hostID to this host, otherwise it has no way to know it
				let message: HostIdMessage;
				if (this._workerLockAcquired) {
					// Worker lock is already acquired, so no need for a separate message to tell the host about it
					message = [MSGTYPE_HOST_ID, hostID, workerLockId];
				} else {
					message = [MSGTYPE_HOST_ID, hostID];
				}
				this._postMessage(message, hostID);
			});
		} else {
			this._sharedWorker = false;
			const _self = self as DedicatedWorkerGlobalScope;

			_self.addEventListener("message", this._onMessage);

			// Since this is not a Shared Worker, hostID is always 0 so it's not strictly required to
			// send this back, but it makes the API a bit more consistent if there is the same
			// initialization handshake in both cases.
			this._postMessage([MSGTYPE_HOST_ID, 0], 0);
		}

		self.addEventListener("error", (e) => {
			logError(e.error);
			e.preventDefault();

			// e.error can be null, such as for cross-origin script errors
			this._postWorkerError(e.error ?? e.message);
		});

		// No preventDefault or logError here because unlike errors, unhandled rejections are not propagated to the host by the browser, so there is no risk of duplicate reporting
		self.addEventListener("unhandledrejection", (e) => {
			this._postWorkerError(e.reason);
		});
	}

	private _postWorkerError(value: unknown) {
		// Just send to first host, so as to not duplicate error tracking
		const hostID = this._sharedWorker ? this._hosts.keys().next().value : undefined;
		if (this._sharedWorker && hostID === undefined) {
			return;
		}

		this._postMessage([MSGTYPE_WORKER_ERROR, toError(value)], hostID);
	}

	protected _postMessage(
		message:
			| QueryMessage
			| ResponseMessage
			| HostIdMessage
			| WorkerLockMessage
			| WorkerErrorMessage,
		targetHostID?: number | undefined,
		transfer?: Transferable[] | undefined,
	) {
		// console.log('_postMessage', obj, targetHostID);
		if (this._sharedWorker) {
			// If targetHostID has been deleted, this will do nothing, which is fine I think
			for (const [hostID, { port }] of this._hosts) {
				if (targetHostID === undefined || targetHostID === hostID) {
					if (transfer) {
						port.postMessage(message, transfer);
					} else {
						port.postMessage(message);
					}
				}
			}
		} else {
			const _self = self as DedicatedWorkerGlobalScope;
			if (transfer) {
				_self.postMessage(message, transfer);
			} else {
				_self.postMessage(message);
			}
		}
	}

	postMessage(
		userMessage: unknown,
		targetHostID?: number | undefined,
		transfer?: Transferable[] | undefined,
	): Promise<unknown> {
		// console.log('postMessage', userMessage, targetHostID);
		return new Promise((resolve, reject) => {
			// Track queries to a specific host, so they can be rejected if that host closes. Broadcasts are not tracked, because if every host closes then the worker is about to be killed anyway. Dedicated workers are not tracked, because they share a lifetime with their only host.
			let host: HostInfo | undefined;
			if (this._sharedWorker && targetHostID !== undefined) {
				host = this._hosts.get(targetHostID);
				if (host === undefined) {
					reject(hostClosedError(targetHostID));
					return;
				}
			}

			const messageID = nextMessageID;
			nextMessageID += 1;

			const messageToSend: QueryMessage = [MSGTYPE_QUERY, messageID, userMessage];

			host?.pendingMessageIDs.add(messageID);
			this._callbacks.set(messageID, (error, result) => {
				host?.pendingMessageIDs.delete(messageID);
				if (error) {
					reject(error);
				} else {
					resolve(result);
				}
			});
			this._postMessage(messageToSend, targetHostID, transfer);
		});
	}

	private _removeHost(hostID: number) {
		const host = this._hosts.get(hostID);
		if (host === undefined) {
			return;
		}

		this._hosts.delete(hostID);

		// Reject any queries that are still waiting on this host, since it will never respond
		for (const messageID of host.pendingMessageIDs) {
			const callback = this._callbacks.get(messageID);
			if (callback !== undefined) {
				this._callbacks.delete(messageID);
				callback(hostClosedError(hostID), undefined);
			}
		}
		host.pendingMessageIDs.clear();
	}

	private _onMessage(e: MessageEvent) {
		const message = this._onMessageCommon(e);
		if (!message) {
			return;
		}

		if (message[0] === MSGTYPE_HOST_LOCK) {
			navigator.locks?.request(message[2], () => {
				// console.log(`Lock ${message[2]} acquired from host ${message[1]}`);

				// If hosts.size is ever 1  here, that means there are no tabs left, so either something went horribly wrong (would rather not delete the last host then, in case it's still alive) or the last tab is closing (and the worker will automatically be killed soon)
				if (this._hosts.size > 1) {
					this._removeHost(message[1]);
				}
			});
		}
	}
}
