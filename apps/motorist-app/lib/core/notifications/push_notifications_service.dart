import 'package:dio/dio.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

Future<void> _firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    await Firebase.initializeApp();
  } catch (_) {}
}

class PushNotificationsService {
  PushNotificationsService._();

  static bool _initialized = false;
  static final FlutterLocalNotificationsPlugin _localPlugin =
      FlutterLocalNotificationsPlugin();
  static String? _lastToken;

  static Future<void> init() async {
    if (_initialized || kIsWeb) return;
    try {
      await Firebase.initializeApp();
      FirebaseMessaging.onBackgroundMessage(_firebaseMessagingBackgroundHandler);
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
        provisional: false,
      );

      const androidSettings = AndroidInitializationSettings('@mipmap/ic_launcher');
      const settings = InitializationSettings(android: androidSettings);
      await _localPlugin.initialize(settings: settings);

      FirebaseMessaging.onMessage.listen((message) async {
        final title = message.notification?.title ?? 'Notification';
        final body = message.notification?.body ?? '';
        const details = NotificationDetails(
          android: AndroidNotificationDetails(
            'motorist_alerts',
            'Motorist Alerts',
            channelDescription: 'Session and reservation alerts',
            importance: Importance.high,
            priority: Priority.high,
          ),
        );
        await _localPlugin.show(
          id: 606,
          title: title,
          body: body,
          notificationDetails: details,
        );
      });

      _initialized = true;
    } catch (_) {
      // Firebase is optional in local/dev setups.
      _initialized = false;
    }
  }

  static Future<void> syncDeviceToken({
    required Dio dio,
    String platform = 'android',
  }) async {
    if (kIsWeb) return;
    if (!_initialized) {
      await init();
      if (!_initialized) return;
    }
    try {
      final token = await FirebaseMessaging.instance.getToken();
      if (token == null || token.isEmpty) return;
      if (_lastToken == token) return;
      await dio.post<Map<String, dynamic>>(
        '/api/notifications/device-token',
        data: {
          'token': token,
          'platform': platform,
        },
      );
      _lastToken = token;
      FirebaseMessaging.instance.onTokenRefresh.listen((newToken) async {
        if (newToken.isEmpty) return;
        try {
          await dio.post<Map<String, dynamic>>(
            '/api/notifications/device-token',
            data: {
              'token': newToken,
              'platform': platform,
            },
          );
          _lastToken = newToken;
        } catch (_) {}
      });
    } catch (_) {}
  }

  static Future<void> unregisterToken(Dio dio) async {
    if (!_initialized || kIsWeb) return;
    try {
      final token = await FirebaseMessaging.instance.getToken();
      if (token == null || token.isEmpty) return;
      await dio.delete<Map<String, dynamic>>(
        '/api/notifications/device-token',
        data: {'token': token},
      );
      _lastToken = null;
    } catch (_) {}
  }
}
