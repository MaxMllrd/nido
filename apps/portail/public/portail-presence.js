/*
 * Présence « Nido » : signale toutes les 30 s que l'utilisateur est là, et
 * dans quelle appli, tant que l'onglet est visible et l'utilisateur actif.
 * Onglet caché, page quittée ou 5 min sans action : la connexion est close
 * (à la dernière action en cas d'inactivité). Le temps en ligne est donc
 * celui de la connexion à la déconnexion ou à l'inactivité, sans gonflement.
 * Sert à la console Admin et à la page Analytics du portail.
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
  var EVERY = 30000; // battement quand l'onglet est visible et l'utilisateur actif
  var IDLE = 5 * 60000; // sans action pendant 5 min : connexion close à la dernière action
  var app = null;
  var timer = null;
  var lastAction = Date.now();
  var paused = false; // connexion close (inactivité ou onglet caché) en attente d'un retour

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

  function visible() {
    return document.visibilityState === 'visible';
  }

  function beat() {
    if (!visible() || paused) return;
    if (Date.now() - lastAction >= IDLE) return pause('inactivite');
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

  /**
   * Fin de la période d'activité : onglet caché, page quittée ou inactivité.
   * Le serveur close la connexion ; le prochain battement en ouvre une nouvelle
   * (sauf simple changement de page dans l'onglet, repris par le serveur).
   */
  function pause(raison) {
    if (paused && raison !== 'fermeture') return;
    paused = raison !== 'fermeture';
    var inactif = raison === 'inactivite' ? Math.round((Date.now() - lastAction) / 1000) : 0;
    rpc('portail_presence_pause', { p_session: sessionId(), p_raison: raison, p_inactif_s: inactif }, true);
  }

  function resume() {
    if (!paused || !visible()) return;
    paused = false;
    beat();
  }

  /** Une action de l'utilisateur : relance la connexion si elle était close pour inactivité. */
  var lastMark = 0;
  function onAction() {
    var now = Date.now();
    lastAction = now;
    if (now - lastMark < 1000) return;
    lastMark = now;
    resume();
  }

  function onVisibility() {
    if (visible()) {
      lastAction = Date.now(); // revenir sur l'onglet est une action
      if (paused) resume();
      else beat();
    } else {
      pause('cache');
    }
  }

  function start(appId) {
    app = appId || null;
    if (!timer) {
      timer = setInterval(beat, EVERY);
      document.addEventListener('visibilitychange', onVisibility);
      ['pointerdown', 'pointermove', 'keydown', 'wheel', 'scroll', 'touchstart'].forEach(function (ev) {
        window.addEventListener(ev, onAction, { passive: true, capture: true });
      });
      // Page quittée (fermeture de l'onglet ou passage à une autre appli dans l'onglet).
      window.addEventListener('pagehide', function () {
        if (!paused) pause('fermeture');
      });
      window.addEventListener('pageshow', function (e) {
        if (e.persisted) {
          paused = false;
          lastAction = Date.now();
          beat();
        }
      });
    }
    lastAction = Date.now();
    paused = false;
    beat();
  }

  /** Fin de connexion explicite (déconnexion). */
  function end() {
    rpc('portail_end_session', { p_session: sessionId() }, true);
    sessionStorage.removeItem('portail.session');
    paused = true;
  }

  window.portailPresence = { start: start, setApp: start, end: end, beat: beat };

  var me = document.currentScript;
  if (me && me.dataset && me.dataset.app) start(me.dataset.app);
})();
