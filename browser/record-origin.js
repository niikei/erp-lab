// Shared HTML mirrors must never receive the company's browser storage.
const localRecordsAllowed =
	location.protocol === "file:" ||
	location.origin === "https://niikei.github.io" ||
	["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
