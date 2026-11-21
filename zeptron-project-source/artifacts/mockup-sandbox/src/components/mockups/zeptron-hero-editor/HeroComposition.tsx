import type { ReactNode } from "react";
import type { HeroCardTemplate, HeroContent, HeroSectionTemplate } from "../../../../../zeptron-admin-app/src/components/heroContentModel";
import "./hero-composition.css";

type Props = {
  content: HeroContent;
  sectionTemplate: HeroSectionTemplate;
  compact?: boolean;
  imageUrl: string;
  cta: ReactNode;
  note?: ReactNode;
  className?: string;
  children?: ReactNode;
};

const sectionNames: Record<HeroSectionTemplate, string> = {
  classic: "classic",
  framed: "framed",
  wide: "wide",
  showcase: "showcase",
};
const cardNames: Record<HeroCardTemplate, string> = {
  overlay: "overlay",
  split: "split",
  centered: "centered",
  minimal: "minimal",
};

export default function HeroComposition({ content, sectionTemplate, compact = false, imageUrl, cta, note, className = "", children }: Props) {
  const { eyebrow, headline, accent, description, cardTemplate } = content;
  return (
    <section className={`zep-hero-composition section-${sectionNames[sectionTemplate]} card-${cardNames[cardTemplate]}${compact ? " compact" : ""} ${className}`} aria-label="Storefront campaign">
      <div className="zep-hero-art" style={{ backgroundImage: `url("${imageUrl}")` }} aria-hidden="true" />
      <div className="zep-hero-shade" aria-hidden="true" />
      <div className="zep-hero-frame">
        <div className="zep-hero-copy">
          <span className="zep-hero-eyebrow">{eyebrow}</span>
          <h1>{headline}<span>{accent}</span></h1>
          <p>{description}</p>
          {cta}
        </div>
      </div>
      {note && <div className="zep-hero-note">{note}</div>}
      {children}
    </section>
  );
}
