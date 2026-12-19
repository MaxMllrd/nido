import 'package:shared_preferences/shared_preferences.dart';

import 'storage.dart';
import 'vehicle.dart';

/// Les véhicules de l'utilisateur, sauvegardés dans Documents\AutoDiag\garage.json.
class Garage {
  static const fileName = 'garage.json';

  List<Vehicle> vehicles = [];
  String? selectedId;

  Vehicle? get selected {
    for (final v in vehicles) {
      if (v.id == selectedId) return v;
    }
    return vehicles.isEmpty ? null : vehicles.first;
  }

  Future<void> load() async {
    final data = await AppStorage.readJson(fileName);
    if (data is Map) {
      vehicles = [for (final v in (data['vehicles'] as List? ?? const [])) Vehicle.fromJson(v as Map<String, dynamic>)];
      selectedId = data['selected'] as String?;
    }
    if (vehicles.isEmpty) {
      // Ancienne version : un seul véhicule dans les réglages.
      try {
        final prefs = await SharedPreferences.getInstance();
        final old = prefs.getString('vehicle');
        if (old != null) {
          final v = Vehicle.decode(old);
          if (!v.isEmpty) {
            vehicles = [v];
            selectedId = v.id;
            await save();
          }
        }
      } catch (_) {}
    }
    selectedId ??= vehicles.isEmpty ? null : vehicles.first.id;
  }

  Future<void> save() async {
    try {
      await AppStorage.writeJson(fileName, {
        'selected': selectedId,
        'vehicles': [for (final v in vehicles) v.toJson()],
      });
    } catch (_) {}
  }

  Future<Vehicle> add([Vehicle? v]) async {
    final nv = v ?? Vehicle();
    vehicles.add(nv);
    selectedId = nv.id;
    await save();
    return nv;
  }

  Future<void> update(Vehicle v) async {
    final i = vehicles.indexWhere((x) => x.id == v.id);
    if (i >= 0) {
      vehicles[i] = v;
    } else {
      vehicles.add(v);
    }
    await save();
  }

  Future<void> remove(String id) async {
    vehicles.removeWhere((v) => v.id == id);
    if (selectedId == id) selectedId = vehicles.isEmpty ? null : vehicles.first.id;
    await save();
  }

  Future<void> select(String id) async {
    selectedId = id;
    await save();
  }
}
