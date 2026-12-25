// Track viewport candidates once, including streamed footer links and portals.
// Only test actual control boxes near the shortcut, never entire forms or footers.
const panels = '[aria-labelledby="cookie-consent-title"],[data-agent-composer]';
const prose = "footer > :last-child > span, :is(p,li,h1,h2,h3,h4,h5,h6,dt,dd,blockquote,figcaption,td,th,pre,address)";
const targets = `a[href],button,input,select,textarea,summary,[role=button],.fixed,.sticky,[style*="position: fixed"],[style*="position:fixed"],${panels},${prose}`;

export function watchClearance(link: HTMLAnchorElement) {
  const visible = new Set<Element>();
  const lines = document.createRange();
  const fixed = new Set<Element>();
  let frame = 0;
  const check = () => {
    frame = 0;
    let bottom = 0;
    for (const panel of fixed) {
      if (panel.classList.contains("fixed") && panel.getClientRects().length) {
        bottom = Math.max(bottom, innerHeight - panel.getBoundingClientRect().top + 12);
      }
    }
    const offset = `max(var(--floating-secondary-bottom), ${bottom}px)`;
    if (link.style.bottom !== offset) link.style.bottom = offset;
    const box = link.getBoundingClientRect();
    const overlaps = (rect: DOMRect) => rect.width > 0 && rect.height > 0 &&
      rect.left < box.right + 4 && rect.right > box.left - 4 &&
      rect.top < box.bottom + 4 && rect.bottom > box.top - 4;
    for (const el of visible) {
      if (![...el.getClientRects()].some(overlaps)) continue;
      const style = getComputedStyle(el);
      if (style.visibility !== "visible" || style.opacity === "0") continue;
      // Only measure text ranges for blocks intersecting the shortcut.
      if (el.matches(prose)) {
        lines.selectNodeContents(el);
        if (![...lines.getClientRects()].some(overlaps)) continue;
      }
      link.removeAttribute("data-clear");
      return;
    }
    link.toggleAttribute("data-clear", box.top > 64);
  };
  const schedule = () => { frame ||= requestAnimationFrame(check); };
  const resize = new ResizeObserver(schedule);
  const viewport = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting && entry.target.isConnected) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    schedule();
  }, { rootMargin: "0px 0px 0px -80%" });
  const register = (el: Element) => {
    if (el === link) return;
    viewport.observe(el);
    if (el.matches(panels)) {
      fixed.add(el);
      resize.observe(el);
    }
  };
  const scan = (root: Element, visit: (el: Element) => void) => {
    if (root.matches(targets)) visit(root);
    root.querySelectorAll(targets).forEach(visit);
  };
  const additions = new MutationObserver(records => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (!(node instanceof Element)) continue;
        for (const el of visible) if (node.contains(el)) visible.delete(el);
        for (const el of fixed) if (node.contains(el)) fixed.delete(el);
        scan(node, el => {
          viewport.unobserve(el);
          resize.unobserve(el);
        });
      }
      for (const node of record.addedNodes) {
        if (node instanceof Element) scan(node, register);
      }
    }
    schedule();
  });
  scan(document.body, register);
  additions.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("scroll", schedule);
    window.removeEventListener("resize", schedule);
    additions.disconnect();
    resize.disconnect();
    viewport.disconnect();
    link.removeAttribute("data-clear");
  };
}
