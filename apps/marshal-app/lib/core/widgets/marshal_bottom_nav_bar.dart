import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

class MarshalBottomNavBar extends StatelessWidget {
  const MarshalBottomNavBar({
    required this.currentIndex,
    super.key,
  });

  final int currentIndex;
  static const _routes = <String>[
    '/home',
    '/sessions/active',
    '/record',
    '/queue',
    '/settings',
  ];

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Container(
        margin: const EdgeInsets.fromLTRB(12, 0, 12, 12),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(24),
          boxShadow: const [
            BoxShadow(
              color: Color(0x1A000000),
              blurRadius: 20,
              offset: Offset(0, 8),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(24),
          child: BottomNavigationBar(
            currentIndex: currentIndex,
            type: BottomNavigationBarType.fixed,
            backgroundColor: Colors.white,
            selectedItemColor: Colors.black,
            unselectedItemColor: const Color(0xFF6B7280),
            showUnselectedLabels: true,
            onTap: (index) {
              if (index == currentIndex) return;
              context.go(_routes[index]);
            },
            items: const [
              BottomNavigationBarItem(
                icon: Icon(Icons.dashboard_outlined),
                label: 'Dashboard',
              ),
              BottomNavigationBarItem(
                icon: Icon(Icons.local_parking_outlined),
                label: 'Session',
              ),
              BottomNavigationBarItem(
                icon: Icon(Icons.gavel_rounded),
                label: 'Record',
              ),
              BottomNavigationBarItem(
                icon: Icon(Icons.cloud_upload_outlined),
                label: 'Queue',
              ),
              BottomNavigationBarItem(
                icon: Icon(Icons.settings_outlined),
                label: 'Settings',
              ),
            ],
          ),
            ),
      ),
    );
  }
}
