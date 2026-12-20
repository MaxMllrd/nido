import 'dart:convert';
import 'dart:js_interop';
import 'dart:js_interop_unsafe';

import 'package:flutter/material.dart';
import 'package:web/web.dart' as web;

import 'portal_look.dart';

PortalLook readLook() {
  final storage = web.window.localStorage;
  final theme = storage.getItem('portail.theme');
  Color? accent;
  try {
    final prefs = jsonDecode(storage.getItem('portail.prefs') ?? '{}') as Map<String, dynamic>;
    final hex = '${prefs['accent'] ?? ''}';
    if (RegExp(r'^#[0-9a-fA-F]{6}$').hasMatch(hex)) accent = Color(int.parse('FF${hex.substring(1)}', radix: 16));
  } catch (_) {}
  final mode = switch (theme) {
    'sombre' => ThemeMode.dark,
    'clair' => ThemeMode.light,
    _ => ThemeMode.system,
  };
  return PortalLook(mode: mode, accent: accent);
}

void watchLook(void Function() onChange) {
  // Changement venu du kit (réglage relu dans Supabase) ou d'un autre onglet.
  web.window.addEventListener('ateliers:change', ((web.Event _) => onChange()).toJS);
  web.window.addEventListener('storage', ((web.Event _) => onChange()).toJS);
}

bool hasPortalBar() => web.document.querySelector('ateliers-bar') != null;

void openPortalLogin() {
  final kit = web.window.getProperty<JSObject?>('Ateliers'.toJS);
  if (kit != null) {
    kit.callMethod<JSAny?>('login'.toJS);
  } else {
    web.window.location.assign('/?retour=${Uri.encodeComponent('/mecanique/')}');
  }
}
