# Markdown viewer

A static page that shows Markdown files: https://alextkachenkov.github.io/Harbor_Isles/md-read/

Drop one or more files on it, choose them, or paste text.

- Tables, task lists, code blocks with a Copy button, notes (`> [!NOTE]`), contents, and text from right to left.
- Light and dark, following your device. "Show source" shows the file as it is, and "Print" prints or saves a PDF.
- **Your files stay in your browser.** Nothing is uploaded or kept, and the page is not allowed to send data anywhere. Pictures
  that a document loads from the web are fetched from their own sites, as in any page.
- HTML in a file is cleaned before it is shown, and scripts in it never run.

Pictures and links that point to files beside the document can't be shown, because the page only gets the file you drop.

## Files

`page/` is served as it is: `build.mjs` only copies it beside the game. `page/app.js` is the whole program. `page/vendor/` holds
[marked](https://github.com/markedjs/marked) and [DOMPurify](https://github.com/cure53/DOMPurify) with their licenses.
