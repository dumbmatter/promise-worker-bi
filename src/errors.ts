// Needed because Safari's Error.isError returns false for DOMException https://bugs.webkit.org/show_bug.cgi?id=292727
const isDOMException = (value: unknown): value is DOMException => {
	return typeof DOMException !== "undefined" && value instanceof DOMException;
};

// Prefer Error.isError because it works across realms and, unlike instanceof, is not fooled by objects that merely have Error.prototype in their prototype chain (which structured clone would not send as an Error). Fall back to instanceof in environments without Error.isError.
export const isError = (value: unknown): value is Error => {
	if (Error.isError) {
		return Error.isError(value) || isDOMException(value);
	}

	return value instanceof Error;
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
	if (isError(value)) {
		return toCloneableError(value);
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
