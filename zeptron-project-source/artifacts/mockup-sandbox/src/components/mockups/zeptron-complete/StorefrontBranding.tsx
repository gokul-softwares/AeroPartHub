import { Facebook, Instagram, Linkedin, Youtube } from "lucide-react";

export const storeTagline = "Wholesale, unlocked for everyone.";

const downloadLinks: { android: string; ios: string } = {
  android: "https://example.com/zeptron-demo/google-play",
  ios: "https://example.com/zeptron-demo/app-store",
};

function DownloadMark({ apple = false }: { apple?: boolean }) {
  return <svg width="23" height="25" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    {apple ? <path d="M17.1 12.5c0-2 1.6-3 1.7-3.1-1-1.5-2.5-1.7-3.1-1.7-1.3-.1-2.5.8-3.2.8-.7 0-1.8-.8-2.9-.8-1.5 0-2.9.9-3.6 2.2-1.5 2.6-.4 6.5 1 8.6.7 1 1.5 2.1 2.6 2.1 1 0 1.4-.7 2.8-.7 1.3 0 1.7.7 2.9.7s1.9-1 2.6-2c.8-1.1 1.1-2.2 1.2-2.3-.1 0-2-.8-2-3.8ZM14.9 6.3c.6-.8 1-1.9.9-3-.9.1-2 .7-2.7 1.5-.6.7-1.1 1.8-1 2.8 1 .1 2.1-.5 2.8-1.3Z" /> : <>
      <path fill="#45c3ed" d="M3 2.5v19L13 12Z" />
      <path fill="#70d49a" d="m3 2.5 12.8 7.1L13 12Z" />
      <path fill="#ffd45d" d="m15.8 9.6 4.3 2.4-4.3 2.4L13 12Z" />
      <path fill="#f17885" d="M3 21.5 15.8 14.4 13 12Z" />
    </>}
  </svg>;
}

export function StoreDownloadLinks() {
  return <div className="za-download-section"><strong>Get the Zeptron app</strong><div className="za-download-badges">
    {([{ key: "android", label: "Google Play", apple: false }, { key: "ios", label: "App Store", apple: true }] as const).map(item => {
      const url = downloadLinks[item.key];
      const content = <><DownloadMark apple={item.apple} /><span><small>MOCK STORE LINK</small><b>{item.label}</b></span></>;
      return <a key={item.key} className="za-download-badge" href={url} target="_blank" rel="noopener noreferrer" aria-label={`Open mock ${item.label} listing`}>{content}</a>;
    })}
  </div></div>;
}

export function StoreSocialLinks({ onUnavailable }: { onUnavailable: (name: string) => void }) {
  return <div className="za-social-links" aria-label="Social channels">{[
    { name: "Instagram", Icon: Instagram }, { name: "YouTube", Icon: Youtube },
    { name: "LinkedIn", Icon: Linkedin }, { name: "Facebook", Icon: Facebook },
  ].map(({ name, Icon }) => <button type="button" key={name} aria-label={`${name} · demo link not configured`} title={name} onClick={() => onUnavailable(name)}><Icon size={17} aria-hidden="true" /></button>)}</div>;
}
