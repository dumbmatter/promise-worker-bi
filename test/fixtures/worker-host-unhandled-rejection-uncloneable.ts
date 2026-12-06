import { PWBWorker } from "../../src/PWBWorker.ts";

new PWBWorker();

setTimeout(() => {
	Promise.reject(new Error("unhandled-rejection-uncloneable", { cause: Symbol("uncloneable") }));
}, 500);
