export async function api(path, params, options) {
	const resp = await fetch(
		path + (params ? "?" + new URLSearchParams(params) : ""),
		options,
	);
	const data = await resp.json();
	if (!resp.ok) throw new Error(data.error || resp.statusText);
	return data;
}
