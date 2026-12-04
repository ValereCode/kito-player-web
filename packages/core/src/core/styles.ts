/** Extra stylesheets adopted on demand by lazily loaded UI (menu, overlays), shared by every player. */
const sheets = new Map<string, CSSStyleSheet>();

export function adoptExtraStyles(node: Node, key: string, css: string): void {
  const root = node.getRootNode();
  if (!(root instanceof ShadowRoot)) return;
  try {
    if ('adoptedStyleSheets' in root && typeof CSSStyleSheet !== 'undefined' && 'replaceSync' in CSSStyleSheet.prototype) {
      let sheet = sheets.get(key);
      if (!sheet) {
        sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        sheets.set(key, sheet);
      }
      if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      return;
    }
  } catch {
    /* fall back to <style> */
  }
  if (root.querySelector(`style[data-kito="${key}"]`)) return;
  const style = document.createElement('style');
  style.dataset['kito'] = key;
  style.textContent = css;
  root.append(style);
}
