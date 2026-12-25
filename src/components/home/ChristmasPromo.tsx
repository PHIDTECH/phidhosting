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
    <img
      src="/promo/santa-real.webp"
      alt="Santa Claus"
      className="h-full w-full object-cover"
      loading="eager"
    />
  );
}

function TreeArt() {
  return (
    <img
      src="/promo/tree-photo.webp"
      alt="Christmas tree with gifts"
      className="h-full w-full object-cover"
      loading="eager"
    />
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
