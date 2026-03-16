import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../auth/state/auth_state.dart';
import '../../../../core/storage/auth_session_store.dart';
import '../../../../core/widgets/marshal_bottom_nav_bar.dart';

class MarshalSettingsPage extends ConsumerWidget {
  const MarshalSettingsPage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Scaffold(
      backgroundColor: const Color(0xFFF4F5F8),
      appBar: AppBar(title: const Text('Settings')),
      bottomNavigationBar: const MarshalBottomNavBar(currentIndex: 4),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            child: const ListTile(
              leading: Icon(Icons.verified_user_outlined),
              title: Text('Marshal account'),
              subtitle: Text('You are signed in and connected to IntelliPark API.'),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            child: ListTile(
              leading: const Icon(Icons.logout_rounded),
              title: const Text('Log out'),
              subtitle: const Text('Sign out of marshal app on this device'),
              onTap: () async {
                await AuthSessionStore().clear();
                ref.read(authTokenProvider.notifier).state = null;
                ref.read(authUserIdProvider.notifier).state = null;
                if (!context.mounted) return;
                context.go('/login');
              },
            ),
          ),
        ],
      ),
    );
  }
}
