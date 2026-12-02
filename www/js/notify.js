/* Avisos de alertas en el teléfono (Android): una tarea en segundo plano las comprueba cada ~15 min aunque la app esté cerrada.
   Opcional: interruptor en Ajustes (apagado por defecto). En el PC no aplica. */
(() => {
  const A = App, S = () => A.state;
  const N = A.notify = {};

  N.available = () => { try { return !!window.Capacitor?.isNativePlatform?.(); } catch { return false; } };
  // Mismo patrón que la red: primero el plugin registrado, y si no, la llamada nativa directa
  const call = (method, args = {}) => {
    const C = window.Capacitor;
    if (C?.Plugins?.MrAlerts?.[method]) return C.Plugins.MrAlerts[method](args);
    if (C?.nativePromise) return C.nativePromise('MrAlerts', method, args);
    return Promise.reject(new Error('Puente nativo no disponible'));
  };
  N.on = () => N.available() && !!S().settings.notifyAlerts;

  // Recoge las alertas que Android disparó con la app cerrada y las marca como cumplidas
  async function collect() {
    try {
      const r = await call('popFired'), list = r?.fired || [];
      let changed = false;
      for (const f of list) { const a = S().alerts.find(x => x.id === f.id); if (a && a.on) { a.on = false; a.hit = f.t || Date.now(); changed = true; } }
      if (changed) { A.save(); A.emit('alerts'); }
    } catch {}
  }
  // Envía a Android las alertas activas (y si el usuario quiere avisos)
  let syncing = Promise.resolve();
  N.sync = () => {
    if (!N.available()) return;
    syncing = syncing.then(async () => {
      await collect(); // primero recoger lo disparado: así sync no reactiva alertas ya cumplidas
      try {
        const today = A.todayKey(), P = PCalc;
        // Recordatorio el día de cada compra periódica (la compra se anota al abrir la app, con el cierre de ese día)
        const plans = (S().plans || []).filter(p => p.active && p.notify !== false).map(p => {
          const next = P.planNext(p, P.addDays(today, -1)); if (!next) return null;
          const pf = S().portfolios.find(x => x.id === p.pf), what = p.mode === 'qty' ? `${p.value} uds.` : `${A.fmt(p.value)} ${A.csym(pf?.cur)}`;
          return { id: p.id, next, title: '📅 Hoy toca tu inversión periódica', text: `${what} en ${p.name || A.nameOf(p.s)} · Mr. Market la anotará con el precio de cierre al abrir la app.` };
        }).filter(Boolean);
        await call('sync', { enabled: !!S().settings.notifyAlerts, alerts: A.alertNative(), plans });
      } catch {}
    });
    return syncing;
  };

  // Activa/desactiva (pide el permiso de Android al activar). Devuelve true si queda activado.
  N.setEnabled = async on => {
    if (!on) { S().settings.notifyAlerts = false; A.save(); A.emit('settings'); return false; }
    if (!N.available()) { A.toast('Solo disponible en la app de Android'); return false; }
    let ok = false;
    try { ok = !!(await call('requestNotifPermission'))?.granted; } catch {}
    if (!ok) { A.toast('Android no permite las notificaciones. Actívalas en Ajustes del teléfono → Aplicaciones → Mr. Market.', 'alert'); return false; }
    S().settings.notifyAlerts = true; A.save(); A.emit('settings'); A.toast('🔔 Avisos activados');
    return true;
  };
  N.test = async () => { try { const r = await call('testNotification'); if (!r?.granted) A.toast('Las notificaciones están desactivadas para Mr. Market'); } catch { A.toast('No se pudo enviar la prueba'); } };
  N.battery = () => call('openBatterySettings').catch(() => A.toast('Abre Ajustes → Batería → Mr. Market y elige «Sin restricciones»'));

  // Al crear la primera alerta en el móvil: ofrecer activar los avisos (una sola vez)
  N.offer = async () => {
    if (!N.available() || S().settings.notifyAlerts || S().settings.notifyAsked) return;
    S().settings.notifyAsked = true; A.save();
    if (await A.confirmSheet('Avisos en el teléfono', '¿Quieres que Mr. Market te avise con una notificación cuando se cumpla una alerta, aunque la app esté cerrada? (Android las comprueba cada ~15 minutos.) Podrás cambiarlo en Ajustes.', 'Activar')) await N.setEnabled(true);
  };
  // Texto de ayuda según el estado
  N.hint = () => !N.available() ? 'se comprueban con la app abierta' : N.on() ? 'te avisamos aunque la app esté cerrada (cada ~15 min)' : 'solo con la app abierta (activa los avisos para recibirlos con la app cerrada)';

  A.on('alerts', N.sync); A.on('settings', N.sync); A.on('invest', N.sync); // «% sobre tu compra» cambia con cada compra
  document.addEventListener('visibilitychange', () => { if (!document.hidden) N.sync(); });
  setTimeout(N.sync, 800);
})();
