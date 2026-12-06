import { Globe, Linkedin } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  siFacebook,
  siInstagram,
  siPinterest,
  siTelegram,
  siThreads,
  siTiktok,
  siWhatsapp,
  siX,
  siYoutube,
} from 'simple-icons';
import type { SimpleIcon } from 'simple-icons';

/**
 * Social registry for the footer. Real brand glyphs from `simple-icons`
 * (rendered on the server, nothing ships to the client). To support a new
 * network, add ONE line to BRANDS — the admin `social_links` key is the
 * lowercase name (e.g. `whatsapp`, `telegram`); unknown keys fall back to a globe.
 * LinkedIn is not in simple-icons any more, so it uses lucide's glyph.
 */
type Brand = { name: string; color: string; icon?: SimpleIcon; Lucide?: LucideIcon; gradient?: boolean };

const mono = '#111827';
const BRANDS: Record<string, Brand> = {
  facebook: { name: 'Facebook', color: `#${siFacebook.hex}`, icon: siFacebook },
  instagram: { name: 'Instagram', color: '#D62976', icon: siInstagram, gradient: true },
  youtube: { name: 'YouTube', color: `#${siYoutube.hex}`, icon: siYoutube },
  twitter: { name: 'X', color: mono, icon: siX },
  x: { name: 'X', color: mono, icon: siX },
  whatsapp: { name: 'WhatsApp', color: `#${siWhatsapp.hex}`, icon: siWhatsapp },
  telegram: { name: 'Telegram', color: `#${siTelegram.hex}`, icon: siTelegram },
  threads: { name: 'Threads', color: mono, icon: siThreads },
  tiktok: { name: 'TikTok', color: mono, icon: siTiktok },
  pinterest: { name: 'Pinterest', color: `#${siPinterest.hex}`, icon: siPinterest },
  linkedin: { name: 'LinkedIn', color: '#0A66C2', Lucide: Linkedin },
};

export function resolveSocial(key: string): Brand {
  return BRANDS[key.toLowerCase()] ?? { name: key.charAt(0).toUpperCase() + key.slice(1), color: '#1756C8', Lucide: Globe };
}

export function SocialGlyph({ brand }: { brand: Brand }) {
  if (brand.icon) {
    return (
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true" focusable="false">
        {brand.gradient && (
          <defs>
            <linearGradient id="footer-ig" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#FEDA75" />
              <stop offset="0.35" stopColor="#FA7E1E" />
              <stop offset="0.6" stopColor="#D62976" />
              <stop offset="0.8" stopColor="#962FBF" />
              <stop offset="1" stopColor="#4F5BD5" />
            </linearGradient>
          </defs>
        )}
        <path d={brand.icon.path} fill={brand.gradient ? 'url(#footer-ig)' : brand.color} />
      </svg>
    );
  }
  const Icon = brand.Lucide ?? Globe;
  return <Icon className="h-6 w-6" style={{ color: brand.color }} aria-hidden />;
}
