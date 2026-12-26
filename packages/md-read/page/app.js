/* Shows Markdown files that are dropped, chosen or pasted. Everything happens in the browser: the page's
   Content-Security-Policy forbids it to send anything anywhere. A file is treated as untrusted: its HTML goes through
   DOMPurify before it reaches the page. */
{
  const $ = (id) => document.getElementById(id);
  const MAX = 10 * 1024 * 1024;
  const MARKDOWN = /\.(md|markdown|mdown|mkd|mdx|txt)$/i;
  const files = [];
  let shown = null;
  let source = false;
  let hush;

  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  function say(text) {
    $('say').textContent = text;
    $('say').hidden = false;
    clearTimeout(hush);
    hush = setTimeout(() => { $('say').hidden = true; }, 5000);
  }

  /** The words of a heading as GitHub writes them in links to it. */
  const slug = (text) => text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replace(/ /g, '-');

  function toPage(text) {
    // A block of settings at the very top (front matter) is shown as it is, not as a heading.
    const front = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
    const html = marked.parse(front ? text.slice(front[0].length) : text, { gfm: true });
    const page = DOMPurify.sanitize(html, {
      RETURN_DOM_FRAGMENT: true, USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'dialog', 'audio', 'video'],
      FORBID_ATTR: ['style', 'class', 'id', 'name', 'srcset'],
    });
    if (front) page.prepend(el('pre', {}, el('code', { textContent: front[1] })));
    return page;
  }

  function dress(root) {
    const used = new Map();
    const headings = [...root.querySelectorAll('h1,h2,h3,h4,h5,h6')];
    for (const h of headings) {
      const base = slug(h.textContent), n = used.get(base) ?? 0;
      used.set(base, n + 1);
      h.id = 'h-' + (n ? `${base}-${n}` : base);
    }
    for (const e of root.querySelectorAll('p,h1,h2,h3,h4,h5,h6,ul,ol,blockquote,table,td,th')) e.dir = 'auto';
    for (const input of root.querySelectorAll('input')) if (input.type === 'checkbox') input.disabled = true; else input.remove();
    for (const a of root.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      if (href.startsWith('#')) continue;
      if (/^(https?:|mailto:)/i.test(href)) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      else { a.removeAttribute('href'); a.title = `Points to another file: ${href}`; }
    }
    for (const img of root.querySelectorAll('img')) {
      if (/^(https:|data:image\/)/i.test(img.getAttribute('src') ?? '')) { img.loading = 'lazy'; continue; }
      img.replaceWith(el('span', { className: 'missing', textContent: `Picture not in this file: ${img.alt || img.getAttribute('src') || ''}` }));
    }
    for (const table of root.querySelectorAll('table')) { const box = el('div', { className: 'wide' }); table.replaceWith(box); box.append(table); }
    for (const pre of root.querySelectorAll('pre')) {
      const copy = el('button', { type: 'button', textContent: 'Copy' });
      copy.onclick = () => navigator.clipboard.writeText(pre.textContent).then(() => say('Copied'), () => say('The browser did not allow copying'));
      const box = el('div', { className: 'code' });
      pre.replaceWith(box);
      box.append(copy, pre);
    }
    for (const quote of root.querySelectorAll('blockquote')) {
      const first = quote.querySelector('p')?.firstChild;
      const kind = first?.nodeType === 3 && /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(first.data);
      if (!kind) continue;
      first.data = first.data.slice(kind[0].length);
      quote.classList.add('note');
      quote.prepend(el('p', {}, el('b', { textContent: kind[1][0].toUpperCase() + kind[1].slice(1).toLowerCase() })));
    }
    return headings;
  }

  function contents(headings) {
    const listed = headings.filter((h) => h.tagName <= 'H3');
    const top = Math.min(...listed.map((h) => Number(h.tagName[1])));
    $('toc').replaceChildren(...listed.map((h) => el('li', { className: `l${Number(h.tagName[1]) - top + 1}` },
      el('a', { href: '#' + h.id.slice(2), textContent: h.textContent, dir: 'auto' }))));
    $('reader').classList.toggle('plain', listed.length < 3 || source);
  }

  function draw() {
    const on = shown !== null;
    $('start').hidden = on;
    $('reader').hidden = document.querySelector('header').hidden = !on;
    document.title = on ? `${shown.name} · Markdown viewer` : 'Markdown viewer';
    $('raw').setAttribute('aria-pressed', source);
    $('raw').textContent = source ? 'Show page' : 'Show source';
    $('tabs').replaceChildren(...files.map((f) => {
      const tab = el('button', { type: 'button', textContent: f.name, title: f.name, onclick: () => { shown = f; draw(); scrollTo(0, 0); } });
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', f === shown);
      const close = el('button', { type: 'button', textContent: '×', onclick: () => {
        const i = files.indexOf(f);
        files.splice(i, 1);
        if (shown === f) shown = files[Math.min(i, files.length - 1)] ?? null;
        draw();
      } });
      close.setAttribute('aria-label', `Close ${f.name}`);
      return el('div', { className: f === shown ? 'tab on' : 'tab' }, tab, close);
    }));
    if (!on) return $('doc').replaceChildren();
    if (source) { $('doc').replaceChildren(el('pre', { className: 'source', textContent: shown.text })); return contents([]); }
    $('doc').replaceChildren(toPage(shown.text));
    contents(dress($('doc')));
  }

  function add(name, text) {
    const old = files.find((f) => f.name === name);
    if (old) { old.text = text; shown = old; } else { shown = { name, text }; files.push(shown); }
    source = false;
    draw();
    scrollTo(0, 0);
    $('doc').focus({ preventScroll: true });
  }

  async function open(list) {
    for (const file of list) {
      if (!MARKDOWN.test(file.name) && !/^text\/(markdown|plain)$/.test(file.type)) { say(`${file.name} is not a Markdown file`); continue; }
      if (file.size > MAX) { say(`${file.name} is larger than 10 MB`); continue; }
      try { add(file.name, (await file.text()).replace(/^\uFEFF/, '')); } catch { say(`${file.name} could not be read`); }
    }
  }

  $('drop').onclick = $('more').onclick = () => $('file').click();
  $('file').onchange = async () => { await open([...$('file').files]); $('file').value = ''; };
  $('raw').onclick = () => { source = !source; draw(); };
  $('print').onclick = () => print();

  // Dropping works anywhere on the page. Without preventDefault the browser would leave the page and open the file.
  let depth = 0;
  const carries = (e) => e.dataTransfer?.types.includes('Files');
  addEventListener('dragenter', (e) => { if (carries(e)) { e.preventDefault(); depth++; $('over').hidden = false; } });
  addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) $('over').hidden = true; });
  addEventListener('dragover', (e) => { if (carries(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
  addEventListener('drop', (e) => { depth = 0; $('over').hidden = true; if (carries(e)) { e.preventDefault(); void open([...e.dataTransfer.files]); } });
  addEventListener('paste', (e) => {
    if (e.clipboardData.files.length) return void open([...e.clipboardData.files]);
    const text = e.clipboardData.getData('text/plain');
    if (text.trim()) add('Pasted text', text);
  });

  // Links inside a document lead to its headings.
  document.addEventListener('click', (e) => {
    const href = e.target.closest?.('a[href^="#"]')?.getAttribute('href');
    if (!href) return;
    e.preventDefault();
    let name = href.slice(1);
    try { name = decodeURIComponent(name); } catch { /* as it is */ }
    document.getElementById('h-' + name)?.scrollIntoView();
  });
}
