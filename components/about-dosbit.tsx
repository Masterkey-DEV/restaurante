"use client"

import { useMemo, useState, useEffect, useRef } from "react"
import Link from "next/link"
import {
  Zap,
  Code,
  Building2,
  GitBranch,
  Package,
  Server,
  Database,
  Globe,
  Bot,
  ShoppingCart,
  FileText,
  Mail,
  MessageSquare,
  Globe as GlobeIcon,
  ExternalLink,
  Heart,
  Info,
  Zap as ZapIcon,
  Shield,
  Headphones,
} from "lucide-react"
import { cn } from "@/lib/utils"

const SYSTEM_VERSION = "0.1.0"
const ENVIRONMENT = process.env.NODE_ENV === "production" ? "Producción" : "Desarrollo"

const SECTIONS = [
  { id: "sistema", label: "Sistema", icon: Info },
  { id: "empresa", label: "Empresa", icon: Building2 },
  { id: "soporte", label: "Soporte", icon: Headphones },
] as const

const TECH_STACK = [
  { name: "Next.js", color: "from-slate-400 to-slate-500" },
  { name: "React 19", color: "from-blue-400 to-blue-500" },
  { name: "TypeScript", color: "from-blue-500 to-blue-600" },
  { name: "Tailwind CSS", color: "from-cyan-400 to-cyan-500" },
  { name: "Tauri", color: "from-orange-400 to-orange-500" },
  { name: "SQLite", color: "from-emerald-400 to-emerald-500" },
  { name: "Rust", color: "from-amber-400 to-amber-500" },
  { name: "Axum", color: "from-red-400 to-red-500" },
]

const SERVICES = [
  { name: "Aplicaciones Web", icon: GlobeIcon, description: "Plataformas modernas, rápidas y escalables" },
  { name: "Sistemas Empresariales", icon: Building2, description: "ERP, CRM y gestión integral" },
  { name: "Puntos de Venta (POS)", icon: ShoppingCart, description: "Sistemas completos para hostelería y retail" },
  { name: "Facturación DIAN", icon: FileText, description: "Cumplimiento normativo colombiano" },
  { name: "Integración de IA", icon: Bot, description: "Automatización inteligente y ML" },
  { name: "Automatización", icon: ZapIcon, description: "Optimización y digitalización de flujos" },
]

const WHATSAPP_CONTACTS = [
  { number: "573024305243", display: "302 430 5243", label: "Contacto 1" },
  { number: "573161562302", display: "316 156 2302", label: "Contacto 2" },
]

function useActiveSection(ids: readonly string[]) {
  const [active, setActive] = useState(ids[0])
  useEffect(() => {
    const observers: IntersectionObserver[] = []
    ids.forEach((id) => {
      const el = document.getElementById(id)
      if (!el) return
      const obs = new IntersectionObserver(
        ([entry]) => { if (entry.isIntersecting) setActive(id) },
        { rootMargin: "-20% 0px -60% 0px" },
      )
      obs.observe(el)
      observers.push(obs)
    })
    return () => observers.forEach((o) => o.disconnect())
  }, [ids])
  return active
}

export function AboutDosbit() {
  const activeSection = useActiveSection(SECTIONS.map((s) => s.id))

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <div className="h-full bg-zinc-950 text-zinc-100 relative">
      {/* ── Sticky Section Nav ── */}
      <div className="sticky top-0 z-30 bg-zinc-950/80 backdrop-blur-xl border-b border-zinc-800/60">
        <div className="max-w-5xl mx-auto px-4 flex items-center h-12 gap-1">
          <div className="flex items-center gap-2 mr-auto">
            <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center">
              <ZapIcon className="h-4 w-4 text-white" />
            </div>
            <span className="text-sm font-bold tracking-tight text-white">DOSBIT</span>
          </div>
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              onClick={() => scrollTo(s.id)}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all",
                activeSection === s.id
                  ? "bg-indigo-500/15 text-indigo-400 border border-indigo-500/30"
                  : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800/50 border border-transparent",
              )}
            >
              <s.icon className="h-3.5 w-3.5" />
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Content ── */}
      <div className="max-w-5xl mx-auto px-4 py-10 space-y-16">

        {/* ── Hero ── */}
        <header className="text-center space-y-6 pt-4">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-500 to-purple-600 shadow-lg shadow-indigo-500/25">
            <ZapIcon className="h-10 w-10 text-white" />
          </div>
          <div>
            <h1 className="text-5xl md:text-6xl font-extrabold tracking-tight text-white">
              DOSBIT
            </h1>
            <p className="text-lg md:text-xl font-medium text-indigo-400 mt-1">
              Ingeniería de Software
            </p>
          </div>
          <div className="max-w-xl mx-auto space-y-2">
            <p className="text-xl text-zinc-300 leading-relaxed">
              Dos ingenieros. Un solo estándar:
            </p>
            <p className="text-2xl font-bold text-white">
              que quede bien hecho.
            </p>
          </div>
          <p className="text-sm text-zinc-500 max-w-lg mx-auto leading-relaxed">
            Desarrollamos aplicaciones web, sistemas empresariales, puntos de venta,
            facturación electrónica, automatización de procesos e integración de IA.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-800/80 border border-zinc-700/50 text-xs text-zinc-400">
              <GitBranch className="h-3 w-3" /> v{SYSTEM_VERSION}
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-zinc-800/80 border border-zinc-700/50 text-xs text-zinc-400">
              <Shield className="h-3 w-3" /> {ENVIRONMENT}
            </span>
          </div>
        </header>

        <div className="h-px bg-gradient-to-r from-transparent via-zinc-800 to-transparent" />

        {/* ── Sistema ── */}
        <section id="sistema" className="space-y-8 scroll-mt-16">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
              <Info className="h-5 w-5 text-indigo-400" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-white">Información del Sistema</h2>
              <p className="text-sm text-zinc-500">Stack tecnológico y versión actual</p>
            </div>
          </div>

          {/* Stack */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {TECH_STACK.map((tech) => (
              <div
                key={tech.name}
                className="group relative rounded-xl bg-zinc-900/80 border border-zinc-800/60 p-4 hover:border-zinc-700/80 transition-all duration-300"
              >
                <div className={cn("h-1 w-8 rounded-full bg-gradient-to-r mb-3", tech.color)} />
                <p className="text-sm font-semibold text-zinc-200 group-hover:text-white transition-colors">
                  {tech.name}
                </p>
              </div>
            ))}
          </div>

          {/* System info cards */}
          <div className="grid md:grid-cols-2 gap-4">
            <div className="rounded-xl bg-zinc-900/80 border border-zinc-800/60 p-5 hover:border-zinc-700/80 transition-all duration-300">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-lg bg-indigo-500/10">
                  <GitBranch className="h-4 w-4 text-indigo-400" />
                </div>
                <span className="text-sm font-medium text-zinc-400">Versión</span>
              </div>
              <p className="text-3xl font-bold text-white font-mono">{SYSTEM_VERSION}</p>
              <p className="text-xs text-zinc-600 mt-1">RestoPro POS</p>
            </div>
            <div className="rounded-xl bg-zinc-900/80 border border-zinc-800/60 p-5 hover:border-zinc-700/80 transition-all duration-300">
              <div className="flex items-center gap-3 mb-3">
                <div className="p-2 rounded-lg bg-indigo-500/10">
                  <Server className="h-4 w-4 text-indigo-400" />
                </div>
                <span className="text-sm font-medium text-zinc-400">Entorno</span>
              </div>
              <p className="text-3xl font-bold text-white">{ENVIRONMENT}</p>
              <p className="text-xs text-zinc-600 mt-1">Modo de ejecución actual</p>
            </div>
          </div>
        </section>

        <div className="h-px bg-gradient-to-r from-transparent via-zinc-800 to-transparent" />

        {/* ── Empresa ── */}
        <section id="empresa" className="space-y-8 scroll-mt-16">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
              <Building2 className="h-5 w-5 text-indigo-400" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-white">Empresa Desarrolladora</h2>
              <p className="text-sm text-zinc-500">Servicios que ofrecemos</p>
            </div>
          </div>

          {/* Company card */}
          <div className="rounded-2xl bg-gradient-to-br from-zinc-900 to-zinc-900/50 border border-zinc-800/60 overflow-hidden">
            <div className="px-6 py-8 text-center border-b border-zinc-800/40">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 mb-4 shadow-lg shadow-indigo-500/20">
                <Zap className="h-7 w-7 text-white" />
              </div>
              <h3 className="text-2xl font-bold text-white">DOSBIT Ingeniería de Software</h3>
              <p className="text-zinc-400 mt-2 max-w-md mx-auto">
                Dos ingenieros. Un solo estándar: que quede bien hecho.
              </p>
            </div>
            <div className="p-6">
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {SERVICES.map((service) => (
                  <div
                    key={service.name}
                    className="group flex items-start gap-3 p-4 rounded-xl bg-zinc-800/30 border border-zinc-800/40 hover:border-indigo-500/30 hover:bg-zinc-800/50 transition-all duration-300"
                  >
                    <div className="p-2 rounded-lg bg-indigo-500/10 group-hover:bg-indigo-500/15 transition-colors shrink-0">
                      <service.icon className="h-4 w-4 text-indigo-400" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-zinc-200 group-hover:text-white transition-colors">
                        {service.name}
                      </p>
                      <p className="text-xs text-zinc-500 mt-0.5 leading-relaxed">
                        {service.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <div className="h-px bg-gradient-to-r from-transparent via-zinc-800 to-transparent" />

        {/* ── Soporte ── */}
        <section id="soporte" className="space-y-8 scroll-mt-16">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
              <Headphones className="h-5 w-5 text-indigo-400" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-white">Soporte Técnico</h2>
              <p className="text-sm text-zinc-500">Estamos aquí para ayudarte</p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* WhatsApp 1 */}
            <a
              href={`https://wa.me/${WHATSAPP_CONTACTS[0].number}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col items-center gap-3 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800/60 hover:border-[#25D366]/40 hover:bg-zinc-900 transition-all duration-300"
            >
              <div className="p-3 rounded-xl bg-[#25D366]/10 group-hover:bg-[#25D366]/15 transition-colors">
                <svg className="h-7 w-7 text-[#25D366]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                </svg>
              </div>
              <div className="text-center">
                <p className="text-sm font-semibold text-zinc-200 group-hover:text-[#25D366] transition-colors">
                  WhatsApp
                </p>
                <p className="text-xs text-zinc-500 mt-0.5 font-mono">{WHATSAPP_CONTACTS[0].display}</p>
              </div>
              <ExternalLink className="h-3 w-3 text-zinc-600 group-hover:text-[#25D366]/60 transition-colors" />
            </a>

            {/* WhatsApp 2 */}
            <a
              href={`https://wa.me/${WHATSAPP_CONTACTS[1].number}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col items-center gap-3 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800/60 hover:border-[#25D366]/40 hover:bg-zinc-900 transition-all duration-300"
            >
              <div className="p-3 rounded-xl bg-[#25D366]/10 group-hover:bg-[#25D366]/15 transition-colors">
                <svg className="h-7 w-7 text-[#25D366]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                </svg>
              </div>
              <div className="text-center">
                <p className="text-sm font-semibold text-zinc-200 group-hover:text-[#25D366] transition-colors">
                  WhatsApp
                </p>
                <p className="text-xs text-zinc-500 mt-0.5 font-mono">{WHATSAPP_CONTACTS[1].display}</p>
              </div>
              <ExternalLink className="h-3 w-3 text-zinc-600 group-hover:text-[#25D366]/60 transition-colors" />
            </a>

            {/* Email */}
            <a
              href="mailto:soporte@dosbit.com"
              className="group flex flex-col items-center gap-3 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800/60 hover:border-indigo-500/30 hover:bg-zinc-900 transition-all duration-300"
            >
              <div className="p-3 rounded-xl bg-indigo-500/10 group-hover:bg-indigo-500/15 transition-colors">
                <Mail className="h-7 w-7 text-indigo-400" />
              </div>
              <div className="text-center">
                <p className="text-sm font-semibold text-zinc-200 group-hover:text-indigo-400 transition-colors">
                  Email
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">soporte@dosbit.com</p>
              </div>
              <ExternalLink className="h-3 w-3 text-zinc-600 group-hover:text-indigo-400/60 transition-colors" />
            </a>

            {/* Web */}
            <a
              href="https://pagina-about-restapro-x5xx.vercel.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col items-center gap-3 p-6 rounded-xl bg-zinc-900/80 border border-zinc-800/60 hover:border-zinc-600/60 hover:bg-zinc-900 transition-all duration-300"
            >
              <div className="p-3 rounded-xl bg-zinc-700/20 group-hover:bg-zinc-700/30 transition-colors">
                <GlobeIcon className="h-7 w-7 text-zinc-400 group-hover:text-zinc-200 transition-colors" />
              </div>
              <div className="text-center">
                <p className="text-sm font-semibold text-zinc-200 group-hover:text-white transition-colors">
                  Sitio Web
                </p>
                <p className="text-xs text-zinc-500 mt-0.5">pagina-about-restapro</p>
              </div>
              <ExternalLink className="h-3 w-3 text-zinc-600 group-hover:text-zinc-400/60 transition-colors" />
            </a>
          </div>
        </section>

        {/* ── Footer ── */}
        <footer className="text-center space-y-3 pt-8 pb-6 border-t border-zinc-800/40">
          <div className="flex items-center justify-center gap-2 text-zinc-500">
            <Heart className="h-3.5 w-3.5 text-red-500/80" />
            <span className="text-sm">Desarrollado por DOSBIT Ingeniería de Software</span>
          </div>
          <p className="text-xs text-zinc-600">
            © 2026 DOSBIT. Todos los derechos reservados.
          </p>
          <p className="text-[11px] text-zinc-700 font-mono">
            v{SYSTEM_VERSION}
          </p>
        </footer>
      </div>
    </div>
  )
}
