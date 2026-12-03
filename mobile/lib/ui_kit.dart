// Visual building blocks: logo, splash screen and small animation helpers.
import 'dart:async';
import 'dart:math';
import 'package:flutter/material.dart';
import 'store.dart';

const kGreen1 = Color(0xFF0A6B4A);
const kGreen2 = Color(0xFF14A06E);

/* ------------------------------ Logo ------------------------------ */

class _LogoPainter extends CustomPainter {
  final double progress; // 0..1 how much of the bracket is drawn
  final Color color, dot;
  _LogoPainter(this.progress, this.color, this.dot);

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 100, size.height / 100);
    final path = Path()
      ..moveTo(0, 10)..lineTo(25, 10)..lineTo(25, 20)
      ..moveTo(0, 30)..lineTo(25, 30)..lineTo(25, 20)
      ..moveTo(25, 20)..lineTo(50, 20)..lineTo(50, 45)
      ..moveTo(0, 70)..lineTo(25, 70)..lineTo(25, 80)
      ..moveTo(0, 90)..lineTo(25, 90)..lineTo(25, 80)
      ..moveTo(25, 80)..lineTo(50, 80)..lineTo(50, 55)
      ..moveTo(50, 45)..lineTo(50, 55)
      ..moveTo(50, 50)..lineTo(84, 50);
    final paint = Paint()
      ..color = color
      ..style = PaintingStyle.stroke
      ..strokeWidth = 6
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    final metrics = path.computeMetrics().toList();
    final total = metrics.fold<double>(0, (a, m) => a + m.length);
    var left = total * progress.clamp(0.0, 1.0);
    for (final m in metrics) {
      if (left <= 0) break;
      canvas.drawPath(m.extractPath(0, min(left, m.length)), paint);
      left -= m.length;
    }
    if (progress > .9) {
      final k = Curves.easeOutBack.transform(((progress - .9) / .1).clamp(0.0, 1.0));
      canvas.drawCircle(const Offset(93, 50), 9 * k, Paint()..color = dot);
    }
  }

  @override
  bool shouldRepaint(_LogoPainter o) => o.progress != progress || o.color != color || o.dot != dot;
}

class BracketLogo extends StatelessWidget {
  final double size, progress;
  final Color color, dot;
  const BracketLogo(
      {super.key, this.size = 32, this.progress = 1, this.color = Colors.white, this.dot = const Color(0xFFFFD24D)});
  @override
  Widget build(BuildContext context) =>
      CustomPaint(size: Size(size, size), painter: _LogoPainter(progress, color, dot));
}

/* ------------------------------ Splash ------------------------------ */

class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key});
  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen> with SingleTickerProviderStateMixin {
  late final AnimationController c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 2400))..forward();

  @override
  void dispose() {
    c.dispose();
    super.dispose();
  }

  double _iv(double a, double b, [Curve curve = Curves.easeOut]) =>
      curve.transform(((c.value - a) / (b - a)).clamp(0.0, 1.0));

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: kGreen1,
        body: AnimatedBuilder(
          animation: c,
          builder: (context, _) {
            final logo = _iv(.05, .6, Curves.easeInOut);
            final title = _iv(.5, .8);
            final tag = _iv(.7, 1);
            final size = MediaQuery.of(context).size;
            return Container(
              width: double.infinity,
              height: double.infinity,
              decoration: const BoxDecoration(
                gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [kGreen1, kGreen2]),
              ),
              child: Stack(alignment: Alignment.center, children: [
                // soft drifting circles
                Positioned(
                    left: -size.width * .25,
                    top: size.height * (.08 + .04 * sin(c.value * pi)),
                    child: _blob(size.width * .7, .07)),
                Positioned(
                    right: -size.width * .3,
                    bottom: size.height * (.06 + .05 * cos(c.value * pi)),
                    child: _blob(size.width * .8, .06)),
                Column(mainAxisSize: MainAxisSize.min, children: [
                  Transform.scale(
                    scale: .85 + .15 * logo,
                    child: BracketLogo(size: 132, progress: logo),
                  ),
                  const SizedBox(height: 28),
                  Opacity(
                    opacity: title,
                    child: Transform.translate(
                      offset: Offset(0, 14 * (1 - title)),
                      child: const Text('BRACKETLINE',
                          style: TextStyle(
                              color: Colors.white, fontSize: 30, fontWeight: FontWeight.w800, letterSpacing: 7)),
                    ),
                  ),
                  const SizedBox(height: 8),
                  Opacity(
                    opacity: tag,
                    child: Transform.translate(
                      offset: Offset(0, 10 * (1 - tag)),
                      child: const Text('Every match. Live.',
                          style: TextStyle(color: Colors.white70, fontSize: 15, letterSpacing: 1.5)),
                    ),
                  ),
                  const SizedBox(height: 40),
                  SizedBox(
                    width: 120,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(9),
                      child: LinearProgressIndicator(
                          value: _iv(0, 1, Curves.easeInOut),
                          minHeight: 3,
                          backgroundColor: Colors.white24,
                          color: Colors.white),
                    ),
                  ),
                ]),
              ]),
            );
          },
        ),
      );

  Widget _blob(double d, double opacity) => Container(
        width: d,
        height: d,
        decoration: BoxDecoration(shape: BoxShape.circle, color: Colors.white.withValues(alpha: opacity)),
      );
}

/// Shows the splash until the first load finished (and for at least ~2.4 s), then fades into [child].
class SplashGate extends StatefulWidget {
  final Store store;
  final Widget child;
  const SplashGate({super.key, required this.store, required this.child});
  @override
  State<SplashGate> createState() => _SplashGateState();
}

class _SplashGateState extends State<SplashGate> {
  bool minDone = false, giveUp = false;
  late final Timer t1, t2;

  @override
  void initState() {
    super.initState();
    t1 = Timer(const Duration(milliseconds: 2500), () => mounted ? setState(() => minDone = true) : null);
    t2 = Timer(const Duration(seconds: 5), () => mounted ? setState(() => giveUp = true) : null);
  }

  @override
  void dispose() {
    t1.cancel();
    t2.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: widget.store,
        builder: (context, _) {
          final ready = minDone && (widget.store.loaded || giveUp);
          return AnimatedSwitcher(
            duration: const Duration(milliseconds: 650),
            switchInCurve: Curves.easeOut,
            child: ready ? widget.child : const SplashScreen(key: ValueKey('splash')),
          );
        },
      );
}

/* ------------------------------ Page transition ------------------------------ */

Route<T> appRoute<T>(WidgetBuilder builder) => PageRouteBuilder<T>(
      transitionDuration: const Duration(milliseconds: 380),
      reverseTransitionDuration: const Duration(milliseconds: 260),
      pageBuilder: (c, a, s) => builder(c),
      transitionsBuilder: (c, a, s, child) {
        final curved = CurvedAnimation(parent: a, curve: Curves.easeOutCubic, reverseCurve: Curves.easeIn);
        return FadeTransition(
          opacity: curved,
          child: SlideTransition(
              position: Tween(begin: const Offset(.07, 0), end: Offset.zero).animate(curved), child: child),
        );
      },
    );

/* ------------------------------ Small animation helpers ------------------------------ */

/// Fades and slides its child in once, after [delay].
class FadeSlideIn extends StatefulWidget {
  final Widget child;
  final Duration delay;
  final double dy;
  const FadeSlideIn({super.key, required this.child, this.delay = Duration.zero, this.dy = .08});
  @override
  State<FadeSlideIn> createState() => _FadeSlideInState();
}

class _FadeSlideInState extends State<FadeSlideIn> with SingleTickerProviderStateMixin {
  late final AnimationController c = AnimationController(vsync: this, duration: const Duration(milliseconds: 520));
  Timer? _t;

  @override
  void initState() {
    super.initState();
    if (widget.delay == Duration.zero) {
      c.forward();
    } else {
      _t = Timer(widget.delay, () => mounted ? c.forward() : null);
    }
  }

  @override
  void dispose() {
    _t?.cancel();
    c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final curved = CurvedAnimation(parent: c, curve: Curves.easeOutCubic);
    return FadeTransition(
      opacity: curved,
      child: SlideTransition(position: Tween(begin: Offset(0, widget.dy), end: Offset.zero).animate(curved), child: widget.child),
    );
  }
}

/// Number that counts up (and animates again whenever it changes).
class CountUp extends StatelessWidget {
  final int value;
  final TextStyle? style;
  const CountUp(this.value, {super.key, this.style});
  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<int>(
        tween: IntTween(begin: 0, end: value),
        duration: const Duration(milliseconds: 900),
        curve: Curves.easeOutCubic,
        builder: (_, v, _) => Text('$v', style: style),
      );
}

/// Blinking dot for "live".
class PulsingDot extends StatefulWidget {
  final Color color;
  final double size;
  const PulsingDot({super.key, this.color = Colors.white, this.size = 8});
  @override
  State<PulsingDot> createState() => _PulsingDotState();
}

class _PulsingDotState extends State<PulsingDot> with SingleTickerProviderStateMixin {
  late final AnimationController c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..repeat(reverse: true);
  @override
  void dispose() {
    c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
        opacity: Tween(begin: .3, end: 1.0).animate(c),
        child: Container(width: widget.size, height: widget.size, decoration: BoxDecoration(color: widget.color, shape: BoxShape.circle)),
      );
}

/// Gently bobs up and down.
class FloatingWidget extends StatefulWidget {
  final Widget child;
  const FloatingWidget({super.key, required this.child});
  @override
  State<FloatingWidget> createState() => _FloatingWidgetState();
}

class _FloatingWidgetState extends State<FloatingWidget> with SingleTickerProviderStateMixin {
  late final AnimationController c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 1800))..repeat(reverse: true);
  @override
  void dispose() {
    c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: c,
        builder: (_, child) => Transform.translate(offset: Offset(0, -8 * Curves.easeInOut.transform(c.value)), child: child),
        child: widget.child,
      );
}

/// One-shot confetti burst that fills its parent.
class Confetti extends StatefulWidget {
  const Confetti({super.key});
  @override
  State<Confetti> createState() => _ConfettiState();
}

class _P {
  final double x, speed, size, rot, phase;
  final Color color;
  _P(this.x, this.speed, this.size, this.rot, this.phase, this.color);
}

class _ConfettiState extends State<Confetti> with SingleTickerProviderStateMixin {
  late final AnimationController c =
      AnimationController(vsync: this, duration: const Duration(milliseconds: 3200))..forward();
  late final List<_P> ps = () {
    final r = Random(7);
    const cols = [Color(0xFFFFD24D), Colors.white, Color(0xFFFF6B6B), Color(0xFF7CF5C4), Color(0xFF6BB8FF)];
    return [for (var i = 0; i < 46; i++) _P(r.nextDouble(), .5 + r.nextDouble() * .8, 4 + r.nextDouble() * 5, r.nextDouble() * 6, r.nextDouble() * 6, cols[r.nextInt(cols.length)])];
  }();

  @override
  void dispose() {
    c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => IgnorePointer(
        child: AnimatedBuilder(animation: c, builder: (_, _) => CustomPaint(painter: _ConfettiPainter(ps, c.value), size: Size.infinite)),
      );
}

class _ConfettiPainter extends CustomPainter {
  final List<_P> ps;
  final double t;
  _ConfettiPainter(this.ps, this.t);
  @override
  void paint(Canvas canvas, Size size) {
    for (final p in ps) {
      final y = -12 + t * p.speed * (size.height + 30);
      final x = p.x * size.width + sin(t * 7 + p.phase) * 14;
      final alpha = t > .7 ? (1 - (t - .7) / .3).clamp(0.0, 1.0) : 1.0;
      canvas.save();
      canvas.translate(x, y);
      canvas.rotate(p.rot + t * 8);
      canvas.drawRect(Rect.fromCenter(center: Offset.zero, width: p.size, height: p.size * .55),
          Paint()..color = p.color.withValues(alpha: alpha));
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(_ConfettiPainter o) => o.t != t;
}
