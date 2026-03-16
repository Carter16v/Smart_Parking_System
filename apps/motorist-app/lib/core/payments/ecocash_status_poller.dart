import 'package:dio/dio.dart';

Future<Map<String, dynamic>> waitForEcoCashStatus({
  required Dio dio,
  required String paymentRef,
  Duration timeout = const Duration(minutes: 2),
  Duration interval = const Duration(seconds: 4),
}) async {
  final startedAt = DateTime.now();

  while (DateTime.now().difference(startedAt) < timeout) {
    try {
      final res = await dio.get<Map<String, dynamic>>('/api/payments/status/$paymentRef');
      final body = res.data ?? const <String, dynamic>{};
      final status = (body['status'] ?? '').toString().toUpperCase();
      if (status == 'SUCCESS' || status == 'FAILED') {
        return body;
      }
    } catch (_) {
      // Ignore transient errors and continue polling until timeout.
    }
    await Future<void>.delayed(interval);
  }

  return <String, dynamic>{
    'paymentRef': paymentRef,
    'status': 'PENDING',
  };
}
