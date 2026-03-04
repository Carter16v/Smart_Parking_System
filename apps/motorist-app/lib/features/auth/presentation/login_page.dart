import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:dio/dio.dart';
import 'dart:convert';
import '../../../core/config/env.dart';
import 'auth_controller.dart';

class LoginPage extends ConsumerStatefulWidget {
  const LoginPage({super.key});

  @override
  ConsumerState<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends ConsumerState<LoginPage> {
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  bool _submitting = false;
  bool _obscurePassword = true;
  bool _rememberMe = true;
  String _error = '';

  @override
  void dispose() {
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() {
      _submitting = true;
      _error = '';
    });
    try {
      final response = await ref.read(authControllerProvider.notifier).login(
            email: _emailCtrl.text.trim(),
            password: _passwordCtrl.text,
          );
      final pretty = const JsonEncoder.withIndent('  ').convert(response);
      debugPrint('LOGIN_SUCCESS_RESPONSE: $pretty');
    } on DioException catch (e) {
      final data = e.response?.data;
      final apiError = data is Map<String, dynamic> ? (data['error'] as String?) : null;
      final response = {
        'statusCode': e.response?.statusCode,
        'type': e.type.name,
        'apiBaseUrl': AppEnv.apiBaseUrl,
        'data': data,
      };
      final pretty = const JsonEncoder.withIndent('  ').convert(response);
      debugPrint('LOGIN_ERROR_RESPONSE: $pretty');
      if (apiError != null && apiError.isNotEmpty) {
        setState(() => _error = apiError);
      } else if (e.type == DioExceptionType.connectionError ||
          e.type == DioExceptionType.connectionTimeout) {
        setState(
          () => _error =
              'Cannot reach API at ${AppEnv.apiBaseUrl}. Check phone/network API URL.',
        );
      } else {
        setState(() => _error = 'Invalid credentials or API unreachable.');
      }
    } catch (_) {
      setState(() => _error = 'Invalid credentials or API unreachable.');
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    const subtleFieldFill = Color(0xFFF8FAFC);
    const subtleBorder = Color(0xFFE5E7EB);
    return Scaffold(
      backgroundColor: const Color(0xFFF3F4F6),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) => Stack(
            children: [
              Positioned(
                top: -120,
                left: -80,
                child: Container(
                  width: 200,
                  height: 200,
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.06),
                    shape: BoxShape.circle,
                  ),
                ),
              ),
              Positioned(
                top: 40,
                right: -60,
                child: Container(
                  width: 100,
                  height: 100,
                  decoration: BoxDecoration(
                    color: Colors.black.withValues(alpha: 0.04),
                    shape: BoxShape.circle,
                  ),
                ),
              ),
              SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    minHeight: constraints.maxHeight > 40 ? constraints.maxHeight - 40 : 0,
                  ),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 430),
                      child: TweenAnimationBuilder<double>(
                        tween: Tween(begin: 0, end: 1),
                        duration: const Duration(milliseconds: 650),
                        curve: Curves.easeOutCubic,
                        builder: (context, value, child) => Opacity(
                          opacity: value,
                          child: Transform.translate(
                            offset: Offset(0, (1 - value) * 22),
                            child: child,
                          ),
                        ),
                        child: Column(
                          mainAxisAlignment: MainAxisAlignment.center,
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Center(
                              child: Container(
                                width: 108,
                                height: 108,
                                decoration: BoxDecoration(
                                  color: Colors.white,
                                  borderRadius: BorderRadius.circular(30),
                                  border: Border.all(color: subtleBorder),
                                  boxShadow: const [
                                    BoxShadow(
                                      color: Color(0x14000000),
                                      blurRadius: 22,
                                      offset: Offset(0, 10),
                                    ),
                                  ],
                                ),
                                child: ClipRRect(
                                  borderRadius: BorderRadius.circular(24),
                                  child: Image.asset(
                                    'assets/images/logo.png',
                                    fit: BoxFit.contain,
                                    errorBuilder: (context, error, stackTrace) {
                                      return const Icon(
                                        Icons.local_parking_rounded,
                                        size: 50,
                                        color: Colors.black,
                                      );
                                    },
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 16),
                            Text(
                              'Welcome Back',
                              style: Theme.of(context).textTheme.headlineMedium?.copyWith(
                                    fontWeight: FontWeight.w700,
                                    letterSpacing: -0.2,
                                  ),
                              textAlign: TextAlign.center,
                            ),
                            const SizedBox(height: 6),
                            Text(
                              'Sign in to continue your parking session',
                              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                                    color: Theme.of(context).colorScheme.onSurfaceVariant,
                                  ),
                              textAlign: TextAlign.center,
                            ),
                            const SizedBox(height: 20),
                            Card(
                              elevation: 10,
                              shadowColor: const Color(0x16000000),
                              shape: RoundedRectangleBorder(
                                borderRadius: BorderRadius.circular(24),
                              ),
                              child: Padding(
                                padding: const EdgeInsets.all(18),
                                child: AutofillGroup(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.stretch,
                                    children: [
                                      TextField(
                                        controller: _emailCtrl,
                                        keyboardType: TextInputType.emailAddress,
                                        textInputAction: TextInputAction.next,
                                        autofillHints: const [
                                          AutofillHints.username,
                                          AutofillHints.email,
                                        ],
                                        decoration: InputDecoration(
                                          labelText: 'Email',
                                          hintText: 'you@example.com',
                                          prefixIcon: const Icon(Icons.mail_outline_rounded),
                                          filled: true,
                                          fillColor: subtleFieldFill,
                                          enabledBorder: OutlineInputBorder(
                                            borderRadius: BorderRadius.circular(14),
                                            borderSide: const BorderSide(color: subtleBorder),
                                          ),
                                          focusedBorder: OutlineInputBorder(
                                            borderRadius: BorderRadius.circular(14),
                                            borderSide: const BorderSide(
                                              color: Colors.black,
                                              width: 1.4,
                                            ),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(height: 12),
                                      TextField(
                                        controller: _passwordCtrl,
                                        obscureText: _obscurePassword,
                                        textInputAction: TextInputAction.done,
                                        autofillHints: const [AutofillHints.password],
                                        onSubmitted: (_) => _submitting ? null : _submit(),
                                        decoration: InputDecoration(
                                          labelText: 'Password',
                                          prefixIcon: const Icon(Icons.lock_outline_rounded),
                                          filled: true,
                                          fillColor: subtleFieldFill,
                                          enabledBorder: OutlineInputBorder(
                                            borderRadius: BorderRadius.circular(14),
                                            borderSide: const BorderSide(color: subtleBorder),
                                          ),
                                          focusedBorder: OutlineInputBorder(
                                            borderRadius: BorderRadius.circular(14),
                                            borderSide: const BorderSide(
                                              color: Colors.black,
                                              width: 1.4,
                                            ),
                                          ),
                                          suffixIcon: IconButton(
                                            onPressed: () =>
                                                setState(() => _obscurePassword = !_obscurePassword),
                                            icon: Icon(
                                              _obscurePassword
                                                  ? Icons.visibility_off_outlined
                                                  : Icons.visibility_outlined,
                                            ),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(height: 8),
                                      Row(
                                        children: [
                                          Transform.scale(
                                            scale: 0.92,
                                            child: Checkbox(
                                              value: _rememberMe,
                                              onChanged: _submitting
                                                  ? null
                                                  : (v) =>
                                                      setState(() => _rememberMe = v ?? true),
                                            ),
                                          ),
                                          const Text('Remember me'),
                                          const Spacer(),
                                          TextButton(
                                            onPressed: _submitting
                                                ? null
                                                : () => context.go('/forgot-password'),
                                            child: const Text('Forgot password?'),
                                          ),
                                        ],
                                      ),
                                      AnimatedSwitcher(
                                        duration: const Duration(milliseconds: 220),
                                        child: _error.isEmpty
                                            ? const SizedBox(height: 0)
                                            : Container(
                                                margin: const EdgeInsets.only(top: 4),
                                                padding: const EdgeInsets.all(10),
                                                decoration: BoxDecoration(
                                                  color: const Color(0xFFFFF1F2),
                                                  borderRadius: BorderRadius.circular(12),
                                                  border: Border.all(
                                                    color: const Color(0xFFFECACA),
                                                  ),
                                                ),
                                                child: Text(
                                                  _error,
                                                  style: const TextStyle(
                                                    color: Color(0xFF991B1B),
                                                  ),
                                                ),
                                              ),
                                      ),
                                      const SizedBox(height: 14),
                                      FilledButton(
                                        style: FilledButton.styleFrom(
                                          backgroundColor: Colors.black,
                                          foregroundColor: Colors.white,
                                          padding: const EdgeInsets.symmetric(vertical: 14),
                                          shape: RoundedRectangleBorder(
                                            borderRadius: BorderRadius.circular(14),
                                          ),
                                        ),
                                        onPressed: _submitting ? null : _submit,
                                        child: Row(
                                          mainAxisAlignment: MainAxisAlignment.center,
                                          children: [
                                            if (_submitting)
                                              const SizedBox(
                                                width: 16,
                                                height: 16,
                                                child: CircularProgressIndicator(strokeWidth: 2),
                                              )
                                            else
                                              const Icon(Icons.login_rounded, size: 18),
                                            const SizedBox(width: 8),
                                            Text(_submitting ? 'Signing in...' : 'Sign in'),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: 12),
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Text(
                                  "Don't have an account?",
                                  style: Theme.of(context).textTheme.bodyMedium,
                                ),
                                TextButton(
                                  onPressed: _submitting ? null : () => context.go('/register'),
                                  child: const Text('Create one'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
