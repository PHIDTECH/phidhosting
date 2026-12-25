"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Timer, Tag } from "lucide-react";

const PROMO_END = new Date("2027-01-31T23:59:59+03:00").getTime();
const CODE = "KRISMASI20";

// Deterministic pseudo-random snowflakes (no hydration mismatch)
const flakes = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37 + 13) % 100,
  delay: (i * 1.37) % 8,
  duration: 7 + ((i * 2.3) % 6),
  size: 4 + ((i * 7) % 6),
  opacity: 0.35 + ((i * 11) % 50) / 100,
}));

function useCountdown() {
  const [left, setLeft] = useState(PROMO_END - Date.now());
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(PROMO_END - Date.now(), 0)), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.floor(left / 1000);
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    mins: Math.floor((s % 3600) / 60),
    secs: s % 60,
    ended: left <= 0,
  };
}

function SantaArt() {
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden="true">
      <rect width="200" height="200" fill="#7f1d1d" />
      <circle cx="100" cy="118" r="52" fill="#fbbf24" opacity="0" />
      {/* beard */}
      <ellipse cx="100" cy="140" rx="48" ry="42" fill="#f8fafc" />
      {/* face */}
      <circle cx="100" cy="98" r="34" fill="#fcd9b8" />
      {/* hat */}
      <path d="M60 78 Q64 34 112 34 Q148 36 152 66 L140 72 Q128 50 104 52 Q78 54 72 80 Z" fill="#dc2626" />
      <ellipse cx="70" cy="80" rx="16" ry="10" fill="#f8fafc" />
      <circle cx="150" cy="64" r="12" fill="#f8fafc" />
      {/* mustache */}
      <ellipse cx="82" cy="118" rx="18" ry="9" fill="#f8fafc" transform="rotate(-8 82 118)" />
      <ellipse cx="118" cy="118" rx="18" ry="9" fill="#f8fafc" transform="rotate(8 118 118)" />
      {/* eyes + nose */}
      <circle cx="88" cy="94" r="4" fill="#1e293b" />
      <circle cx="112" cy="94" r="4" fill="#1e293b" />
      <circle cx="100" cy="108" r="6" fill="#f4a988" />
      {/* brows */}
      <path d="M80 84 Q88 80 94 84" stroke="#f8fafc" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M106 84 Q112 80 120 84" stroke="#f8fafc" strokeWidth="4" fill="none" strokeLinecap="round" />
      {/* body hint */}
      <path d="M40 200 Q60 158 100 158 Q140 158 160 200 Z" fill="#dc2626" />
      <rect x="52" y="168" width="96" height="12" rx="6" fill="#0f172a" />
      <rect x="92" y="165" width="16" height="18" rx="3" fill="#fbbf24" />
    </svg>
  );
}

function TreeArt() {
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden="true">
      <rect width="200" height="200" fill="#052e16" />
      {/* star */}
      <path d="M100 22 l4.9 9.9 10.9 1.6 -7.9 7.7 1.9 10.9 -9.8 -5.2 -9.8 5.2 1.9 -10.9 -7.9 -7.7 10.9 -1.6 Z" fill="#fbbf24" />
      {/* tree layers */}
      <path d="M100 36 L132 92 H68 Z" fill="#15803d" />
      <path d="M100 66 L142 132 H58 Z" fill="#166534" />
      <path d="M100 98 L154 168 H46 Z" fill="#14532d" />
      {/* ornaments */}
      <circle cx="92" cy="70" r="5" fill="#ef4444" />
      <circle cx="112" cy="82" r="5" fill="#3b82f6" />
      <circle cx="84" cy="112" r="5" fill="#eab308" />
      <circle cx="118" cy="118" r="5" fill="#ef4444" />
      <circle cx="98" cy="140" r="5" fill="#a855f7" />
      <circle cx="76" cy="146" r="5" fill="#3b82f6" />
      <circle cx="126" cy="148" r="5" fill="#eab308" />
      {/* lights string */}
      <path d="M76 96 Q100 106 124 96" stroke="#fde047" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity="0.9" />
      <path d="M66 128 Q100 140 134 128" stroke="#fde047" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity="0.9" />
      {/* trunk */}
      <rect x="90" y="168" width="20" height="16" rx="3" fill="#78350f" />
      {/* presents */}
      <rect x="44" y="168" width="26" height="20" rx="3" fill="#dc2626" />
      <rect x="54" y="168" width="6" height="20" fill="#fbbf24" />
      <rect x="132" y="170" width="28" height="18" rx="3" fill="#2563eb" />
      <rect x="144" y="170" width="6" height="18" fill="#f8fafc" />
      <rect x="156" y="174" width="22" height="14" rx="3" fill="#a855f7" />
    </svg>
  );
}

export function ChristmasPromo() {
  const { days, hours, mins, secs, ended } = useCountdown();
  const [copied, setCopied] = useState(false);
  if (ended) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CODE);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard unavailable */ }
  };

  const units = [
    { v: days, l: "SIKU" },
    { v: hours, l: "SAA" },
    { v: mins, l: "DAKIKA" },
    { v: secs, l: "SEKUNDE" },
  ];

  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-[#032b1a] via-[#064e2b] to-[#052e16]">
      {/* Snowfall */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {flakes.map((f, i) => (
          <span
            key={i}
            className="christmas-snowflake"
            style={{
              left: `${f.left}%`,
              animationDelay: `${f.delay}s`,
              animationDuration: `${f.duration}s`,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
            }}
          />
        ))}
      </div>

      <div className="container relative py-14 lg:py-20">
        <div className="grid lg:grid-cols-2 gap-10 items-center">
          {/* Copy */}
          <div>
            <p className="text-2xl mb-4 tracking-wide" aria-hidden="true">🎄 🎅 🎁</p>
            <h2 className="font-heading text-3xl sm:text-4xl lg:text-5xl font-extrabold text-white leading-tight mb-4">
              HERI YA KRISMASI NA MWAKA MPYA 2027!
            </h2>
            <p className="text-yellow-300 font-heading text-lg sm:text-xl font-bold mb-4">
              SANTA CLAUS AMEKULETEA ZAWADI YA PUNGUZO LA 20%!
            </p>
            <p className="text-green-100/90 text-sm sm:text-base leading-relaxed max-w-lg mb-7">
              Furahia huduma zote za PHIDHOSTING — domain, web hosting na email hosting —
              kwa punguzo la 20% katika msimu huu wa Krismasi na Mwaka Mpya.
              Tumia code <strong className="text-yellow-300">{CODE}</strong> unapolipa.
            </p>

            {/* Countdown */}
            <div className="mb-2">
              <p className="flex items-center gap-2 text-green-200 text-sm mb-3">
                <Timer className="h-4 w-4" /> Inaisha baada ya:
              </p>
              <div className="flex gap-3">
                {units.map((u) => (
                  <div
                    key={u.l}
                    className="min-w-[64px] rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-center backdrop-blur-sm"
                  >
                    <p className="font-heading text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                      {String(u.v).padStart(2, "0")}
                    </p>
                    <p className="text-[10px] font-semibold tracking-widest text-green-200 mt-1">{u.l}</p>
                  </div>
                ))}
              </div>
              <p className="text-xs text-green-300/80 mt-3">Ofa inaisha 31 Januari 2027</p>
            </div>

            {/* Code + CTA */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                onClick={copy}
                className="inline-flex items-center gap-2 rounded-lg border-2 border-dashed border-yellow-400/70 bg-yellow-400/10 px-4 py-2.5 font-mono text-sm font-bold text-yellow-300 hover:bg-yellow-400/20 transition-colors"
              >
                <Tag className="h-4 w-4" />
                {copied ? "Imekopiwa! ✓" : `Code: ${CODE}`}
              </button>
              <Link
                href="/hosting"
                className="inline-flex items-center gap-2 rounded-lg bg-yellow-400 px-6 py-2.5 text-sm font-bold text-green-950 hover:bg-yellow-300 transition-colors shadow-lg shadow-yellow-400/25"
              >
                Chukua Ofa ya 20%
              </Link>
            </div>
          </div>

          {/* Art — Santa + tree in framed cards */}
          <div className="relative hidden sm:block">
            <div className="flex items-end justify-center gap-6">
              <div className="w-52 lg:w-60 rotate-3 rounded-2xl border-4 border-yellow-300/80 bg-white/5 p-2 shadow-2xl shadow-black/40">
                <div className="overflow-hidden rounded-xl aspect-square">
                  <TreeArt />
                </div>
              </div>
              <div className="w-56 lg:w-72 -rotate-2 rounded-2xl border-4 border-white/80 bg-white/5 p-2 shadow-2xl shadow-black/40">
                <div className="overflow-hidden rounded-xl aspect-square">
                  <SantaArt />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
