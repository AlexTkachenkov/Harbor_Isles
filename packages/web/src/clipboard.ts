/**
 * Copy text. navigator.clipboard only exists on HTTPS and localhost, so a plain-HTTP server
 * on the home network uses the older copy command through a hidden text box.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* refused: try the older way */ }
  const box = document.createElement('textarea');
  box.value = text;
  box.readOnly = true;
  box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;user-select:text;-webkit-user-select:text';
  document.body.append(box);
  box.select();
  box.setSelectionRange(0, text.length); // iOS ignores select() alone
  let copied = false;
  try { copied = document.execCommand('copy'); } catch { /* not supported */ }
  box.remove();
  return copied;
}
