import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'desktop_language.dart';
import 'theme.dart';

class NativeCombatLayout extends StatefulWidget {
  const NativeCombatLayout({
    super.key,
    required this.actions,
    required this.dock,
    required this.workspace,
    required this.close,
  });

  final Widget actions, dock;
  final Widget? workspace;
  final VoidCallback close;

  @override
  State<NativeCombatLayout> createState() => _NativeCombatLayoutState();
}

class _NativeCombatLayoutState extends State<NativeCombatLayout> {
  final portal = OverlayPortalController();
  final actionsScroll = ScrollController();
  final dockScroll = ScrollController();

  @override
  void dispose() {
    actionsScroll.dispose();
    dockScroll.dispose();
    super.dispose();
  }

  Widget _scroll(Widget child, ScrollController controller, double height) =>
      ConstrainedBox(
        constraints: BoxConstraints(maxHeight: height),
        child: Scrollbar(
          controller: controller,
          child: SingleChildScrollView(controller: controller, child: child),
        ),
      );

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, bounds) {
      final screen = MediaQuery.sizeOf(context);
      final docked = screen.width >= 1200 && bounds.maxWidth >= 1080;
      final floating = !docked && widget.workspace != null;
      final height = max(screen.height - 190, 190.0);
      if (portal.isShowing != floating) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (!mounted || portal.isShowing == floating) return;
          if (floating) {
            portal.show();
          } else {
            portal.hide();
          }
        });
      }
      final workspace = widget.workspace;
      return OverlayPortal(
        controller: portal,
        overlayChildBuilder: (context) {
          if (!floating || workspace == null) return const SizedBox.shrink();
          final bottom = screen.width < 768;
          return BlockSemantics(
            child: Stack(
              fit: StackFit.expand,
              children: [
                ModalBarrier(
                  color: const Color(0x99070605),
                  dismissible: true,
                  onDismiss: widget.close,
                  semanticsLabel: context.l('关闭工作区', 'Close workspace'),
                ),
                SafeArea(
                  child: Align(
                    alignment: bottom
                        ? Alignment.bottomCenter
                        : Alignment.center,
                    child: SizedBox(
                      width: bottom
                          ? screen.width
                          : min(640, screen.width - 40),
                      child: workspace,
                    ),
                  ),
                ),
              ],
            ),
          );
        },
        child: ExcludeFocus(
          excluding: floating,
          child: screen.width < 1024 || bounds.maxWidth < 880
              ? Column(
                  children: [
                    widget.actions,
                    const SizedBox(height: 14),
                    widget.dock,
                  ],
                )
              : Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      flex: 11,
                      child: docked
                          ? _scroll(widget.actions, actionsScroll, height)
                          : widget.actions,
                    ),
                    if (docked && workspace != null) ...[
                      const SizedBox(width: 14),
                      Expanded(flex: 10, child: workspace),
                    ],
                    const SizedBox(width: 14),
                    SizedBox(
                      key: const ValueKey('combat-tactical-dock'),
                      width: docked && workspace != null ? 344 : 368,
                      child: docked
                          ? _scroll(widget.dock, dockScroll, height)
                          : widget.dock,
                    ),
                  ],
                ),
        ),
      );
    },
  );
}

class NativeCombatWorkspace extends StatelessWidget {
  const NativeCombatWorkspace({
    super.key,
    required this.title,
    required this.icon,
    required this.close,
    required this.child,
    this.controls,
  });

  final String title;
  final IconData icon;
  final VoidCallback close;
  final Widget child;
  final Widget? controls;

  @override
  Widget build(BuildContext context) {
    final screen = MediaQuery.sizeOf(context);
    final bottom = screen.width < 768;
    final height = screen.width >= 1200
        ? screen.height - 190
        : screen.height * .82;
    return CallbackShortcuts(
      bindings: {const SingleActivator(LogicalKeyboardKey.escape): close},
      child: FocusScope(
        autofocus: true,
        child: Material(
          color: context.v4Color(panel),
          shape: RoundedRectangleBorder(
            side: BorderSide(color: context.v4Color(frame)),
            borderRadius: bottom
                ? const BorderRadius.vertical(top: Radius.circular(14))
                : BorderRadius.circular(12),
          ),
          clipBehavior: Clip.antiAlias,
          child: ConstrainedBox(
            constraints: BoxConstraints(maxHeight: max(height, 190)),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                ColoredBox(
                  color: context.v4Color(recess),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(13, 5, 7, 5),
                    child: Row(
                      children: [
                        Expanded(child: PanelTitle(icon, title, color: arcane)),
                        IconButton(
                          tooltip: context.l('关闭工作区', 'Close workspace'),
                          icon: const Icon(Icons.close),
                          onPressed: close,
                        ),
                      ],
                    ),
                  ),
                ),
                const Divider(height: 1),
                if (controls case final bar?) ...[
                  Padding(padding: const EdgeInsets.all(10), child: bar),
                  const Divider(height: 1),
                ],
                Flexible(
                  child: SingleChildScrollView(
                    primary: false,
                    padding: const EdgeInsets.all(12),
                    child: child,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
