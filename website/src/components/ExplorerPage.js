import React, { useEffect, useRef } from 'react';
import Layout from '@theme/Layout';

export default function ExplorerPage({ title, description, html }) {
  const containerRef = useRef(null);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return undefined;

    const collapse = root.querySelector('#collapse');
    const onCollapse = () => {
      root.querySelectorAll('details[open]').forEach((detail) => {
        detail.open = false;
      });
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    };
    if (collapse) {
      collapse.hidden = false;
      collapse.addEventListener('click', onCollapse);
    }

    const reveal = (hash) => {
      if (!hash || hash.length < 2) return;
      const target = root.querySelector(`#${CSS.escape(hash.slice(1))}`);
      if (!target) return;
      for (let node = target; node && node !== root; node = node.parentElement) {
        if (node.tagName === 'DETAILS') node.open = true;
      }
      target.scrollIntoView({ block: 'start' });
      if (target.tagName === 'DETAILS') {
        target.querySelector('summary')?.focus({ preventScroll: true });
      }
    };

    const onClick = (event) => {
      const link = event.target.closest('a[href^="#"]');
      if (
        !link ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      event.preventDefault();
      if (window.location.hash !== link.hash) {
        window.history.pushState(null, '', link.hash);
      }
      reveal(link.hash);
    };

    const onHashChange = () => reveal(window.location.hash);

    root.addEventListener('click', onClick);
    window.addEventListener('hashchange', onHashChange);
    if (window.location.hash) reveal(window.location.hash);

    return () => {
      if (collapse) collapse.removeEventListener('click', onCollapse);
      root.removeEventListener('click', onClick);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [html]);

  return (
    <Layout title={title} description={description}>
      <div ref={containerRef} dangerouslySetInnerHTML={{ __html: html }} />
    </Layout>
  );
}
