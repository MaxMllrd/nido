import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../ai/net.dart';

/// Une appli du site « Mes ateliers » (liste partagée : /ateliers.json).
class Atelier {
  const Atelier(this.id, this.nom, this.atelier, this.adresse, this.icone);
  final String id;
  final String nom;
  final String atelier;
  final String adresse;
  final String icone;
}

/// Liste de secours si /ateliers.json ne répond pas.
const _defaut = [Atelier('menuiserie', 'dIAy', 'Atelier menuiserie', '/#menuiserie', '🪚')];

/// Version en ligne : bouton en haut à gauche pour revenir au menu des
/// ateliers ou passer directement à une autre appli.
class AppsMenu extends StatefulWidget {
  const AppsMenu({super.key});

  @override
  State<AppsMenu> createState() => _AppsMenuState();
}

class _AppsMenuState extends State<AppsMenu> {
  List<Atelier> _apps = _defaut;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final (status, body) = await httpGet(Uri.base.resolve('/ateliers.json'), const {});
      if (status != 200) return;
      final list = [
        for (final a in jsonDecode(body) as List)
          Atelier('${a['id']}', '${a['nom']}', '${a['atelier']}', '${a['adresse']}', '${a['icone'] ?? ''}'),
      ].where((a) => a.id != 'mecanique').toList();
      if (mounted) setState(() => _apps = list);
    } catch (_) {}
  }

  void _open(String adresse) => launchUrl(Uri.base.resolve(adresse), webOnlyWindowName: '_self');

  @override
  Widget build(BuildContext context) {
    return PopupMenuButton<String>(
      tooltip: 'Mes ateliers',
      icon: const Icon(Icons.apps),
      onSelected: _open,
      itemBuilder: (context) => [
        const PopupMenuItem(
          value: '/',
          child: ListTile(leading: Icon(Icons.home_outlined), title: Text('Mes ateliers'), subtitle: Text('Menu des applis')),
        ),
        const PopupMenuDivider(),
        for (final a in _apps)
          PopupMenuItem(
            value: a.adresse,
            child: ListTile(
              leading: Text(a.icone, style: const TextStyle(fontSize: 22)),
              title: Text(a.nom),
              subtitle: Text(a.atelier),
            ),
          ),
      ],
    );
  }
}
