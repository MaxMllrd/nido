import 'package:flutter/material.dart';

/// Gabarit commun des pages : titre, actions, puis deux colonnes sur grand
/// écran (contenu principal à gauche, informations annexes à droite), une
/// seule colonne sur petit écran.
class PageFrame extends StatelessWidget {
  const PageFrame({
    super.key,
    required this.title,
    this.subtitle,
    this.actions,
    this.error,
    required this.left,
    this.right = const [],
    this.footer,
    this.leftFlex = 3,
    this.rightFlex = 2,
  });

  final String title;
  final String? subtitle;
  final Widget? actions;
  final String? error;
  final List<Widget> left;
  final List<Widget> right;
  final String? footer;
  final int leftFlex;
  final int rightFlex;

  static const wideBreakpoint = 1100.0;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return LayoutBuilder(builder: (context, c) {
      final wide = c.maxWidth >= wideBreakpoint && right.isNotEmpty;
      final header = <Widget>[
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(title, style: theme.textTheme.headlineMedium),
          if (subtitle != null) ...[
            const SizedBox(width: 16),
            Flexible(
              child: Padding(
                padding: const EdgeInsets.only(bottom: 4),
                child: Text(subtitle!, style: theme.textTheme.titleMedium?.copyWith(color: theme.colorScheme.outline),
                    overflow: TextOverflow.ellipsis),
              ),
            ),
          ],
        ]),
        if (actions != null) ...[const SizedBox(height: 16), actions!],
        if (error != null) ...[
          const SizedBox(height: 16),
          Card(
            color: theme.colorScheme.errorContainer,
            child: Padding(padding: const EdgeInsets.all(12), child: Text(error!)),
          ),
        ],
        const SizedBox(height: 24),
      ];
      final body = wide
          ? Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(flex: leftFlex, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: left)),
              const SizedBox(width: 24),
              Expanded(flex: rightFlex, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: right)),
            ])
          : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [...left, const SizedBox(height: 16), ...right]);
      final pad = c.maxWidth < 600 ? 16.0 : 32.0;
      return SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(pad, pad * 0.75, pad, pad),
        child: Align(
          alignment: Alignment.topLeft,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 1600),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              ...header,
              body,
              if (footer != null) ...[
                const SizedBox(height: 24),
                Text(footer!, style: theme.textTheme.bodySmall),
              ],
            ]),
          ),
        ),
      );
    });
  }
}

/// Section titrée à l'intérieur d'une page.
class Section extends StatelessWidget {
  const Section({super.key, required this.title, this.subtitle, this.trailing, required this.children});
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 24),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text(title, style: theme.textTheme.titleLarge)),
          if (trailing != null) trailing!,
        ]),
        if (subtitle != null)
          Padding(
            padding: const EdgeInsets.only(top: 2),
            child: Text(subtitle!, style: theme.textTheme.bodySmall),
          ),
        const SizedBox(height: 8),
        ...children,
      ]),
    );
  }
}
