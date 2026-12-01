import 'dart:math';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'desktop_language.dart';
import 'theme.dart';

class CombatViewport extends InheritedWidget {
  const CombatViewport({super.key, required this.height, required super.child});

  final double height;

  static double? maybeHeightOf(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<CombatViewport>()?.height;

  @override
  bool updateShouldNotify(CombatViewport oldWidget) =>
      height != oldWidget.height;
}

class NativeCombatLayout extends StatefulWidget {
  const NativeCombatLayout({
    super.key,
    required this.actions,
    required this.dockHeader,
    required this.dockContent,
    required this.workspace,
    required this.close,
    this.active = true,
    this.mobile = false,
    this.tacticalWorkspace = false,
  });

  final Widget actions, dockHeader, dockContent;
  final Widget? workspace;
  final VoidCallback close;
  final bool active;
  final bool mobile, tacticalWorkspace;

  @override
  State<NativeCombatLayout> createState() => NativeCombatLayoutState();
}

class NativeCombatLayoutState extends State<NativeCombatLayout>
    with WidgetsBindingObserver {
  final portal = OverlayPortalController();
  final actionsScroll = ScrollController();
  final dockHeaderScroll = ScrollController();
  final dockScroll = ScrollController();
  final mobileActionsKey = GlobalKey();
  final tacticalDockKey = GlobalKey();
  double _keyboardInset = 0;

  bool get hasInlineTacticalDock => tacticalDockKey.currentContext != null;

  void revealTacticalDock() {
    final target = tacticalDockKey.currentContext;
    if (widget.active && target != null) Scrollable.ensureVisible(target);
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeMetrics() {
    if (widget.mobile) setState(() {});
  }

  void _centerFocusedInput() {
    if (!mounted || !widget.active) return;
    final target = FocusManager.instance.primaryFocus?.context;
    if (target == null ||
        target.findAncestorWidgetOfExactType<NativeCombatWorkspace>() == null) {
      return;
    }
    final editable = target.findAncestorStateOfType<EditableTextState>();
    if (editable == null) return;
    Scrollable.maybeOf(
      target,
      axis: Axis.vertical,
    )?.position.ensureVisible(editable.renderEditable, alignment: .5);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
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
          _scroll(
            widget.dockHeader,
            dockHeaderScroll,
            widget.mobile ? max(height - 106, height / 2) : height - 106,
            key: tacticalDockKey,
          ),
          Flexible(child: tools),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, bounds) {
      final screen = MediaQuery.sizeOf(context);
      final desktop = widget.mobile
          ? bounds.maxWidth >= 650 && screen.height >= 480
          : screen.width >= 1024 && bounds.maxWidth >= 880;
      final docked =
          desktop &&
          screen.width >= 1200 &&
          bounds.maxWidth >= (widget.mobile ? 1030 : 1080);
      final wide = screen.width >= 1420;
      final workspace = widget.mobile && desktop && widget.tacticalWorkspace
          ? null
          : widget.workspace;
      final floating = !docked && workspace != null;
      final view = View.of(context);
      // The surrounding Scaffold has already consumed the keyboard inset in
      // its body. The root overlay still needs the physical view's inset.
      final keyboard = widget.mobile
          ? view.viewInsets.bottom / view.devicePixelRatio
          : 0.0;
      final devicePadding = widget.mobile
          ? EdgeInsets.fromViewPadding(view.padding, view.devicePixelRatio)
          : EdgeInsets.zero;
      final visibleHeight = screen.height - devicePadding.vertical - keyboard;
      if (_keyboardInset != keyboard) {
        _keyboardInset = keyboard;
        if (keyboard > 0 && workspace != null && visibleHeight < 96) {
          // A tall landscape keyboard may leave room for only the current line.
          WidgetsBinding.instance.addPostFrameCallback((_) {
            _centerFocusedInput();
          });
        }
      }
      final height = widget.mobile
          ? max(CombatViewport.maybeHeightOf(context) ?? visibleHeight, 0.0)
          : max(screen.height - 190, 190.0);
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
      final dockWidth = widget.mobile && bounds.maxWidth < 880
          ? 300.0
          : docked && workspace != null
          ? (wide ? 368.0 : 344.0)
          : (wide ? 400.0 : 368.0);
      final stageWidth = bounds.maxWidth - dockWidth - 28;
      final workspaceWidth = max(
        wide ? 368.0 : 336.0,
        stageWidth * (wide ? 1 / 2.18 : .96 / 2.04),
      );
      final dock = _dock(screen, height, desktop: desktop);
      final actions = widget.mobile
          ? KeyedSubtree(key: mobileActionsKey, child: widget.actions)
          : widget.actions;
      return OverlayPortal(
        controller: portal,
        overlayChildBuilder: (context) {
          if (!floating || workspace == null) return const SizedBox.shrink();
          final bottom = widget.mobile
              ? screen.width < 600
              : screen.width < 768;
          // The overlay paints outside the tab. Hide it separately so a draft
          // survives switching tabs without blocking or focusing the other page.
          final overlay = Stack(
            fit: StackFit.expand,
            children: [
              ModalBarrier(
                color: const Color(0x99070605),
                dismissible: true,
                onDismiss: widget.close,
                semanticsLabel: context.l('关闭工作区', 'Close workspace'),
              ),
              SafeArea(
                minimum: devicePadding,
                child: Padding(
                  padding: EdgeInsets.only(bottom: keyboard),
                  child: Align(
                    alignment: bottom
                        ? Alignment.bottomCenter
                        : Alignment.center,
                    child: ConstrainedBox(
                      constraints: BoxConstraints(
                        maxWidth: bottom
                            ? screen.width
                            : min(640, screen.width - 40),
                      ),
                      child: SizedBox(width: double.infinity, child: workspace),
                    ),
                  ),
                ),
              ),
            ],
          );
          return Visibility(
            visible: widget.active,
            maintainState: true,
            child: widget.mobile
                ? Semantics(
                    container: true,
                    explicitChildNodes: true,
                    child: overlay,
                  )
                : BlockSemantics(child: overlay),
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
                      actions,
                      if (!widget.mobile) ...[const SizedBox(height: 14), dock],
                    ],
                  )
                : Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(child: _scroll(actions, actionsScroll, height)),
                      if (docked && workspace != null) ...[
                        const SizedBox(width: 14),
                        ConstrainedBox(
                          constraints: BoxConstraints(
                            maxHeight: widget.mobile ? height : double.infinity,
                          ),
                          child: SizedBox(
                            width: workspaceWidth,
                            child: workspace,
                          ),
                        ),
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
    this.mobile = false,
  });

  final String title;
  final IconData icon;
  final VoidCallback close;
  final Widget child;
  final Widget? controls;
  final bool mobile;

  @override
  Widget build(BuildContext context) {
    final screen = MediaQuery.sizeOf(context);
    final bottom = screen.width < (mobile ? 600 : 768);
    final height = screen.width >= 1200
        ? screen.height - 190
        : screen.height * (bottom ? .84 : .82);
    final heading = [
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
    ];
    final body = Padding(padding: const EdgeInsets.all(12), child: child);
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
            child: mobile
                ? SingleChildScrollView(
                    primary: false,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [...heading, body],
                    ),
                  )
                : Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      ...heading,
                      Flexible(
                        child: SingleChildScrollView(
                          primary: false,
                          child: body,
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
