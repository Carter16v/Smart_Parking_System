import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/env.dart';

final dioProvider = Provider<Dio>((ref) {
  final dio = Dio(
    BaseOptions(
      baseUrl: AppEnv.apiBaseUrl,
      connectTimeout: const Duration(seconds: 20),
      receiveTimeout: const Duration(seconds: 20),
      headers: const {'Content-Type': 'application/json'},
    ),
  );
  dio.interceptors.add(ApiFallbackInterceptor(dio, AppEnv.apiBaseUrlCandidates));
  return dio;
});

class ApiFallbackInterceptor extends Interceptor {
  ApiFallbackInterceptor(this._dio, this._baseUrlCandidates);

  final Dio _dio;
  final List<String> _baseUrlCandidates;

  bool _isConnectionIssue(DioException err) {
    return err.type == DioExceptionType.connectionError ||
        err.type == DioExceptionType.connectionTimeout;
  }

  @override
  Future<void> onError(DioException err, ErrorInterceptorHandler handler) async {
    final req = err.requestOptions;
    final alreadyRetried = req.extra['fallbackRetried'] == true;
    if (!_isConnectionIssue(err) || alreadyRetried) {
      handler.next(err);
      return;
    }

    final currentBase = req.baseUrl;
    final alternatives = _baseUrlCandidates.where((c) => c != currentBase).toList();
    for (final base in alternatives) {
      try {
        final retried = await _dio.fetch<dynamic>(
          req.copyWith(
            baseUrl: base,
            extra: {
              ...req.extra,
              'fallbackRetried': true,
            },
          ),
        );
        _dio.options.baseUrl = base;
        handler.resolve(retried);
        return;
      } on DioException catch (retryErr) {
        if (!_isConnectionIssue(retryErr)) {
          handler.next(retryErr);
          return;
        }
      } catch (_) {
        // Ignore and try next candidate.
      }
    }

    handler.next(err);
  }
}
