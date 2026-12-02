/* Reordenar arrastrando con el asa ⠿. Una sola implementación para listas, pestañas y gráficos.
   A.sortable(container, { onMove(from, to), scroller, itemSel }) — los hijos .sortable-item se mueven; el asa es .drag-handle */
(() => {
  const A = App;
  A.dragging = false;

  A.sortable = (container, { onMove, scroller, itemSel = '.sortable-item', onStart }) => {
    const items = () => [...container.children].filter(c => c.matches(itemSel));
    let drag = null, raf = 0;

    const stop = e => { e.stopPropagation(); };
    // Captura: así ni el gesto de deslizar pestañas ni la pulsación larga de la fila ven este toque
    container.addEventListener('pointerdown', e => {
      const handle = e.target.closest('.drag-handle'); if (!handle || !container.contains(handle)) return;
      const item = handle.closest(itemSel); if (!item || item.parentElement !== container) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      stop(e); e.preventDefault();
      onStart && onStart();
      const sc = scroller || container.closest('.scroll-area, .page, .sheet') || document.scrollingElement;
      drag = { item, handle, pid: e.pointerId, startY: e.clientY, y: e.clientY, startTop: item.offsetTop, startScroll: sc.scrollTop, sc, from: items().indexOf(item) };
      try { handle.setPointerCapture(e.pointerId); } catch {}
      A.dragging = true;
      item.classList.add('dragging'); container.classList.add('is-dragging');
      navigator.vibrate?.(8);
      loop();
    }, true);

    container.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.pid) return;
      e.preventDefault(); drag.y = e.clientY; place();
    });
    const end = e => {
      if (!drag || (e && e.pointerId !== drag.pid)) return;
      cancelAnimationFrame(raf);
      const { item, from } = drag, to = items().indexOf(item);
      item.classList.remove('dragging'); item.style.transform = ''; container.classList.remove('is-dragging');
      try { drag.handle.releasePointerCapture(drag.pid); } catch {}
      drag = null; A.dragging = false;
      // El click que sigue al soltar no debe abrir nada
      const eat = ev => { ev.stopPropagation(); ev.preventDefault(); };
      document.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => document.removeEventListener('click', eat, true), 400);
      if (to !== from && to >= 0) onMove(from, to);
    };
    container.addEventListener('pointerup', end); container.addEventListener('pointercancel', end);
    container.addEventListener('lostpointercapture', end);

    // Sigue al dedo y reordena el DOM cuando el centro cruza el de un vecino
    function place() {
      const { item, sc } = drag;
      const follow = () => { const off = (item.offsetTop - drag.startTop) - (sc.scrollTop - drag.startScroll); item.style.transform = `translateY(${drag.y - drag.startY - off}px)`; };
      follow();
      for (let guard = 0; guard < 20; guard++) {
        const mid = (r => (r.top + r.bottom) / 2)(item.getBoundingClientRect()), sibs = items(), i = sibs.indexOf(item);
        const prev = sibs[i - 1], next = sibs[i + 1];
        const mc = el => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
        // Se mueve siempre el VECINO, nunca el elemento arrastrado: reinsertarlo en el DOM haría perder la captura del dedo
        if (prev && mid < mc(prev)) container.insertBefore(prev, item.nextSibling);
        else if (next && mid > mc(next)) container.insertBefore(next, item);
        else break;
        follow();
      }
    }
    // Autoscroll al acercarse a los bordes del contenedor desplazable
    function loop() {
      if (!drag) return;
      const r = drag.sc === document.scrollingElement ? { top: 0, bottom: innerHeight } : drag.sc.getBoundingClientRect(), edge = 70;
      let v = 0;
      if (drag.y < r.top + edge) v = -Math.ceil((r.top + edge - drag.y) / 5);
      else if (drag.y > r.bottom - edge) v = Math.ceil((drag.y - (r.bottom - edge)) / 5);
      if (v) { drag.sc.scrollTop += Math.max(-22, Math.min(22, v)); place(); }
      raf = requestAnimationFrame(loop);
    }
  };

  // Asa de arrastre (icono ⠿)
  A.dragHandle = () => A.h('button', { class: 'drag-handle', 'aria-label': 'Arrastrar para reordenar', title: 'Arrastra para reordenar', tabindex: '-1' }, A.icon('drag'));

  // Hoja con una lista reordenable: A.orderSheet('Ordenar gráficos', [{ label, sub }], (from, to) => …)
  A.orderSheet = (title, rows, onMove, opts = {}) => {
    const list = A.h('div', { class: 'order-list' });
    const draw = () => list.replaceChildren(...rows.map(r => A.h('div', { class: 'order-row sortable-item' },
      r.lead ? A.h('span', { class: 'order-lead' }, r.lead) : null,
      A.h('div', { class: 'grow ellipsis' }, A.h('div', { class: 'ttl' }, r.label), r.sub ? A.h('div', { class: 'sub' }, r.sub) : null), A.dragHandle())));
    draw();
    A.sortable(list, { scroller: list, onMove: (from, to) => { A.moveItem(rows, from, to); onMove(from, to); draw(); } });
    return A.openSheet({ title, cls: opts.cls || 'tall', onClose: opts.onClose, body: A.h('div', { class: 'col grow-col' },
      A.h('p', { class: 'hint left' }, 'Mantén pulsado el asa ⠿ y arrastra hacia arriba o abajo.'), list) });
  };
  A.moveItem = PCalc.moveItem;
})();
