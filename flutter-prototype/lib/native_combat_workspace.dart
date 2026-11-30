import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'desktop_language.dart';
import 'theme.dart';

class NativeCombatLayout extends StatefulWidget {
  const NativeCombatLayout({
    super.key,
    required this.actions,
    required this.dockHeader,
    required this.dockContent,
    required this.workspace,
    required this.close,
    this.active = true,
  });

  final Widget actions, dockHeader, dockContent;
  final Widget? workspace;
  final VoidCallback close;
  final bool active;

  @override
  State<NativeCombatLayout> createState() => _NativeCombatLayoutState();
}

class _NativeCombatLayoutState extends State<NativeCombatLayout> {
  final portal = OverlayPortalController();
  final actionsScroll = ScrollController();
  final dockHeaderScroll = ScrollController();
  final dockScroll = ScrollController();

  @override
  void dispose() {
    actionsScroll.dispose();
    dockHeaderScroll.dispose();
    dockScroll.dispose();
    super.dispose();
  }

  Widget _scroll(
    Widget child,
    ScrollController controller,
    double height, {
    Key? key,
  }) => ConstrainedBox(
    key: key,
    constraints: BoxConstraints(maxHeight: height),
    child: Scrollbar(
      controller: controller,
      child: SingleChildScrollView(controller: controller, child: child),
    ),
  );

  Widget _dock(Size screen, double height, {required bool desktop}) {
    final tools = _scroll(
      widget.dockContent,
      dockScroll,
      max(screen.height - 280, 160.0),
      key: const ValueKey('combat-dock-body-scroll'),
    );
    if (!desktop) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [widget.dockHeader, tools],
      );
    }
    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: height),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _scroll(widget.dockHeader, dockHeaderScroll, height - 106),
          Flexible(child: tools),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, bounds) {
      final screen = MediaQuery.sizeOf(context);
      final desktop = screen.width >= 1024 && bounds.maxWidth >= 880;
      final docked = screen.width >= 1200 && bounds.maxWidth >= 1080;
      final wide = screen.width >= 1420;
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
      final dockWidth = docked && workspace != null
          ? (wide ? 368.0 : 344.0)
          : (wide ? 400.0 : 368.0);
      final stageWidth = bounds.maxWidth - dockWidth - 28;
      final workspaceWidth = max(
        wide ? 368.0 : 336.0,
        stageWidth * (wide ? 1 / 2.18 : .96 / 2.04),
      );
      final dock = _dock(screen, height, desktop: desktop);
      return OverlayPortal(
        controller: portal,
        overlayChildBuilder: (context) {
          if (!floating || workspace == null) return const SizedBox.shrink();
          final bottom = screen.width < 768;
          // The overlay paints outside the tab. Hide it separately so a draft
          // survives switching tabs without blocking or focusing the other page.
          return Visibility(
            visible: widget.active,
            maintainState: true,
            child: BlockSemantics(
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
            ),
          );
        },
        child: CallbackShortcuts(
          bindings: {
            if (widget.active && docked && workspace != null)
              const SingleActivator(LogicalKeyboardKey.escape): widget.close,
          },
          child: ExcludeFocus(
            excluding: floating && widget.active,
            child: !desktop
                ? Column(
                    children: [
                      widget.actions,
                      const SizedBox(height: 14),
                      dock,
                    ],
                  )
                : Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: _scroll(widget.actions, actionsScroll, height),
                      ),
                      if (docked && workspace != null) ...[
                        const SizedBox(width: 14),
                        SizedBox(width: workspaceWidth, child: workspace),
                      ],
                      const SizedBox(width: 14),
                      SizedBox(
                        key: const ValueKey('combat-tactical-dock'),
                        width: dockWidth,
                        child: dock,
                      ),
                    ],
                  ),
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
        : screen.height * (bottom ? .84 : .82);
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
                if (bottom)
                  ColoredBox(
                    color: context.v4Color(recess),
                    child: Padding(
                      padding: const EdgeInsets.only(top: 8),
                      child: Center(
                        child: DecoratedBox(
                          key: const ValueKey('combat-workspace-handle'),
                          decoration: BoxDecoration(
                            color: context.v4Color(frame),
                            borderRadius: BorderRadius.circular(3),
                          ),
                          child: const SizedBox(width: 38, height: 4),
                        ),
                      ),
                    ),
                  ),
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
