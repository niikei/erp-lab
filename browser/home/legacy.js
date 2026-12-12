// Dictionary bookmarks from the original root page keep their entry.
function openDictionaryBookmark() {
	if (/^#(?:glossary|case|dialogue|app)-/.test(location.hash))
		location.replace("reference.html" + location.search + location.hash);
}
openDictionaryBookmark();
window.addEventListener("hashchange", openDictionaryBookmark);
