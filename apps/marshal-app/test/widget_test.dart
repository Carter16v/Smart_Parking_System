import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intellipark_marshal/app/app.dart';

void main() {
  testWidgets('shows marshal login screen by default', (WidgetTester tester) async {
    await tester.pumpWidget(const ProviderScope(child: MarshalApp()));
    await tester.pumpAndSettle();

    expect(find.text('Marshal Sign In'), findsOneWidget);
  });
}
