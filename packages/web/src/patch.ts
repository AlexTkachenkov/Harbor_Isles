/**
 * Bring what is on the page in line with new markup without replacing what stays. A box somebody is typing
 * in keeps its cursor and a phone its keyboard, and a button redrawn while it is pressed still gets the click.
 */
export function patch(root: Element, html: string) {
  const next = root.cloneNode(false) as Element;
  next.innerHTML = html;
  children(root, next);
}

const same = (a: Node, b: Node) =>
  a.nodeName === b.nodeName && (a as HTMLElement).id === (b as HTMLElement).id && (a as HTMLElement).dataset?.id === (b as HTMLElement).dataset?.id;

function children(old: Element, next: Element) {
  const wanted = [...next.childNodes];
  while (old.childNodes.length > wanted.length) old.lastChild!.remove();
  wanted.forEach((node, i) => {
    const now = old.childNodes[i];
    if (!now) old.append(node);
    else if (!same(now, node)) now.replaceWith(node);
    else if (now instanceof Element) element(now, node as Element);
    else if (now.nodeValue !== node.nodeValue) now.nodeValue = node.nodeValue;
  });
}

function element(old: Element, next: Element) {
  for (const { name } of [...old.attributes]) if (!next.hasAttribute(name)) old.removeAttribute(name);
  for (const { name, value } of [...next.attributes]) if (old.getAttribute(name) !== value) old.setAttribute(name, value);
  if (old instanceof HTMLInputElement && old.value !== (next as HTMLInputElement).value) old.value = (next as HTMLInputElement).value;
  children(old, next);
}
