import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../../core/config/env.dart';

class RoleSelectPage extends StatelessWidget {
  const RoleSelectPage({super.key});

  Future<void> _openMarshalApp(BuildContext context) async {
    final target = AppEnv.marshalAppUrl.trim();
    if (target.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Marshal app deep link is not configured.')),
      );
      return;
    }
    final uri = Uri.tryParse(target);
    if (uri == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Marshal app deep link is invalid.')),
      );
      return;
    }
    if (uri.scheme == 'http' || uri.scheme == 'https') {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Marshal app is configured as a website URL. Set MARSHAL_APP_URL to app deep link.'),
        ),
      );
      return;
    }
    final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!launched && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not open marshal app. Make sure it is installed.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 520),
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Image.asset(
                    'assets/images/logo.png',
                    height: 90,
                    fit: BoxFit.contain,
                  ),
                  const SizedBox(height: 14),
                  const Text(
                    'Choose account type',
                    style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 8),
                  const Text(
                    'Select where you want to continue.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Color(0xFF6B7280)),
                  ),
                  const SizedBox(height: 24),
                  Card(
                    child: ListTile(
                      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                      leading: const Icon(Icons.directions_car_outlined),
                      title: const Text('Motorist'),
                      subtitle: const Text('Login to start and manage parking sessions'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.go('/login'),
                    ),
                  ),
                  // Card(
                  //   child: ListTile(
                  //     contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  //     leading: const Icon(Icons.local_police_outlined),
                  //     title: const Text('Marshal'),
                  //     subtitle: const Text('Open marshal app for enforcement operations'),
                  //     trailing: const Icon(Icons.open_in_new),
                  //     onTap: () => _openMarshalApp(context),
                  //   ),
                  // ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
