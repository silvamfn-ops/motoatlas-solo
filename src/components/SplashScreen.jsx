import React from 'react';

export default function SplashScreen({ onDismiss }) {
  return (
    <div
      onClick={onDismiss}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 select-none cursor-pointer"
      style={{
        background: 'radial-gradient(circle at 50% 35%, #122942 0%, #09121d 65%, #04080f 100%)',
      }}
    >
      <div className="flex flex-col landscape:flex-row items-center max-w-xs landscape:max-w-xl w-full text-center landscape:text-left gap-5 landscape:gap-7">
        <div className="relative w-40 h-40 sm:w-48 sm:h-48 landscape:w-40 landscape:h-40 shrink-0 splash-emblem-anim">
          <img
            src="./icon-512.png"
            alt="MotoAtlas Solo"
            className="w-full h-full object-contain rounded-[2.2rem] shadow-2xl border border-amber-300/30"
          />
        </div>

        <div className="flex flex-col items-center landscape:items-start space-y-2.5">
          <div className="inline-flex items-center gap-2 px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-emerald-500/15 text-emerald-300 border border-emerald-400/30">
            ● Solo Edition
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white m-0">
            MotoAtlas <span style={{ color: '#f3dfae' }}>Solo</span>
          </h1>
          <p className="text-xs text-sky-200/80 m-0">
            Cockpit GPS · Rotas GPX · Radares &amp; Copiloto IA
          </p>

          <div className="w-48 space-y-1.5 pt-2">
            <div className="w-full h-1.5 rounded-full overflow-hidden bg-slate-800/90 border border-white/10">
              <div
                className="h-full rounded-full splash-progress-fill"
                style={{ background: 'linear-gradient(90deg, #10b981, #38bdf8, #d6ba82)' }}
              />
            </div>
            <div className="text-[10px] font-semibold text-slate-400">
              A preparar telemetria e meteorologia...
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
