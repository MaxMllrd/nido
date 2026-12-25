/*
 * Kit « Nido » : ce qui relie le portail et ses sous-applis.
 * Servi à la même adresse pour tout le site : /ateliers/kit.js.
 *
 * À charger tôt dans le <head> (pas de defer, le fichier est petit) pour
 * poser le thème avant le premier affichage :
 *
 *   <link rel="stylesheet" href="/ateliers/kit.css">
 *   <script src="/ateliers/kit.js" data-app="anglais" data-bar></script>
 *
 *   data-app : id de l'appli dans portail_apps (anglais, mecanique, menuiserie…)
 *   data-passive : la page gère ses réglages elle-même (le portail)
 *   data-bar : affiche la barre « Nido » en haut de la page
 *              (data-bar="#element" pour l'insérer dans un élément précis)
 *   data-sans-fleche : pas de flèche devant le logo Nido (il ramène toujours à l'accueil),
 *              pour les applis qui ont déjà leur propre bouton retour
 *
 * Ce que le kit fait :
 *   - thème clair / sombre, couleur d'accent, densité et animations choisis
 *     dans les réglages du portail, posés sur <html> (data-theme, --a-accent…)
 *     et suivis en direct (autre onglet, retour sur la page, réglage système) ;
 *   - profil (prénom, surnom, avatar), liste des applis et applis masquées,
 *     relus dans Supabase avec la session commune « diay.auth » ;
 *   - pas de zoom à deux doigts ni de texte sélectionné par erreur (sauf
 *     Homy, voir SANS_BLOCAGE). Un texte à copier : classe « selectionnable »
 *     ou « user-select: text » dans le CSS de l'appli ;
 *   - la barre « Nido » : retour au portail, changer d'appli, profil ;
 *   - window.Ateliers pour les applis :
 *       Ateliers.displayName()   « Maxime » (surnom, sinon prénom, sinon e-mail)
 *       Ateliers.profil          { prenom, nom, surnom, avatar } | null
 *       Ateliers.prefs           { theme, accent, densite, animations, … }
 *       Ateliers.dark()          true si le thème effectif est sombre
 *       Ateliers.onChange(fn)    appelé à chaque changement ; renvoie un « stop »
 *       Ateliers.login()         page de connexion du portail, avec retour ici
 *       Ateliers.refresh()       relit Supabase
 *     et l'évènement window « ateliers:change ».
 */
(function () {
  'use strict';
  if (window.Ateliers) return;

  var SB_URL = 'https://xekskwmyyafnjuumunqc.supabase.co';
  var SB_KEY = 'sb_publishable_lQ8LRXqUnlJ9HbBnIBHbtw_36nQ3XPq';
  var DEFAULT_PREFS = { theme: 'systeme', accent: '#6d5efc', menu: 'auto', densite: 'confort', animations: true };
  var FALLBACK_APPS = [
    { id: 'mecanique', nom: 'Auto dIAg', atelier: 'Atelier mécanique', adresse: '/mecanique/', icone: '🔧', couleur: '#1565c0' },
    { id: 'menuiserie', nom: 'dIAy', atelier: 'Atelier menuiserie', adresse: '/#menuiserie', icone: '🪚', couleur: '#7a5230' },
    { id: 'anglais', nom: 'Parley', atelier: 'Atelier anglais', adresse: '/anglais/', icone: '🗣️', couleur: '#5b4bff' },
  ];

  var script = document.currentScript;
  var appId = (script && script.getAttribute('data-app')) || '';
  var barTarget = script && script.hasAttribute('data-bar') ? script.getAttribute('data-bar') || 'body' : null;
  var sansFleche = !!script && script.hasAttribute('data-sans-fleche');
  // data-passive : la page gère elle-même les réglages (le portail) ; le kit
  // applique seulement le thème déjà en cache et ne relit pas Supabase.
  var passive = !!(script && script.hasAttribute('data-passive'));

  /* ---------- Stockage local ---------- */

  function read(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) {
      return fallback;
    }
  }
  function write(key, value) {
    try {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    } catch (e) {
      /* stockage plein ou interdit : tant pis, on garde en mémoire */
    }
  }

  var state = {
    prefs: assign({}, DEFAULT_PREFS, read('portail.prefs', {})),
    profil: read('portail.profil', null),
    apps: read('portail.apps', null),
    masquees: read('portail.masquees', []),
  };

  function assign(target) {
    for (var i = 1; i < arguments.length; i++) {
      var src = arguments[i];
      if (src) for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) target[k] = src[k];
    }
    return target;
  }

  /* ---------- Thème ---------- */

  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function isDark() {
    var t = state.prefs.theme;
    return t === 'sombre' || (t !== 'clair' && !!(mq && mq.matches));
  }

  function applyTheme() {
    var root = document.documentElement;
    var dark = isDark();
    var accent = /^#[0-9a-f]{6}$/i.test(state.prefs.accent || '') ? state.prefs.accent : DEFAULT_PREFS.accent;
    root.setAttribute('data-theme', dark ? 'sombre' : 'clair');
    root.setAttribute('data-densite', state.prefs.densite === 'compact' ? 'compact' : 'confort');
    root.setAttribute('data-animations', state.prefs.animations === false ? 'non' : 'oui');
    root.style.setProperty('--a-accent', accent);
    root.style.setProperty('--accent-portail', accent);
    root.style.setProperty('--a-accent-ink', readableOn(accent));
    root.style.colorScheme = dark ? 'dark' : 'light';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', dark ? '#0b0b10' : '#f6f6f9');
    write('portail.theme', dark ? 'sombre' : 'clair');
  }

  /** Texte blanc ou noir selon la clarté de la couleur de fond. */
  function readableOn(hex) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#111118" : "#ffffff";
  }

  /* ---------- Zoom et sélection ---------- */

  // Homy est l'appli de Léa : elle garde le zoom et la sélection du navigateur tant que Léa n'a pas dit oui.
  var SANS_BLOCAGE = ['homy'];

  function blockGestures() {
    if (SANS_BLOCAGE.indexOf(appId) >= 0) return;
    // Les règles qui vont avec sont dans kit.css.
    document.documentElement.setAttribute('data-gestes', 'bloques');
    var meta = document.querySelector('meta[name="viewport"]');
    if (meta && !/user-scalable/.test(meta.content)) meta.content += ', maximum-scale=1, user-scalable=no';
    // Safari sur iPhone ignore « user-scalable=no » : on refuse le geste lui-même. Les cartes et la 3D ont leur propre zoom.
    ['gesturestart', 'gesturechange'].forEach(function (geste) {
      document.addEventListener(geste, function (e) { e.preventDefault(); }, { passive: false });
    });
  }

  /* ---------- Session commune et Supabase ---------- */

  function session() {
    var s = read('diay.auth', null);
    if (!s || !s.access_token) return null;
    return s;
  }

  function sessionValid(s) {
    return !!s && (!s.expires_at || s.expires_at * 1000 > Date.now() + 10000);
  }

  function rest(path, s) {
    return fetch(SB_URL + '/rest/v1/' + path, {
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + s.access_token, Accept: 'application/json' },
    }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  var refreshing = null;
  function refresh() {
    if (refreshing) return refreshing;
    var s = session();
    if (!sessionValid(s)) {
      // L'appli renouvelle la session elle-même ; on réessaie un peu plus tard.
      if (s) setTimeout(refresh, 4000);
      return Promise.resolve(false);
    }
    refreshing = Promise.all([
      rest('portail_profiles?select=prenom,nom,surnom,avatar,preferences', s),
      rest('portail_apps?select=id,nom,atelier,adresse,icone,couleur,ordre&actif=eq.true&order=ordre', s).catch(function () {
        return null;
      }),
      rest('portail_app_prefs?select=app_id,masquee,position', s).catch(function () {
        return null;
      }),
    ])
      .then(function (res) {
        var row = res[0] && res[0][0];
        if (row) {
          state.profil = { prenom: row.prenom || '', nom: row.nom || '', surnom: row.surnom || '', avatar: row.avatar || '' };
          state.prefs = assign({}, DEFAULT_PREFS, row.preferences || {});
          write('portail.profil', state.profil);
          write('portail.prefs', state.prefs);
        }
        if (res[1] && res[1].length) {
          var pos = {};
          (res[2] || []).forEach(function (p) {
            pos[p.app_id] = p.position;
          });
          state.apps = res[1]
            .map(function (a) {
              return { id: a.id, nom: a.nom, atelier: a.atelier, adresse: a.adresse, icone: a.icone, couleur: a.couleur, ordre: pos[a.id] != null ? pos[a.id] : a.ordre };
            })
            .sort(function (a, b) {
              return a.ordre - b.ordre;
            });
          write('portail.apps', state.apps);
        }
        if (res[2]) {
          state.masquees = res[2]
            .filter(function (p) {
              return p.masquee;
            })
            .map(function (p) {
              return p.app_id;
            });
          write('portail.masquees', state.masquees);
        }
        changed();
        return true;
      })
      .catch(function () {
        return false;
      })
      .then(function (ok) {
        refreshing = null;
        return ok;
      });
    return refreshing;
  }

  /* ---------- Changements ---------- */

  var listeners = [];
  function changed() {
    applyTheme();
    renderBar();
    var detail = api.snapshot();
    listeners.slice().forEach(function (fn) {
      try {
        fn(detail);
      } catch (e) {
        /* une appli qui plante ne bloque pas les autres */
      }
    });
    try {
      window.dispatchEvent(new CustomEvent('ateliers:change', { detail: detail }));
    } catch (e) {
      /* très vieux navigateur */
    }
  }

  // Réglage changé dans un autre onglet (le portail ouvert à côté, par ex.).
  window.addEventListener('storage', function (e) {
    if (!e.key) return;
    if (e.key === 'portail.prefs') state.prefs = assign({}, DEFAULT_PREFS, read('portail.prefs', {}));
    else if (e.key === 'portail.profil') state.profil = read('portail.profil', null);
    else if (e.key === 'portail.apps') state.apps = read('portail.apps', null);
    else if (e.key === 'portail.masquees') state.masquees = read('portail.masquees', []);
    else if (e.key === 'diay.auth') {
      if (!session()) state.profil = null;
      else if (!passive) refresh();
    } else return;
    changed();
  });
  if (mq) {
    var onScheme = function () {
      if (state.prefs.theme !== 'clair' && state.prefs.theme !== 'sombre') changed();
    };
    if (mq.addEventListener) mq.addEventListener('change', onScheme);
    else if (mq.addListener) mq.addListener(onScheme);
  }
  // Retour sur la page (réglage changé sur un autre appareil entre-temps).
  var lastRefresh = 0;
  document.addEventListener('visibilitychange', function () {
    if (!passive && document.visibilityState === 'visible' && Date.now() - lastRefresh > 30000) {
      lastRefresh = Date.now();
      refresh();
    }
  });

  /* ---------- API publique ---------- */

  function emailName() {
    var s = session();
    var email = s && s.user && s.user.email;
    return email ? email.split('@')[0] : '';
  }

  var api = {
    version: 1,
    app: appId,
    get prefs() {
      return assign({}, state.prefs);
    },
    get profil() {
      return state.profil ? assign({}, state.profil) : null;
    },
    get apps() {
      return (state.apps || FALLBACK_APPS).slice();
    },
    get masquees() {
      return state.masquees.slice();
    },
    dark: isDark,
    signedIn: function () {
      return !!session();
    },
    displayName: function () {
      var p = state.profil;
      return (p && ((p.surnom || '').trim() || (p.prenom || '').trim())) || emailName();
    },
    snapshot: function () {
      return {
        prefs: api.prefs,
        profil: api.profil,
        name: api.displayName(),
        avatar: (state.profil && state.profil.avatar) || '',
        dark: isDark(),
        apps: api.apps,
        masquees: api.masquees,
      };
    },
    onChange: function (fn) {
      listeners.push(fn);
      return function () {
        listeners = listeners.filter(function (l) {
          return l !== fn;
        });
      };
    },
    loginUrl: function (retour) {
      var back = retour || location.pathname + location.search + location.hash;
      return '/?retour=' + encodeURIComponent(back);
    },
    login: function (retour) {
      location.assign(api.loginUrl(retour));
    },
    refresh: refresh,
    /** Affiche la barre dans un élément (appli intégrée au portail). Renvoie de quoi la retirer. */
    mountBar: function (parent, id) {
      if (id) appId = id;
      // Le portail vient peut-être de mettre à jour ses copies dans cet onglet.
      state.prefs = assign({}, DEFAULT_PREFS, read('portail.prefs', {}));
      state.profil = read('portail.profil', state.profil);
      state.apps = read('portail.apps', state.apps);
      state.masquees = read('portail.masquees', state.masquees);
      unmountBar();
      barTarget = parent;
      mountBar();
      if (!state.apps || !state.profil) refresh();
      return unmountBar;
    },
  };
  window.Ateliers = api;

  /* ---------- Barre « Nido » ---------- */

  var ICONS = {
    grid: '<rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/>',
    back: '<path d="M15 18l-6-6 6-6"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    mecanique: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
    menuiserie: '<path d="M15 12l-8.4 8.4a2.1 2.1 0 0 1-3-3L12 9"/><path d="M17.6 15L22 10.6"/><path d="M20.9 11.7l-1.6-1.6a2 2 0 0 1-.6-1.4V7.4L16.4 5a6 6 0 0 0-4.2-1.8H9l1 .9A6 6 0 0 1 12 8.6V10l2 2h1.2a2 2 0 0 1 1.4.6l1.6 1.6"/>',
    anglais: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
  };
  function icon(name, size) {
    var s = size || 20;
    return (
      '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (ICONS[name] || '') +
      '</svg>'
    );
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function safeHref(a) {
    var h = String(a || '/');
    return h.charAt(0) === '/' && h.charAt(1) !== '/' ? h : /^https:\/\//.test(h) ? h : '/';
  }
  function appTile(a, size) {
    var color = /^#[0-9a-f]{6}$/i.test(a.couleur || '') ? a.couleur : 'var(--a-accent, #6d5efc)';
    var inner = ICONS[a.id] ? icon(a.id, Math.round(size * 0.58)) : '<span style="font-size:' + Math.round(size * 0.6) + 'px">' + esc(a.icone) + '</span>';
    return '<span class="tile" style="--c:' + color + ';width:' + size + 'px;height:' + size + 'px">' + inner + '</span>';
  }

  var BAR_CSS =
    ':host{all:initial;display:block;position:sticky;top:0;z-index:2147483000;font-family:var(--a-font,system-ui,sans-serif);-webkit-font-smoothing:antialiased}' +
    '.bar{box-sizing:border-box;display:flex;align-items:center;gap:6px;min-height:var(--a-bar-h,52px);padding:env(safe-area-inset-top) max(10px,env(safe-area-inset-right)) 0 max(10px,env(safe-area-inset-left));background:var(--a-glass,rgba(255,255,255,.78));-webkit-backdrop-filter:saturate(180%) blur(18px);backdrop-filter:saturate(180%) blur(18px);border-bottom:1px solid var(--a-line,rgba(0,0,0,.09));color:var(--a-ink,#111118)}' +
    'a,button{all:unset;box-sizing:border-box;cursor:pointer;display:inline-flex;align-items:center;gap:8px;border-radius:12px;min-height:40px;padding:0 10px;color:inherit;font-size:15px;font-weight:600;letter-spacing:-.01em;-webkit-tap-highlight-color:transparent}' +
    'a:hover,button:hover{background:var(--a-fill,rgba(0,0,0,.05))}' +
    'a:focus-visible,button:focus-visible{outline:2px solid var(--a-accent,#6d5efc);outline-offset:1px}' +
    '.home{padding-left:6px;color:var(--a-muted,#6b6b7b);font-weight:550}' +
    '.home .logo{width:26px;height:26px;flex:none;display:block}' +
    '.sep{width:1px;height:22px;background:var(--a-line,rgba(0,0,0,.09));margin:0 2px}' +
    '.current{font-size:16px;font-weight:650;min-width:0}.current span.n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.tile{display:inline-grid;place-items:center;flex:none;border-radius:8px;color:#fff;background:var(--c)}' +
    '.sp{flex:1}' +
    '.me{padding:0 6px 0 6px}.avatar{display:inline-grid;place-items:center;width:32px;height:32px;border-radius:50%;background:var(--a-accent-soft,rgba(109,94,252,.14));color:var(--a-accent,#6d5efc);font-size:17px;font-weight:700}' +
    '.me .n{max-width:16ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
    '.menu{position:absolute;right:max(10px,env(safe-area-inset-right));top:calc(100% + 6px);min-width:260px;max-width:calc(100vw - 20px);padding:6px;border-radius:16px;background:var(--a-surface,#fff);border:1px solid var(--a-line,rgba(0,0,0,.09));box-shadow:var(--a-shadow-hi,0 24px 48px -12px rgba(0,0,0,.2));display:none;flex-direction:column;gap:2px}' +
    '.menu.open{display:flex}.menu a{min-height:48px;padding:6px 10px;font-weight:600}.menu small{display:block;color:var(--a-muted,#6b6b7b);font-weight:450;font-size:13px}' +
    '.menu a[aria-current]{background:var(--a-accent-soft,rgba(109,94,252,.14))}' +
    '.menu hr{border:0;border-top:1px solid var(--a-line,rgba(0,0,0,.09));margin:4px 6px}' +
    '@media (max-width:640px){.home .t,.me .n{display:none}.current{font-size:15px}}' +
    '@media print{:host{display:none}}';

  var host = null;
  var shadow = null;
  var menuOpen = false;

  function currentApp() {
    var list = api.apps;
    for (var i = 0; i < list.length; i++) if (list[i].id === appId) return list[i];
    for (var j = 0; j < FALLBACK_APPS.length; j++) if (FALLBACK_APPS[j].id === appId) return FALLBACK_APPS[j];
    return null;
  }

  function renderBar() {
    if (!shadow) return;
    var app = currentApp();
    var others = api.apps.filter(function (a) {
      return state.masquees.indexOf(a.id) < 0;
    });
    var name = api.displayName();
    var avatar = (state.profil && state.profil.avatar) || (name ? name.charAt(0).toUpperCase() : '?');
    shadow.innerHTML =
      '<style>' + BAR_CSS + '</style>' +
      '<nav class="bar" aria-label="Nido">' +
      '<a class="home" href="/" title="Accueil Nido" aria-label="Accueil Nido">' + (sansFleche ? '' : icon('back', 18)) + '<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="12" cy="12.6" rx="4.4" ry="5.6" fill="#f6c46a"/><ellipse cx="19.4" cy="11.8" rx="4.4" ry="5.8" fill="#ffe3ad"/><path d="M2.5 15.2H29.5Q29.5 27.5 16 27.5Q2.5 27.5 2.5 15.2Z" style="fill:var(--a-accent,#6d5efc)"/><g fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".6"><path d="M4.6 18.6Q16 22.6 27.4 18.6"/><path d="M7 22.4Q16 25.6 25 22.4"/></g><g stroke-width="1.8" stroke-linecap="round" style="stroke:var(--a-accent,#6d5efc)"><path d="M3.2 15.4L.8 13.4"/><path d="M28.8 15.4L31.2 13.2"/></g></svg><span class="t">Nido</span></a>' +
      (app ? '<span class="sep" aria-hidden="true"></span><a class="current" href="' + esc(safeHref(app.adresse)) + '" aria-current="page">' + appTile(app, 26) + '<span class="n">' + esc(app.nom) + '</span></a>' : '') +
      '<span class="sp"></span>' +
      '<button class="switch" type="button" aria-haspopup="true" aria-expanded="' + (menuOpen ? 'true' : 'false') + '" title="Changer d\u2019appli" aria-label="Changer d\u2019appli">' + icon('grid', 20) + '</button>' +
      (session() ? '<a class="me" href="/#reglages" title="Mon profil et mes réglages"><span class="avatar">' + esc(avatar) + '</span><span class="n">' + esc(name) + '</span></a>' : '<a class="me" href="' + esc(api.loginUrl()) + '">Se connecter</a>') +
      '<div class="menu' + (menuOpen ? ' open' : '') + '" role="menu">' +
      '<a role="menuitem" href="/">' + icon('grid', 22) + '<span>Nido<small>Toutes mes applis</small></span></a><hr>' +
      others
        .map(function (a) {
          return '<a role="menuitem" href="' + esc(safeHref(a.adresse)) + '"' + (a.id === appId ? ' aria-current="page"' : '') + '>' + appTile(a, 32) + '<span>' + esc(a.nom) + '<small>' + esc(a.atelier || '') + '</small></span></a>';
        })
        .join('') +
      '</div></nav>';
    var btn = shadow.querySelector('.switch');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      menuOpen = !menuOpen;
      renderBar();
      if (menuOpen) {
        var first = shadow.querySelector('.menu a');
        if (first) first.focus();
      }
    });
  }

  function closeMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    renderBar();
  }
  document.addEventListener('click', closeMenu);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeMenu();
  });

  function unmountBar() {
    if (!host) return;
    host.remove();
    host = null;
    shadow = null;
    menuOpen = false;
    document.documentElement.classList.remove('a-has-bar');
  }

  function mountBar() {
    if (!barTarget || host) return;
    var parent = typeof barTarget !== 'string' ? barTarget : barTarget === 'body' ? document.body : document.querySelector(barTarget);
    if (!parent) return;
    host = document.createElement('ateliers-bar');
    host.addEventListener('click', function (e) {
      e.stopPropagation();
    });
    shadow = host.attachShadow({ mode: 'open' });
    parent.insertBefore(host, parent.firstChild);
    document.documentElement.classList.add('a-has-bar');
    renderBar();
  }

  /* ---------- Présence (temps passé dans les applis, vu par l'admin) ---------- */

  function startPresence() {
    if (!appId || document.querySelector('script[src="/portail-presence.js"]')) return;
    var s = document.createElement('script');
    s.src = '/portail-presence.js';
    s.defer = true;
    s.setAttribute('data-app', appId);
    s.onerror = function () {
      s.remove();
    };
    document.head.appendChild(s);
  }

  /* ---------- Porte blindée (voir la migration porte_blindee) ---------- */
  // La porte de Nido s'ouvre avec la clé de l'appareil (Face ID…) sur le portail. Dans une sous-appli,
  // le kit la garde ouverte tant qu'on s'en sert, et renvoie au portail (verrou, puis retour ici)
  // après le délai sans activité ou 30 s en arrière-plan.
  var porte = { delai: 5, derniere: Date.now(), prolongee: 0, cacheeLe: null, finie: false };

  function porteRpc(nom) {
    var s = session();
    if (!sessionValid(s)) return Promise.resolve(undefined);
    return fetch(SB_URL + '/rest/v1/rpc/' + nom, {
      method: 'POST',
      headers: { apikey: SB_KEY, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}',
    }).then(function (r) {
      if (r.status === 404) return undefined; // base pas encore à jour : on ne verrouille rien
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  function verrouiller(fermer) {
    if (porte.finie) return;
    porte.finie = true;
    var aller = function () { api.login(); };
    if (fermer) porteRpc('nido_porte_fermer').then(aller, aller);
    else aller();
  }

  function prolonger() {
    porte.prolongee = Date.now();
    return porteRpc('nido_porte_prolonger').then(function (jusqua) {
      if (jusqua === null) verrouiller(false);
    }, function () {});
  }

  function surveillerPorte() {
    if (passive || !session()) return;
    porteRpc('nido_porte_delai').then(function (d) {
      if (typeof d === 'number') porte.delai = d;
    }, function () {});
    prolonger();
    ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach(function (e) {
      window.addEventListener(e, function () { porte.derniere = Date.now(); }, { passive: true, capture: true });
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) porte.cacheeLe = Date.now();
      else if (porte.cacheeLe !== null) {
        var absent = Date.now() - porte.cacheeLe;
        porte.cacheeLe = null;
        if (absent > 30000) verrouiller(true);
        else prolonger();
      }
    });
    setInterval(function () {
      if (porte.finie || document.hidden || !session()) return;
      var t = Date.now();
      if (t - porte.derniere >= porte.delai * 60000) return verrouiller(true);
      if (porte.derniere > porte.prolongee && t - porte.prolongee >= 60000) prolonger();
    }, 15000);
  }

  /* ---------- Démarrage ---------- */

  applyTheme();
  blockGestures();
  function boot() {
    if (barTarget) mountBar();
    if (barTarget) startPresence();
    lastRefresh = Date.now();
    if (!passive) refresh();
    surveillerPorte();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
