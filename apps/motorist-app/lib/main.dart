import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/notifications/local_notifications_service.dart';
import 'core/notifications/push_notifications_service.dart';
import 'app/app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await LocalNotificationsService.init();
  await PushNotificationsService.init();
  runApp(const ProviderScope(child: IntelliParkMotoristApp()));
}
