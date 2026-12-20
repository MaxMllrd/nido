// flutter test tool/car_styles_test.dart --update-goldens
import 'package:auto_diag/data/car_look.dart';
import 'package:auto_diag/ui/car_picture.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  testWidgets('silhouettes', (tester) async {
    tester.view.physicalSize = const Size(1600, 900);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      debugShowCheckedModeBanner: false,
      home: Scaffold(
        body: Wrap(children: [
          for (final (i, b) in BodyStyle.values.indexed)
            SizedBox(width: 400, height: 220, child: Center(child: CarPicture(style: b, color: Color(carColors[(i * 2) % carColors.length].$2), height: 170))),
        ]),
      ),
    ));
    await expectLater(find.byType(Scaffold), matchesGoldenFile('shots/car_styles.png'));
  });
}
