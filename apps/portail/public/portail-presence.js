/*
 * Présence « Nido » : signale toutes les minutes que l'utilisateur est
 * là, et dans quelle appli. Sert à l'onglet Admin du portail (connexions en
 * cours / passées, temps passé par appli).
 *
 * Dans une sous-appli servie sur le même site :
 *   <script src="/portail-presence.js" data-app="anglais" defer></script>
 * ou en JavaScript : window.portailPresence.start('anglais')
 *
 * Lit la session Supabase partagée (localStorage « diay.auth ») : rien à
 * configurer. Ne fait rien si personne n'est connecté.
 */
(function () {
  if (window.portailPresence) return;
  var URL = 'https://xekskwmyyafnjuumunqc.supabase.co';
  var KEY = 'sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq';
  var EVERY = 60000;
  var app = null;
  var timer = null;

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  /** Une connexion = un onglet ou une fenêtre (gardée en changeant d'appli dans le même onglet). */
  function sessionId() {
    var id = sessionStorage.getItem('portail.session');
    if (!id) {
      id = uuid();
      sessionStorage.setItem('portail.session', id);
    }
    return id;
  }

  function token() {
    try {
      var s = JSON.parse(localStorage.getItem('diay.auth') || 'null');
      if (!s || !s.access_token) return null;
      if (s.expires_at && s.expires_at * 1000 < Date.now()) return null;
      return s.access_token;
    } catch (e) {
      return null;
    }
  }

  function plateforme() {
    if ('__APPLI_MERE__' in window) return 'appli-mere';
    if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'appli-ecran-accueil';
    return 'web';
  }

  function appareil() {
    var ua = navigator.userAgent;
    var os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad'
      : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Autre';
    var nav = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
      : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navigateur';
    return os + ' · ' + nav;
  }

  function rpc(name, body, keepalive) {
    var t = token();
    if (!t) return Promise.resolve();
    return fetch(URL + '/rest/v1/rpc/' + name, {
      method: 'POST',
      keepalive: !!keepalive,
      headers: { apikey: KEY, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(function () {});
  }

  function beat() {
    if (document.visibilityState !== 'visible') return;
    rpc('portail_heartbeat', { p_session: sessionId(), p_app: app, p_plateforme: plateforme(), p_appareil: appareil() }, true)
      .then(function (res) { return res && res.ok ? res.json() : null; })
      .then(function (statut) {
        // Compte ou adresse IP bloqués par l'administrateur : on ferme la session.
        if (statut && statut.banni) {
          localStorage.removeItem('diay.auth');
          sessionStorage.removeItem('portail.session');
          if (location.pathname !== '/') location.href = '/';
          else location.reload();
        }
      })
      .catch(function () {});
  }

  function start(appId) {
    app = appId || null;
    beat();
    if (!timer) {
      timer = setInterval(beat, EVERY);
      document.addEventListener('visibilitychange', beat);
    }
  }

  /** Fin de connexion explicite (déconnexion). */
  function end() {
    rpc('portail_end_session', { p_session: sessionId() }, true);
    sessionStorage.removeItem('portail.session');
  }

  window.portailPresence = { start: start, setApp: start, end: end, beat: beat };

  var me = document.currentScript;
  if (me && me.dataset && me.dataset.app) start(me.dataset.app);
})();
