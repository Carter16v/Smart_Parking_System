import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_stripe/flutter_stripe.dart';
import 'core/config/env.dart';
import 'core/notifications/local_notifications_service.dart';
import 'app/app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (AppEnv.stripePublishableKey.isNotEmpty) {
    Stripe.publishableKey = AppEnv.stripePublishableKey;
    Stripe.merchantIdentifier = 'merchant.intellipark.motorist';
    Stripe.instance.applySettings();
  }
  await LocalNotificationsService.init();
  runApp(const ProviderScope(child: IntelliParkMotoristApp()));
}
