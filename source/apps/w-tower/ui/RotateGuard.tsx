import { Smartphone } from 'lucide-react';

export function RotateGuard() {
  return (
    <div
      role="dialog"
      aria-label="Rotate device to portrait mode"
      className="fixed inset-0 z-[100] flex max-h-full flex-col items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/95 p-6 text-center text-slate-100"
    >
      <Smartphone className="mb-4 h-12 w-12 animate-pulse text-amber-400" />
      <h2 className="text-xl font-black tracking-tight text-amber-300">Portrait Mode Only</h2>
      <p className="mt-2 max-w-xs text-sm text-slate-300">
        Please rotate your phone vertically to continue defending <strong>W Tower</strong>.
      </p>
    </div>
  );
}
