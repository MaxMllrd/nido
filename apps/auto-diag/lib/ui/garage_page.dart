import 'package:flutter/material.dart';

import '../app_state.dart';
import '../data/car_look.dart';
import 'car_picture.dart';
import 'vehicle_page.dart';

/// « Mon garage » : la liste des véhicules à gauche, la fiche du véhicule
/// sélectionné à droite.
class GaragePage extends StatelessWidget {
  const GaragePage({super.key, required this.state});
  final AppState state;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final garage = state.garage;
    final selected = garage.selected;
    // Téléphone : la liste des véhicules est dans le menu en haut de l'écran.
    final narrow = MediaQuery.sizeOf(context).width < 760;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!narrow) SizedBox(
          width: 260,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 16, 8, 8),
                child: Row(children: [
                  Expanded(child: Text('Mon garage', style: theme.textTheme.titleLarge)),
                  IconButton.filledTonal(
                    tooltip: 'Ajouter un véhicule',
                    onPressed: state.addVehicle,
                    icon: const Icon(Icons.add),
                  ),
                ]),
              ),
              Expanded(
                child: garage.vehicles.isEmpty
                    ? const Padding(
                        padding: EdgeInsets.all(16),
                        child: Text('Aucun véhicule. Clique sur + pour en ajouter un.'),
                      )
                    : ListView(
                        children: [
                          for (final v in garage.vehicles)
                            ListTile(
                              selected: v.id == selected?.id,
                              selectedTileColor: theme.colorScheme.secondaryContainer,
                              leading: SizedBox(
                                width: 64,
                                child: v.isMoto
                                    ? MotoPicture(color: Color(v.color ?? defaultCarColor), height: 32)
                                    : CarPicture(
                                        style: bodyStyleFor(v.bodyStyle, v.make, v.model),
                                        color: Color(v.color ?? defaultCarColor),
                                        height: 28,
                                      ),
                              ),
                              title: Text(v.label, maxLines: 1, overflow: TextOverflow.ellipsis),
                              subtitle: Text(
                                [if (v.plate.isNotEmpty) v.plate, if (v.mileage != null) '${v.mileage} km'].join(' · '),
                              ),
                              onTap: () => state.selectVehicle(v.id),
                            ),
                        ],
                      ),
              ),
            ],
          ),
        ),
        if (!narrow) const VerticalDivider(width: 1),
        Expanded(
          child: selected == null
              ? Center(
                  child: FilledButton.icon(
                    onPressed: state.addVehicle,
                    icon: const Icon(Icons.add),
                    label: const Text('Ajouter mon premier véhicule'),
                  ),
                )
              : Column(children: [
                  if (state.identifyInfo != null)
                    MaterialBanner(
                      leading: const Icon(Icons.sync),
                      content: Text(state.identifyInfo!),
                      actions: [
                        TextButton(
                          onPressed: state.dismissIdentifyInfo,
                          child: const Text('OK'),
                        ),
                      ],
                    ),
                  Expanded(
                    child: VehicleForm(
                      key: ValueKey('${selected.id}-${state.garageRevision}'),
                      state: state,
                      vehicle: selected,
                    ),
                  ),
                ]),
        ),
      ],
    );
  }
}
